<?php
defined( 'ABSPATH' ) || exit;

/**
 * Sends WooCommerce orders to Aziz Bazar (button or automatic) and keeps their status in sync
 * (signed webhook at /wp-json/azizbazar/v1/webhook, with polling every 15 minutes as a fallback).
 */
class AZB_Orders {

	const STAGE_LABELS = array(
		'pending_confirmation' => 'Waiting for confirmation call',
		'on_hold'              => 'On hold',
		'confirmed'            => 'Confirmed',
		'ready_to_ship'        => 'Packed, booking courier',
		'pickup_pending'       => 'Waiting for courier pickup',
		'in_transit'           => 'With the courier',
		'delivery_pending'     => 'Delivery attempt failed, will retry',
		'delivered'            => 'Delivered',
		'return_in_transit'    => 'Returning',
		'returned'             => 'Returned',
		'cancelled'            => 'Cancelled',
	);

	public static function init() {
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'maybe_auto_send' ), 20, 3 );
		add_action( 'woocommerce_order_status_cancelled', array( __CLASS__, 'cancel_remote' ), 20, 1 );
		add_action( 'add_meta_boxes', array( __CLASS__, 'meta_box' ) );
		add_action( 'wp_ajax_azb_send_order', array( __CLASS__, 'ajax_send' ) );
		add_action( 'wp_ajax_azb_refresh_order', array( __CLASS__, 'ajax_refresh' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		// Orders list column (classic and HPOS screens).
		add_filter( 'manage_edit-shop_order_columns', array( __CLASS__, 'column' ) );
		add_filter( 'manage_woocommerce_page_wc-orders_columns', array( __CLASS__, 'column' ) );
		add_action( 'manage_shop_order_posts_custom_column', array( __CLASS__, 'column_value_legacy' ), 10, 2 );
		add_action( 'manage_woocommerce_page_wc-orders_custom_column', array( __CLASS__, 'column_value' ), 10, 2 );
	}

	/** Items in the order that come from Aziz Bazar. @return array<int, array> */
	public static function azb_items( WC_Order $order ) {
		$out = array();
		foreach ( $order->get_items() as $item ) {
			/** @var WC_Order_Item_Product $item */
			$product = $item->get_product();
			if ( ! $product ) {
				continue;
			}
			$parent = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : $product;
			$pid    = $parent ? $parent->get_meta( '_azb_product_id' ) : '';
			if ( ! $pid ) {
				continue;
			}
			$line = array(
				'product_id' => $pid,
				'quantity'   => (int) $item->get_quantity(),
				'total'      => (float) $item->get_total(),
				'name'       => $item->get_name(),
			);
			if ( $product->is_type( 'variation' ) ) {
				$line['variant_id'] = (string) $product->get_meta( '_azb_variant_id' );
			}
			$out[] = $line;
		}
		return $out;
	}

	public static function guess_zone( WC_Order $order ) {
		$rule = AZB_Settings::get( 'dhaka_rule' );
		if ( 'always_outside' === $rule ) {
			return 'outside_dhaka';
		}
		$city  = strtolower( $order->get_shipping_city() ? $order->get_shipping_city() : $order->get_billing_city() );
		$state = $order->get_shipping_state() ? $order->get_shipping_state() : $order->get_billing_state();
		if ( 'state' === $rule ) {
			return in_array( strtoupper( (string) $state ), array( 'BD-13', 'DHAKA' ), true ) ? 'inside_dhaka' : 'outside_dhaka';
		}
		return ( false !== strpos( $city, 'dhaka' ) || false !== strpos( $city, 'ঢাকা' ) ) ? 'inside_dhaka' : 'outside_dhaka';
	}

	private static function address( WC_Order $order ) {
		$ship  = (bool) $order->get_shipping_address_1();
		$get   = static function ( $f ) use ( $order, $ship ) {
			$m = ( $ship ? 'get_shipping_' : 'get_billing_' ) . $f;
			return trim( (string) $order->$m() );
		};
		$state = $get( 'state' );
		$names = WC()->countries ? WC()->countries->get_states( $ship ? $order->get_shipping_country() : $order->get_billing_country() ) : array();
		if ( $state && isset( $names[ $state ] ) ) {
			$state = $names[ $state ];
		}
		return implode( ', ', array_filter( array( $get( 'address_1' ), $get( 'address_2' ), $get( 'city' ), $state, $get( 'postcode' ) ) ) );
	}

	/**
	 * Send one WooCommerce order to Aziz Bazar.
	 * @return array|WP_Error API order
	 */
	public static function send( WC_Order $order, $zone = null ) {
		if ( $order->get_meta( '_azb_order_id' ) ) {
			return new WP_Error( 'already_sent', sprintf( __( 'Already sent as %s.', 'azizbazar-reseller-sync' ), $order->get_meta( '_azb_order_number' ) ) );
		}
		$items = self::azb_items( $order );
		if ( ! $items ) {
			return new WP_Error( 'no_items', __( 'This order has no Aziz Bazar products.', 'azizbazar-reseller-sync' ) );
		}
		$zone  = in_array( $zone, array( 'inside_dhaka', 'outside_dhaka' ), true ) ? $zone : self::guess_zone( $order );
		$name  = trim( ( $order->get_shipping_first_name() ? $order->get_shipping_first_name() . ' ' . $order->get_shipping_last_name() : $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ) );
		$phone = $order->get_shipping_phone() ? $order->get_shipping_phone() : $order->get_billing_phone();
		$sale  = 0.0;
		foreach ( $items as $i ) {
			$sale += $i['total'];
		}
		$body = array(
			'external_id'   => (string) $order->get_id(),
			'customer'      => array( 'name' => $name, 'phone' => (string) $phone, 'address' => self::address( $order ) ),
			'shipping_zone' => $zone,
			'items'         => array_map(
				static function ( $i ) {
					return array_intersect_key( $i, array_flip( array( 'product_id', 'variant_id', 'quantity' ) ) );
				},
				$items
			),
			'sale_amount'   => round( $sale, 2 ),
			'notes'         => (string) $order->get_customer_note(),
		);
		$res = AZB_API::request( 'POST', '/orders', array(), $body, array( 'Idempotency-Key' => 'wc-' . wp_parse_url( home_url(), PHP_URL_HOST ) . '-' . $order->get_id() ) );
		if ( is_wp_error( $res ) ) {
			$msg = AZB_API::message( $res );
			$order->update_meta_data( '_azb_last_error', $msg );
			$order->add_order_note( sprintf( __( 'Aziz Bazar did not accept this order: %s', 'azizbazar-reseller-sync' ), $msg ) );
			$order->save();
			AZB_Log::error( sprintf( 'Order #%d not sent: %s', $order->get_id(), $msg ) );
			return $res;
		}
		$o = $res['data'];
		$order->delete_meta_data( '_azb_last_error' );
		$order->update_meta_data( '_azb_order_id', $o['id'] );
		$order->update_meta_data( '_azb_order_number', $o['order_number'] );
		$order->add_order_note(
			sprintf(
				/* translators: 1 order number 2 profit */
				__( 'Sent to Aziz Bazar as %1$s. Your profit: ৳%2$s (pending until delivery).', 'azizbazar-reseller-sync' ),
				$o['order_number'],
				number_format_i18n( $o['money']['your_profit'], 2 )
			)
		);
		self::apply( $order, $o, false );
		AZB_Log::info( sprintf( 'Order #%d sent as %s.', $order->get_id(), $o['order_number'] ) );
		return $o;
	}

	/** Copy the Aziz Bazar order state onto the WooCommerce order. */
	public static function apply( WC_Order $order, array $o, $note = true ) {
		$old = $order->get_meta( '_azb_stage' );
		$order->update_meta_data( '_azb_stage', $o['stage'] );
		$order->update_meta_data( '_azb_next_step', $o['next_step'] );
		$order->update_meta_data( '_azb_tracking', (string) $o['courier']['tracking_code'] );
		$order->update_meta_data( '_azb_consignment', (string) $o['courier']['consignment_id'] );
		$order->update_meta_data( '_azb_courier', (string) $o['courier']['name'] );
		$order->update_meta_data( '_azb_updated', time() );
		$seen = (array) $order->get_meta( '_azb_seen_notes' );
		foreach ( (array) $o['notes'] as $n ) {
			if ( 'aziz_bazar' === $n['from'] && ! in_array( $n['id'], $seen, true ) ) {
				$order->add_order_note( sprintf( __( 'Aziz Bazar: %s', 'azizbazar-reseller-sync' ), $n['text'] ) );
				$seen[] = $n['id'];
			}
		}
		$order->update_meta_data( '_azb_seen_notes', array_slice( $seen, -50 ) );
		if ( $note && $old !== $o['stage'] ) {
			$label = isset( self::STAGE_LABELS[ $o['stage'] ] ) ? self::STAGE_LABELS[ $o['stage'] ] : $o['stage'];
			$extra = $o['courier']['tracking_code'] ? ' · ' . sprintf( __( 'Tracking: %s', 'azizbazar-reseller-sync' ), $o['courier']['tracking_code'] ) : '';
			$order->add_order_note( sprintf( __( 'Aziz Bazar %1$s: %2$s', 'azizbazar-reseller-sync' ), $o['order_number'], $label ) . $extra );
		}
		$order->save();
		if ( 'delivered' === $o['stage'] && 'yes' === AZB_Settings::get( 'complete_on_delivered' ) && ! $order->has_status( 'completed' ) ) {
			$order->update_status( 'completed', __( 'Delivered by Aziz Bazar.', 'azizbazar-reseller-sync' ) );
		}
		if ( in_array( $o['stage'], array( 'cancelled', 'returned' ), true ) && 'yes' === AZB_Settings::get( 'cancel_on_cancelled' ) && ! $order->has_status( array( 'cancelled', 'refunded', 'failed' ) ) ) {
			$order->update_status( 'cancelled', 'returned' === $o['stage'] ? __( 'Returned to Aziz Bazar.', 'azizbazar-reseller-sync' ) : __( 'Cancelled by Aziz Bazar.', 'azizbazar-reseller-sync' ) );
		}
	}

	public static function maybe_auto_send( $order_id, $from, $to ) {
		if ( 'auto' !== AZB_Settings::get( 'order_mode' ) || $to !== AZB_Settings::get( 'auto_status' ) ) {
			return;
		}
		$order = wc_get_order( $order_id );
		if ( $order && ! $order->get_meta( '_azb_order_id' ) && self::azb_items( $order ) ) {
			self::send( $order );
		}
	}

	/**
	 * A sent order was cancelled in WooCommerce: cancel it at Aziz Bazar too (before confirmation it is cancelled
	 * at once and the prepaid reservation comes back; later it becomes a cancellation request to the team).
	 */
	public static function cancel_remote( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! $order->get_meta( '_azb_order_id' ) || in_array( $order->get_meta( '_azb_stage' ), array( 'cancelled', 'returned' ), true ) ) {
			return; // not sent, or cancelled because Aziz Bazar cancelled it
		}
		$res = AZB_API::request( 'POST', '/orders/' . rawurlencode( (string) $order->get_meta( '_azb_order_id' ) ) . '/cancel', array(), array( 'reason' => 'Cancelled in WooCommerce' ) );
		if ( is_wp_error( $res ) ) {
			$order->add_order_note( sprintf( __( 'Could not cancel at Aziz Bazar: %s — please contact Aziz Bazar.', 'azizbazar-reseller-sync' ), AZB_API::message( $res ) ) );
			AZB_Log::error( sprintf( 'Cancel of order #%d at Aziz Bazar failed: %s', $order_id, AZB_API::message( $res ) ) );
			return;
		}
		$result = isset( $res['meta']['result'] ) ? $res['meta']['result'] : '';
		$order->add_order_note(
			'requested' === $result
				? __( 'Aziz Bazar had already confirmed this order, so a cancellation request was sent to their team.', 'azizbazar-reseller-sync' )
				: __( 'Cancelled at Aziz Bazar too; the prepaid reservation was returned.', 'azizbazar-reseller-sync' )
		);
		if ( 'requested' !== $result ) {
			$order->update_meta_data( '_azb_stage', 'cancelled' );
			$order->save();
		}
	}

	/** Remove this site's webhook at Aziz Bazar (plugin deactivated). */
	public static function unregister_webhook() {
		$url = AZB_Settings::get( 'webhook_url' );
		if ( $url && AZB_Settings::get( 'api_key' ) ) {
			AZB_API::request( 'DELETE', '/webhook', array( 'url' => $url ) );
		}
		AZB_Settings::update( array( 'webhook_secret' => '', 'webhook_url' => '' ) );
	}

	// ---------------------------------------------------------------- order screen

	public static function meta_box() {
		$screens = array( 'shop_order' );
		if ( function_exists( 'wc_get_page_screen_id' ) ) {
			$screens[] = wc_get_page_screen_id( 'shop-order' );
		}
		foreach ( array_unique( $screens ) as $screen ) {
			add_meta_box( 'azb-order', __( 'Aziz Bazar', 'azizbazar-reseller-sync' ), array( __CLASS__, 'render_box' ), $screen, 'side', 'high' );
		}
	}

	public static function render_box( $post_or_order ) {
		$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( $post_or_order->ID );
		if ( ! $order ) {
			return;
		}
		$items = self::azb_items( $order );
		wp_nonce_field( 'azb_order', 'azb_order_nonce' );
		echo '<div class="azb-box" data-order="' . esc_attr( $order->get_id() ) . '">';
		if ( ! $items ) {
			echo '<p>' . esc_html__( 'No Aziz Bazar products in this order.', 'azizbazar-reseller-sync' ) . '</p></div>';
			return;
		}
		$num = $order->get_meta( '_azb_order_number' );
		if ( $num ) {
			$stage = $order->get_meta( '_azb_stage' );
			echo '<p><strong>' . esc_html( $num ) . '</strong><br><span class="azb-stage azb-stage-' . esc_attr( $stage ) . '">' . esc_html( isset( self::STAGE_LABELS[ $stage ] ) ? self::STAGE_LABELS[ $stage ] : $stage ) . '</span></p>';
			if ( $order->get_meta( '_azb_next_step' ) ) {
				echo '<p class="description">' . esc_html( $order->get_meta( '_azb_next_step' ) ) . '</p>';
			}
			foreach ( array( '_azb_courier' => __( 'Courier', 'azizbazar-reseller-sync' ), '_azb_consignment' => __( 'Consignment', 'azizbazar-reseller-sync' ), '_azb_tracking' => __( 'Tracking', 'azizbazar-reseller-sync' ) ) as $k => $l ) {
				if ( $order->get_meta( $k ) ) {
					echo '<p>' . esc_html( $l ) . ': <code>' . esc_html( $order->get_meta( $k ) ) . '</code></p>';
				}
			}
			echo '<p><button type="button" class="button azb-refresh">' . esc_html__( 'Refresh status', 'azizbazar-reseller-sync' ) . '</button></p>';
		} else {
			$sale = array_sum( array_column( $items, 'total' ) );
			echo '<p>' . esc_html( sprintf( _n( '%d Aziz Bazar item', '%d Aziz Bazar items', count( $items ), 'azizbazar-reseller-sync' ), count( $items ) ) ) . ' · ' . esc_html( sprintf( __( 'sale amount ৳%s', 'azizbazar-reseller-sync' ), number_format_i18n( $sale, 2 ) ) ) . '</p>';
			$zone = self::guess_zone( $order );
			echo '<p><label for="azb-zone">' . esc_html__( 'Delivery area', 'azizbazar-reseller-sync' ) . '</label><br><select id="azb-zone" class="azb-zone" style="width:100%">';
			foreach ( array( 'inside_dhaka' => __( 'Inside Dhaka city', 'azizbazar-reseller-sync' ), 'outside_dhaka' => __( 'Outside Dhaka', 'azizbazar-reseller-sync' ) ) as $k => $l ) {
				echo '<option value="' . esc_attr( $k ) . '"' . selected( $zone, $k, false ) . '>' . esc_html( $l ) . '</option>';
			}
			echo '</select></p>';
			if ( $order->get_meta( '_azb_last_error' ) ) {
				echo '<p class="azb-error">' . esc_html( $order->get_meta( '_azb_last_error' ) ) . '</p>';
			}
			echo '<p><button type="button" class="button button-primary azb-send">' . esc_html__( 'Send to Aziz Bazar', 'azizbazar-reseller-sync' ) . '</button></p>';
			echo '<p class="description">' . esc_html__( 'Delivery charge and packaging are reserved from your Aziz Bazar prepaid balance.', 'azizbazar-reseller-sync' ) . '</p>';
		}
		echo '<p class="azb-msg" role="status"></p></div>';
	}

	private static function check_ajax() {
		check_ajax_referer( 'azb_order', 'nonce' );
		$order = wc_get_order( absint( $_POST['order_id'] ?? 0 ) );
		if ( ! $order || ! current_user_can( 'edit_shop_orders' ) ) {
			wp_send_json_error( array( 'message' => __( 'Not allowed.', 'azizbazar-reseller-sync' ) ), 403 );
		}
		return $order;
	}

	public static function ajax_send() {
		$order = self::check_ajax();
		$res   = self::send( $order, isset( $_POST['zone'] ) ? sanitize_key( wp_unslash( $_POST['zone'] ) ) : null );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		wp_send_json_success( array( 'message' => sprintf( __( 'Sent as %s.', 'azizbazar-reseller-sync' ), $res['order_number'] ) ) );
	}

	public static function ajax_refresh() {
		$order = self::check_ajax();
		$res   = AZB_API::get( '/orders/' . rawurlencode( (string) $order->get_meta( '_azb_order_id' ) ) );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		self::apply( $order, $res['data'] );
		wp_send_json_success( array( 'message' => __( 'Updated.', 'azizbazar-reseller-sync' ) ) );
	}

	// ---------------------------------------------------------------- list column

	public static function column( $cols ) {
		$out = array();
		foreach ( $cols as $k => $v ) {
			$out[ $k ] = $v;
			if ( 'order_status' === $k ) {
				$out['azb'] = __( 'Aziz Bazar', 'azizbazar-reseller-sync' );
			}
		}
		if ( ! isset( $out['azb'] ) ) {
			$out['azb'] = __( 'Aziz Bazar', 'azizbazar-reseller-sync' );
		}
		return $out;
	}

	public static function column_value_legacy( $col, $post_id ) {
		if ( 'azb' === $col ) {
			self::column_value( $col, wc_get_order( $post_id ) );
		}
	}

	public static function column_value( $col, $order ) {
		if ( 'azb' !== $col || ! $order instanceof WC_Order ) {
			return;
		}
		$num = $order->get_meta( '_azb_order_number' );
		if ( $num ) {
			$stage = $order->get_meta( '_azb_stage' );
			echo '<span class="azb-stage azb-stage-' . esc_attr( $stage ) . '">' . esc_html( isset( self::STAGE_LABELS[ $stage ] ) ? self::STAGE_LABELS[ $stage ] : $stage ) . '</span><br><small>' . esc_html( $num ) . '</small>';
		} elseif ( $order->get_meta( '_azb_last_error' ) ) {
			echo '<span class="azb-error">' . esc_html__( 'Not sent', 'azizbazar-reseller-sync' ) . '</span>';
		} else {
			echo '—';
		}
	}

	// ---------------------------------------------------------------- webhook + polling

	public static function routes() {
		register_rest_route(
			'azizbazar/v1',
			'/webhook',
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'webhook' ),
				'permission_callback' => '__return_true', // authenticated by HMAC signature below
			)
		);
	}

	public static function verify_signature( $header, $body, $secret ) {
		if ( ! $secret || ! $header ) {
			return false;
		}
		$parts = array();
		foreach ( explode( ',', $header ) as $p ) {
			$kv = explode( '=', trim( $p ), 2 );
			if ( 2 === count( $kv ) ) {
				$parts[ $kv[0] ] = $kv[1];
			}
		}
		if ( empty( $parts['t'] ) || empty( $parts['v1'] ) || abs( time() - (int) $parts['t'] ) > 600 ) {
			return false;
		}
		return hash_equals( hash_hmac( 'sha256', $parts['t'] . '.' . $body, $secret ), $parts['v1'] );
	}

	public static function webhook( WP_REST_Request $req ) {
		$body = $req->get_body();
		if ( ! self::verify_signature( (string) $req->get_header( 'x_azizbazar_signature' ), $body, AZB_Settings::get( 'webhook_secret' ) ) ) {
			return new WP_REST_Response( array( 'error' => 'bad signature' ), 401 );
		}
		$event = json_decode( $body, true );
		$id    = isset( $event['id'] ) ? (string) $event['id'] : '';
		if ( $id && get_transient( 'azb_evt_' . md5( $id ) ) ) {
			return new WP_REST_Response( array( 'ok' => true, 'duplicate' => true ), 200 );
		}
		$type = isset( $event['event'] ) ? (string) $event['event'] : '';
		$data = isset( $event['data'] ) && is_array( $event['data'] ) ? $event['data'] : array();
		if ( isset( $data['order'] ) && is_array( $data['order'] ) ) {
			self::handle_remote( $data['order'] );
		} elseif ( 'inventory.updated' === $type && ! empty( $data['items'] ) ) {
			AZB_Sync::receive_items( (array) $data['items'] );
		} elseif ( 'product.removed' === $type && ! empty( $data['product_id'] ) ) {
			AZB_Sync::receive_items( array( array( 'product_id' => (string) $data['product_id'], 'available' => false ) ) );
		} elseif ( in_array( $type, array( 'product.created', 'product.updated' ), true ) && ! empty( $data['product']['id'] ) ) {
			$pid    = (string) $data['product']['id'];
			$linked = AZB_Importer::find_product( $pid );
			if ( $linked ) {
				AZB_Sync::enqueue( $pid, false );
			} elseif ( 'product.created' === $type && 'off' !== AZB_Settings::get( 'auto_import' ) && ! AZB_Sync::is_known( $pid ) ) {
				AZB_Sync::remember( array( $pid ) );
				AZB_Sync::enqueue( $pid, true );
			}
		}
		if ( $id ) {
			set_transient( 'azb_evt_' . md5( $id ), 1, DAY_IN_SECONDS );
		}
		update_option( 'azb_last_webhook', time(), false );
		return new WP_REST_Response( array( 'ok' => true ), 200 );
	}

	/** Apply a remote order to the matching WooCommerce order (external_id = WooCommerce order id). */
	public static function handle_remote( array $o ) {
		$wc_id = isset( $o['external_id'] ) ? absint( $o['external_id'] ) : 0;
		$order = $wc_id ? wc_get_order( $wc_id ) : null;
		if ( ! $order || ( $order->get_meta( '_azb_order_id' ) && $order->get_meta( '_azb_order_id' ) !== $o['id'] ) ) {
			return false; // not ours (order made in the panel or by another site)
		}
		if ( ! $order->get_meta( '_azb_order_id' ) ) {
			$order->update_meta_data( '_azb_order_id', $o['id'] );
			$order->update_meta_data( '_azb_order_number', $o['order_number'] );
		}
		self::apply( $order, $o );
		return true;
	}

	/** Fallback when webhooks cannot reach this site (e.g. no HTTPS): fetch recently changed orders. */
	public static function poll() {
		if ( ! AZB_Settings::get( 'api_key' ) ) {
			return;
		}
		$since = (int) get_option( 'azb_orders_since', time() - DAY_IN_SECONDS );
		$now   = time();
		$page  = 1;
		do {
			$res = AZB_API::get( '/orders', array( 'updated_since' => gmdate( 'Y-m-d\TH:i:s\Z', $since - 120 ), 'per_page' => 100, 'page' => $page ) );
			if ( is_wp_error( $res ) ) {
				AZB_Log::error( 'Order status check failed: ' . AZB_API::message( $res ) );
				return;
			}
			foreach ( (array) $res['data'] as $o ) {
				self::handle_remote( $o );
			}
			++$page;
		} while ( ! empty( $res['meta']['has_more'] ) && $page < 20 );
		update_option( 'azb_orders_since', $now, false );
	}

	/** Ask Aziz Bazar to send updates to this site (needs HTTPS). Only this site's own webhook is created or changed. */
	public static function register_webhook() {
		$url = rest_url( 'azizbazar/v1/webhook' );
		if ( 0 !== strpos( $url, 'https://' ) ) {
			AZB_Log::warning( 'Your site is not on HTTPS, so order updates are checked every 15 minutes instead of instantly.' );
			return new WP_Error( 'not_https', __( 'Webhooks need HTTPS; order status is checked every 15 minutes instead.', 'azizbazar-reseller-sync' ) );
		}
		$res = AZB_API::request( 'PUT', '/webhook', array(), array( 'url' => $url, 'active' => true, 'rotate_secret' => true ) );
		if ( is_wp_error( $res ) ) {
			AZB_Log::error( 'Webhook setup failed: ' . AZB_API::message( $res ) );
			return $res;
		}
		AZB_Settings::update( array( 'webhook_secret' => $res['data']['secret'], 'webhook_url' => $url ) );
		AZB_Log::info( 'Order updates will arrive instantly (webhook connected).' );
		return true;
	}
}
