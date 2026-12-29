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

	/** WooCommerce status an order gets once Aziz Bazar has accepted it (shown as "Sent to Aziz Bazar"). */
	const SENT_STATUS = 'azb-sent';

	public static function register_status() {
		register_post_status(
			'wc-' . self::SENT_STATUS,
			array(
				'label'                     => 'Sent to Aziz Bazar',
				'public'                    => true,
				'show_in_admin_all_list'    => true,
				'show_in_admin_status_list' => true,
				/* translators: %s: number of orders */
				'label_count'               => _n_noop( 'Sent to Aziz Bazar <span class="count">(%s)</span>', 'Sent to Aziz Bazar <span class="count">(%s)</span>', 'azizbazar-reseller-sync' ),
			)
		);
	}

	public static function add_status( $statuses ) {
		$statuses[ 'wc-' . self::SENT_STATUS ] = 'Sent to Aziz Bazar';
		return $statuses;
	}

	/** A sent order was confirmed by the shop, so it still counts like a processing order. */
	public static function paid_statuses( $statuses ) {
		$statuses[] = self::SENT_STATUS;
		return $statuses;
	}

	public static function init() {
		add_action( 'init', array( __CLASS__, 'register_status' ) );
		add_filter( 'wc_order_statuses', array( __CLASS__, 'add_status' ) );
		add_filter( 'woocommerce_order_is_paid_statuses', array( __CLASS__, 'paid_statuses' ) );
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'maybe_auto_send' ), 20, 3 );
		add_action( 'woocommerce_order_status_cancelled', array( __CLASS__, 'cancel_remote' ), 20, 1 );
		add_action( 'add_meta_boxes', array( __CLASS__, 'meta_box' ) );
		foreach ( array( 'preview', 'send', 'quick', 'refresh', 'resend', 'note', 'find', 'link' ) as $a ) {
			add_action( 'wp_ajax_azb_order_' . $a, array( __CLASS__, 'ajax_' . $a ) );
		}
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		// Orders list column, bulk action (classic and HPOS screens) and background sending.
		add_filter( 'manage_edit-shop_order_columns', array( __CLASS__, 'column' ) );
		add_filter( 'manage_woocommerce_page_wc-orders_columns', array( __CLASS__, 'column' ) );
		add_action( 'manage_shop_order_posts_custom_column', array( __CLASS__, 'column_value_legacy' ), 10, 2 );
		add_action( 'manage_woocommerce_page_wc-orders_custom_column', array( __CLASS__, 'column_value' ), 10, 2 );
		add_filter( 'bulk_actions-edit-shop_order', array( __CLASS__, 'bulk_actions' ) );
		add_filter( 'bulk_actions-woocommerce_page_wc-orders', array( __CLASS__, 'bulk_actions' ) );
		add_filter( 'handle_bulk_actions-edit-shop_order', array( __CLASS__, 'handle_bulk' ), 10, 3 );
		add_filter( 'handle_bulk_actions-woocommerce_page_wc-orders', array( __CLASS__, 'handle_bulk' ), 10, 3 );
		add_action( 'azb_send_order_job', array( __CLASS__, 'job_send' ) );
		add_action( 'woocommerce_order_list_table_restrict_manage_orders', array( __CLASS__, 'filter_dropdown' ) );
		add_action( 'restrict_manage_posts', array( __CLASS__, 'filter_dropdown_legacy' ) );
		add_filter( 'woocommerce_order_list_table_prepare_items_query_args', array( __CLASS__, 'filter_hpos' ) );
		add_action( 'pre_get_posts', array( __CLASS__, 'filter_legacy' ) );
		add_action( 'admin_notices', array( __CLASS__, 'bulk_notice' ) );
		// Optional: show the tracking number to the customer (My account, thank-you page, emails).
		add_action( 'woocommerce_order_details_after_order_table', array( __CLASS__, 'customer_tracking' ) );
		add_action( 'woocommerce_email_order_meta', array( __CLASS__, 'email_tracking' ), 20, 3 );
	}

	// ---------------------------------------------------------------- order data

	/** This website's id in order references ("shop.com" or "shop.com/bd" for a sub-folder install). */
	public static function site_key() {
		$u    = wp_parse_url( home_url() );
		$path = isset( $u['path'] ) ? trim( $u['path'], '/' ) : '';
		return strtolower( ( isset( $u['host'] ) ? $u['host'] : 'site' ) . ( isset( $u['port'] ) ? ':' . $u['port'] : '' ) . ( $path ? '/' . $path : '' ) );
	}

	/** Unique order reference at Aziz Bazar: site#order-id (-rN when sent again after a cancellation). */
	public static function external_id( WC_Order $order ) {
		$n = max( 1, (int) $order->get_meta( '_azb_attempt' ) );
		return self::site_key() . '#' . $order->get_id() . ( $n > 1 ? '-r' . $n : '' );
	}

	/** WooCommerce order id from an Aziz Bazar external_id, or 0 when it belongs to another website. */
	public static function order_id_from_external( $ext ) {
		$ext = (string) $ext;
		if ( ctype_digit( $ext ) ) {
			return (int) $ext; // sent by plugin 1.2 or older
		}
		$pos = strrpos( $ext, '#' );
		if ( false === $pos || substr( $ext, 0, $pos ) !== self::site_key() ) {
			return 0;
		}
		return (int) preg_replace( '/-r\d+$/', '', substr( $ext, $pos + 1 ) );
	}

	/** Aziz Bazar product/variant linked to a WooCommerce product (imported, or linked by hand for orders). */
	public static function link_of( WC_Product $product ) {
		$parent = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : $product;
		if ( ! $parent ) {
			return array( '', '' );
		}
		$pid = (string) $parent->get_meta( '_azb_product_id' );
		if ( ! $pid ) {
			$pid = (string) $parent->get_meta( '_azb_link_product_id' );
		}
		$vid = '';
		if ( $pid ) {
			$vid = (string) $product->get_meta( '_azb_variant_id' );
			if ( ! $vid ) {
				$vid = (string) $product->get_meta( '_azb_link_variant_id' );
			}
		}
		return array( $pid, $vid );
	}

	private static function imported( WC_Product $product ) {
		$parent = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : $product;
		return $parent && $parent->get_meta( '_azb_product_id' );
	}

	/**
	 * Every line of the order, marked as Aziz Bazar (linked) or the reseller's own product.
	 * @return array<int, array>
	 */
	public static function lines( WC_Order $order ) {
		$out = array();
		foreach ( $order->get_items() as $item_id => $item ) {
			/** @var WC_Order_Item_Product $item */
			if ( ! is_a( $item, 'WC_Order_Item_Product' ) ) {
				continue;
			}
			$product = $item->get_product();
			list( $pid, $vid ) = $product ? self::link_of( $product ) : array( '', '' );
			$img = '';
			if ( $product && $product->get_image_id() ) {
				$img = (string) wp_get_attachment_image_url( $product->get_image_id(), 'thumbnail' );
			} elseif ( $product && $product->is_type( 'variation' ) ) {
				$parent = wc_get_product( $product->get_parent_id() );
				$img    = $parent && $parent->get_image_id() ? (string) wp_get_attachment_image_url( $parent->get_image_id(), 'thumbnail' ) : '';
			}
			$out[] = array(
				'item_id'      => (int) $item_id,
				'name'         => $item->get_name(),
				'quantity'     => (int) $item->get_quantity(),
				'total'        => round( (float) $item->get_total(), 2 ),
				'image'        => $img,
				'product_id'   => $pid,
				'variant_id'   => $vid,
				'linked'       => '' !== $pid,
				// linked by hand (not imported): can be changed from the review window, e.g. to pick a size / colour
				'manual'       => '' !== $pid && $product && ! self::imported( $product ),
				'wc_product'   => $product ? ( $product->is_type( 'variation' ) ? $product->get_parent_id() : $product->get_id() ) : 0,
				'wc_variation' => $product && $product->is_type( 'variation' ) ? $product->get_id() : 0,
			);
		}
		return $out;
	}

	/** Items in the order that come from Aziz Bazar (kept for older code paths). @return array<int, array> */
	public static function azb_items( WC_Order $order ) {
		return array_values( array_filter( self::lines( $order ), static function ( $l ) { return $l['linked']; } ) );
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

	/** 01XXXXXXXXX from +880 1…, 880…, spaces, dashes or Bangla digits; the input back unchanged if it is not a BD mobile. */
	public static function clean_phone( $p ) {
		$p = strtr( (string) $p, array( '০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9' ) );
		$d = preg_replace( '/\D/', '', $p );
		if ( 0 === strpos( $d, '880' ) ) {
			$d = substr( $d, 2 );
		} elseif ( 0 === strpos( $d, '88' ) && 13 === strlen( $d ) ) {
			$d = substr( $d, 2 );
		}
		return preg_match( '/^01[3-9]\d{8}$/', $d ) ? $d : trim( (string) $p );
	}

	/** Delivery charges and other order rules from Aziz Bazar (cached one hour). */
	public static function rules() {
		$r = get_transient( 'azb_rules' );
		if ( is_array( $r ) ) {
			return $r;
		}
		$res = AZB_API::get( '/shipping' );
		if ( is_wp_error( $res ) ) {
			return array();
		}
		$r = (array) $res['data'];
		set_transient( 'azb_rules', $r, HOUR_IN_SECONDS );
		return $r;
	}

	public static function delivery_charge( $zone ) {
		$r = self::rules();
		return isset( $r['delivery_charges'][ $zone ] ) ? (float) $r['delivery_charges'][ $zone ] : ( 'inside_dhaka' === $zone ? 60.0 : 120.0 );
	}

	/** What the customer still owes on the website (order total less refunds). */
	private static function site_total( WC_Order $order ) {
		return round( max( 0, (float) $order->get_total() - (float) $order->get_total_refunded() ), 2 );
	}

	/** Paid online (any gateway except cash on delivery)? */
	public static function paid_online( WC_Order $order ) {
		return $order->get_date_paid() && ! in_array( $order->get_payment_method(), array( 'cod', '' ), true );
	}

	/** Fingerprint of what Aziz Bazar received, to notice later edits. */
	public static function fingerprint( WC_Order $order ) {
		$l = array_map( static function ( $x ) { return array( $x['item_id'], $x['quantity'], $x['total'], $x['product_id'], $x['variant_id'] ); }, self::lines( $order ) );
		return md5( wp_json_encode( array( $l, self::clean_phone( $order->get_billing_phone() ), self::address( $order ), self::site_total( $order ) ) ) );
	}

	public static function changed_since_sent( WC_Order $order ) {
		$h = (string) $order->get_meta( '_azb_sent_hash' );
		return $h && $order->get_meta( '_azb_order_id' ) && ! in_array( $order->get_meta( '_azb_stage' ), array( 'cancelled', 'returned', 'delivered' ), true ) && $h !== self::fingerprint( $order );
	}

	/**
	 * The order as it will be sent, with the reseller's changes from the review window.
	 * @param array $o name, phone, address, zone, price_mode (site|items), customer_paid, note
	 * @return array{payload: array, lines: array, own: int, site_total: float, price_mode: string, customer_paid: float, defaults: array}
	 */
	public static function draft( WC_Order $order, array $o = array() ) {
		$lines = self::lines( $order );
		$azb   = array_values( array_filter( $lines, static function ( $l ) { return $l['linked']; } ) );
		$own   = count( $lines ) - count( $azb );
		$zone  = isset( $o['zone'] ) && in_array( $o['zone'], array( 'inside_dhaka', 'outside_dhaka' ), true ) ? $o['zone'] : self::guess_zone( $order );
		$name  = trim( ( $order->get_shipping_first_name() ? $order->get_shipping_first_name() . ' ' . $order->get_shipping_last_name() : $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ) );
		$phone = $order->get_shipping_phone() ? $order->get_shipping_phone() : $order->get_billing_phone();
		$total = self::site_total( $order );
		$items = round( array_sum( array_column( $azb, 'total' ) ), 2 );
		// Default: the courier collects what the customer was told on the website (whole order from Aziz Bazar),
		// otherwise the Aziz Bazar items' prices plus the Aziz Bazar delivery charge (a separate parcel).
		$mode  = isset( $o['price_mode'] ) && in_array( $o['price_mode'], array( 'site', 'items' ), true ) ? $o['price_mode'] : 'site';
		if ( $own > 0 || $total <= self::delivery_charge( $zone ) ) {
			$mode = 'items';
		}
		// Already booked with the reseller's own courier: no Aziz Bazar delivery charge, we only pack and hand over.
		$courier = array();
		foreach ( array( 'provider' => 'courier_provider', 'consignment_id' => 'courier_cid', 'tracking_code' => 'courier_tracking' ) as $k => $from ) {
			$courier[ $k ] = isset( $o[ $from ] ) ? trim( (string) $o[ $from ] ) : '';
		}
		$self = '' !== $courier['consignment_id'];
		$parcel = 'site' === $mode ? $total : $items + ( $self ? 0 : self::delivery_charge( $zone ) );
		$paid   = isset( $o['customer_paid'] ) && '' !== $o['customer_paid'] ? max( 0, (float) $o['customer_paid'] ) : ( self::paid_online( $order ) ? $parcel : 0.0 );
		$note   = isset( $o['note'] ) ? (string) $o['note'] : (string) $order->get_customer_note();
		$payload = array(
			'external_id'     => self::external_id( $order ),
			'external_number' => (string) $order->get_order_number(),
			'source_site'     => self::site_key(),
			'customer'        => array(
				'name'    => isset( $o['name'] ) && '' !== trim( $o['name'] ) ? trim( $o['name'] ) : $name,
				'phone'   => self::clean_phone( isset( $o['phone'] ) && '' !== trim( $o['phone'] ) ? $o['phone'] : $phone ),
				'address' => isset( $o['address'] ) && '' !== trim( $o['address'] ) ? trim( $o['address'] ) : self::address( $order ),
			),
			'shipping_zone'   => $zone,
			'items'           => array_map(
				static function ( $i ) {
					$x = array( 'product_id' => $i['product_id'], 'quantity' => $i['quantity'] );
					if ( $i['variant_id'] ) {
						$x['variant_id'] = $i['variant_id'];
					}
					return $x;
				},
				$azb
			),
			'customer_paid'   => round( min( $paid, $parcel ), 2 ),
			'notes'           => mb_substr( trim( $note ), 0, 1000 ),
		);
		if ( 'site' === $mode ) {
			$payload['customer_total'] = $total;
		} else {
			$payload['sale_amount'] = $items;
		}
		if ( $self ) {
			$payload['courier'] = $courier;
		}
		return array(
			'payload'       => $payload,
			'lines'         => $lines,
			'own'           => $own,
			'site_total'    => $total,
			'items_total'   => $items,
			'price_mode'    => $mode,
			'customer_paid' => $payload['customer_paid'],
			'paid_online'   => self::paid_online( $order ),
		);
	}

	/** A customer's delivery record (cached one hour per phone). */
	public static function risk( $phone ) {
		$phone = self::clean_phone( $phone );
		if ( ! preg_match( '/^01[3-9]\d{8}$/', $phone ) ) {
			return null;
		}
		$k = 'azb_risk_' . md5( $phone );
		$r = get_transient( $k );
		if ( is_array( $r ) ) {
			return $r;
		}
		$res = AZB_API::get( '/customers/risk', array( 'phone' => $phone ) );
		if ( is_wp_error( $res ) ) {
			return null;
		}
		set_transient( $k, (array) $res['data'], HOUR_IN_SECONDS );
		return (array) $res['data'];
	}

	/**
	 * Check an order without sending it: Aziz Bazar's money and problems, local problems, customer record.
	 * @return array
	 */
	public static function preview( WC_Order $order, array $o = array() ) {
		$d        = self::draft( $order, $o );
		$problems = array();
		if ( ! array_filter( $d['lines'], static function ( $l ) { return $l['linked']; } ) ) {
			$problems[] = array( 'code' => 'no_items', 'message' => __( 'No product in this order is linked to Aziz Bazar. Link the products below, or send it yourself.', 'azizbazar-reseller-sync' ) );
		}
		if ( ! preg_match( '/^01[3-9]\d{8}$/', $d['payload']['customer']['phone'] ) ) {
			$problems[] = array( 'code' => 'phone', 'message' => __( 'The phone number is not a Bangladeshi mobile number (01XXXXXXXXX).', 'azizbazar-reseller-sync' ) );
		}
		if ( mb_strlen( $d['payload']['customer']['address'] ) < 5 ) {
			$problems[] = array( 'code' => 'address', 'message' => __( 'Enter the full delivery address.', 'azizbazar-reseller-sync' ) );
		}
		$quote = null;
		if ( ! $problems ) {
			$res = AZB_API::request( 'POST', '/orders/preview', array(), $d['payload'] );
			if ( is_wp_error( $res ) ) {
				$problems[] = array( 'code' => $res->get_error_code(), 'message' => AZB_API::message( $res ) );
			} else {
				$quote = $res['data'];
				foreach ( (array) $quote['problems'] as $p ) {
					$problems[] = $p;
				}
			}
		}
		return array(
			'order'    => array( 'id' => $order->get_id(), 'number' => $order->get_order_number(), 'site_total' => $d['site_total'], 'items_total' => $d['items_total'], 'paid_online' => $d['paid_online'], 'payment' => $order->get_payment_method_title() ),
			'lines'    => $d['lines'],
			'own'      => $d['own'],
			'customer' => $d['payload']['customer'],
			'zone'     => $d['payload']['shipping_zone'],
			'price_mode'    => $d['price_mode'],
			'customer_paid' => $d['customer_paid'],
			'courier'  => isset( $d['payload']['courier'] ) ? $d['payload']['courier'] : null,
			'note'     => $d['payload']['notes'],
			'quote'    => $quote,
			'problems' => $problems,
			'can_send' => ! $problems && $quote && ! empty( $quote['can_place'] ),
			'risk'     => self::risk( $d['payload']['customer']['phone'] ),
			'topup'    => 'https://azizbazar.com/reseller?section=wallet',
		);
	}

	/**
	 * Send one WooCommerce order to Aziz Bazar.
	 * @param array|string $o review-window changes (or a delivery zone, as in older versions)
	 * @return array|WP_Error API order
	 */
	public static function send( WC_Order $order, $o = array() ) {
		if ( ! is_array( $o ) ) {
			$o = $o ? array( 'zone' => $o ) : array();
		}
		if ( $order->get_meta( '_azb_order_id' ) ) {
			return new WP_Error( 'already_sent', sprintf( __( 'Already sent as %s.', 'azizbazar-reseller-sync' ), $order->get_meta( '_azb_order_number' ) ) );
		}
		$lock = 'azb_sending_' . $order->get_id();
		if ( get_transient( $lock ) ) {
			return new WP_Error( 'busy', __( 'This order is being sent right now. Wait a moment and refresh.', 'azizbazar-reseller-sync' ) );
		}
		set_transient( $lock, 1, 60 );
		$d = self::draft( $order, $o );
		if ( ! $d['payload']['items'] ) {
			delete_transient( $lock );
			return new WP_Error( 'no_items', __( 'This order has no Aziz Bazar products.', 'azizbazar-reseller-sync' ) );
		}
		$ext = $d['payload']['external_id'];
		$res = AZB_API::request( 'POST', '/orders', array(), $d['payload'], array( 'Idempotency-Key' => 'wc-' . $ext ) );
		if ( is_wp_error( $res ) && 'network_error' === $res->get_error_code() ) {
			// The answer was lost: ask whether the order arrived before saying it failed (a retry never duplicates).
			$check = AZB_API::get( '/orders/' . rawurlencode( 'ext:' . $ext ) );
			if ( ! is_wp_error( $check ) ) {
				$res = $check;
			}
		}
		delete_transient( $lock );
		if ( is_wp_error( $res ) ) {
			$msg = AZB_API::message( $res );
			$order->update_meta_data( '_azb_last_error', $msg );
			$order->add_order_note( sprintf( __( 'Aziz Bazar did not accept this order: %s', 'azizbazar-reseller-sync' ), $msg ) );
			$order->save();
			AZB_Log::error( sprintf( 'Order #%d not sent: %s', $order->get_id(), $msg ) );
			return $res;
		}
		$r = $res['data'];
		$order->delete_meta_data( '_azb_last_error' );
		$order->update_meta_data( '_azb_order_id', $r['id'] );
		$order->update_meta_data( '_azb_order_number', $r['order_number'] );
		$order->update_meta_data( '_azb_sent_hash', self::fingerprint( $order ) );
		$order->update_meta_data( '_azb_sent_at', time() );
		$m = $r['money'];
		$order->add_order_note(
			isset( $d['payload']['courier'] ) ? sprintf(
				/* translators: 1 order number 2 courier 3 parcel id */
				__( 'Sent to Aziz Bazar as %1$s for your own %2$s parcel %3$s. Aziz Bazar packs it and hands it to your courier.', 'azizbazar-reseller-sync' ),
				$r['order_number'],
				$d['payload']['courier']['provider'],
				$d['payload']['courier']['consignment_id']
			) : sprintf(
				/* translators: 1 order number 2 courier collects 3 profit */
				__( 'Sent to Aziz Bazar as %1$s. Courier collects ৳%2$s from the customer. Your profit: ৳%3$s (pending until delivery).', 'azizbazar-reseller-sync' ),
				$r['order_number'],
				number_format_i18n( isset( $m['courier_collects'] ) ? $m['courier_collects'] : $m['customer_pays'], 2 ),
				number_format_i18n( $m['your_profit'], 2 )
			)
		);
		if ( ! $order->has_status( array( 'completed', 'cancelled', 'refunded', 'failed', self::SENT_STATUS ) ) ) {
			$order->update_status( self::SENT_STATUS );
		}
		self::apply( $order, $r, false );
		AZB_Log::info( sprintf( 'Order #%d sent as %s.', $order->get_id(), $r['order_number'] ) );
		return $r;
	}

	/** After Aziz Bazar cancelled (or the order came back), allow sending it again under a new reference. */
	public static function reset_for_resend( WC_Order $order ) {
		if ( ! in_array( $order->get_meta( '_azb_stage' ), array( 'cancelled', 'returned' ), true ) ) {
			return new WP_Error( 'not_cancelled', __( 'Only a cancelled or returned order can be sent again.', 'azizbazar-reseller-sync' ) );
		}
		$old = $order->get_meta( '_azb_order_number' );
		foreach ( array( '_azb_order_id', '_azb_order_number', '_azb_stage', '_azb_next_step', '_azb_tracking', '_azb_consignment', '_azb_courier', '_azb_sent_hash', '_azb_last_error' ) as $k ) {
			$order->delete_meta_data( $k );
		}
		$order->update_meta_data( '_azb_attempt', max( 1, (int) $order->get_meta( '_azb_attempt' ) ) + 1 );
		$order->add_order_note( sprintf( __( 'Ready to send to Aziz Bazar again (the earlier order %s stays cancelled).', 'azizbazar-reseller-sync' ), $old ) );
		$order->save();
		return true;
	}

	/** Link a WooCommerce product (or variation) to an Aziz Bazar product for orders, without changing it. */
	public static function link_product( $wc_product, $wc_variation, $azb_product, $azb_variant ) {
		$p = wc_get_product( $wc_product );
		if ( ! $p || ! $azb_product ) {
			return new WP_Error( 'bad_link', __( 'Choose a product to link.', 'azizbazar-reseller-sync' ) );
		}
		if ( ! $p->get_meta( '_azb_product_id' ) ) {
			$p->update_meta_data( '_azb_link_product_id', $azb_product );
			$p->save();
		}
		$target = $wc_variation ? wc_get_product( $wc_variation ) : $p;
		if ( $target && ! $target->get_meta( '_azb_variant_id' ) ) {
			if ( $azb_variant ) {
				$target->update_meta_data( '_azb_link_variant_id', $azb_variant );
			} else {
				$target->delete_meta_data( '_azb_link_variant_id' ); // product without sizes/colours: drop an old choice
			}
			$target->save();
		}
		AZB_Log::info( sprintf( 'Linked product #%d to Aziz Bazar product %s for orders.', $wc_variation ? $wc_variation : $wc_product, $azb_product ) );
		return true;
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

	public static function stage_label( $stage ) {
		return isset( self::STAGE_LABELS[ $stage ] ) ? self::STAGE_LABELS[ $stage ] : (string) $stage;
	}

	public static function render_box( $post_or_order ) {
		$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( $post_or_order->ID );
		if ( ! $order ) {
			return;
		}
		$lines = self::lines( $order );
		echo '<div class="azb-box" data-order="' . esc_attr( $order->get_id() ) . '">';
		$num = $order->get_meta( '_azb_order_number' );
		if ( $num ) {
			$stage = $order->get_meta( '_azb_stage' );
			echo '<p><strong>' . esc_html( $num ) . '</strong><br><span class="azb-stage azb-stage-' . esc_attr( $stage ) . '">' . esc_html( self::stage_label( $stage ) ) . '</span></p>';
			if ( $order->get_meta( '_azb_next_step' ) ) {
				echo '<p class="description">' . esc_html( $order->get_meta( '_azb_next_step' ) ) . '</p>';
			}
			foreach ( array( '_azb_courier' => __( 'Courier', 'azizbazar-reseller-sync' ), '_azb_consignment' => __( 'Consignment', 'azizbazar-reseller-sync' ), '_azb_tracking' => __( 'Tracking', 'azizbazar-reseller-sync' ) ) as $k => $l ) {
				if ( $order->get_meta( $k ) ) {
					echo '<p>' . esc_html( $l ) . ': <code>' . esc_html( $order->get_meta( $k ) ) . '</code></p>';
				}
			}
			if ( self::changed_since_sent( $order ) ) {
				echo '<p class="azb-warn">' . esc_html__( 'This order was changed after it was sent. Aziz Bazar still has the old version — send the team a note, or cancel the order and send it again.', 'azizbazar-reseller-sync' ) . '</p>';
				echo '<p><textarea class="azb-note-text" rows="2" style="width:100%" placeholder="' . esc_attr__( 'e.g. Customer changed size to L', 'azizbazar-reseller-sync' ) . '"></textarea><button type="button" class="button azb-note">' . esc_html__( 'Send note to Aziz Bazar', 'azizbazar-reseller-sync' ) . '</button></p>';
			}
			echo '<p><button type="button" class="button azb-refresh">' . esc_html__( 'Refresh status', 'azizbazar-reseller-sync' ) . '</button>';
			if ( in_array( $order->get_meta( '_azb_stage' ), array( 'cancelled', 'returned' ), true ) ) {
				echo ' <button type="button" class="button azb-resend">' . esc_html__( 'Send again', 'azizbazar-reseller-sync' ) . '</button>';
			}
			echo '</p>';
		} else {
			$azb = count( array_filter( $lines, static function ( $l ) { return $l['linked']; } ) );
			echo '<p>' . esc_html( sprintf( __( '%1$d of %2$d products are from Aziz Bazar.', 'azizbazar-reseller-sync' ), $azb, count( $lines ) ) ) . '</p>';
			if ( $order->get_meta( '_azb_last_error' ) ) {
				echo '<p class="azb-error">' . esc_html( $order->get_meta( '_azb_last_error' ) ) . '</p>';
			}
			echo '<p><button type="button" class="button button-primary azb-open">' . esc_html__( 'Send to Aziz Bazar…', 'azizbazar-reseller-sync' ) . '</button></p>';
			echo '<p class="description">' . esc_html__( 'You will see the money, stock and customer record before anything is sent.', 'azizbazar-reseller-sync' ) . '</p>';
		}
		echo '<p class="azb-msg" role="status"></p></div>';
	}

	private static function check_ajax() {
		check_ajax_referer( 'azb_admin', 'nonce' );
		$order = wc_get_order( absint( $_POST['order_id'] ?? 0 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $order || ! current_user_can( 'edit_shop_orders' ) ) {
			wp_send_json_error( array( 'message' => __( 'Not allowed.', 'azizbazar-reseller-sync' ) ), 403 );
		}
		return $order;
	}

	/** Review-window values from the request. */
	private static function posted_options() {
		$o = array();
		foreach ( array( 'name', 'phone', 'address', 'zone', 'price_mode', 'customer_paid', 'courier_provider', 'courier_cid', 'courier_tracking' ) as $k ) {
			if ( isset( $_POST[ $k ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
				$o[ $k ] = sanitize_text_field( wp_unslash( $_POST[ $k ] ) ); // phpcs:ignore WordPress.Security.NonceVerification
			}
		}
		if ( isset( $_POST['address'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$o['address'] = sanitize_textarea_field( wp_unslash( $_POST['address'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
		}
		if ( isset( $_POST['note'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$o['note'] = sanitize_textarea_field( wp_unslash( $_POST['note'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
		}
		return $o;
	}

	public static function ajax_preview() {
		$order = self::check_ajax();
		if ( $order->get_meta( '_azb_order_id' ) ) {
			wp_send_json_error( array( 'message' => sprintf( __( 'Already sent as %s.', 'azizbazar-reseller-sync' ), $order->get_meta( '_azb_order_number' ) ) ) );
		}
		wp_send_json_success( self::preview( $order, self::posted_options() ) );
	}

	public static function ajax_send() {
		$order = self::check_ajax();
		$res   = self::send( $order, self::posted_options() );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		wp_send_json_success( array( 'message' => sprintf( __( 'Sent as %s.', 'azizbazar-reseller-sync' ), $res['order_number'] ), 'number' => $res['order_number'] ) );
	}

	/** One click from the list: send straight away when nothing needs a look, otherwise the window opens. */
	public static function ajax_quick() {
		$order = self::check_ajax();
		$p     = self::preview( $order );
		$risky = isset( $p['risk']['level'] ) && 'high' === $p['risk']['level'];
		if ( 'problems_only' === AZB_Settings::get( 'send_review' ) && $p['can_send'] && ! $p['own'] && ! $risky ) {
			$res = self::send( $order );
			if ( ! is_wp_error( $res ) ) {
				wp_send_json_success( array( 'sent' => true, 'message' => sprintf( __( 'Sent as %s.', 'azizbazar-reseller-sync' ), $res['order_number'] ) ) );
			}
		}
		wp_send_json_success( array( 'sent' => false, 'preview' => $p ) );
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

	public static function ajax_resend() {
		$order = self::check_ajax();
		$res   = self::reset_for_resend( $order );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => $res->get_error_message() ) );
		}
		wp_send_json_success( array( 'message' => __( 'Ready — opening the send window.', 'azizbazar-reseller-sync' ) ) );
	}

	public static function ajax_note() {
		$order = self::check_ajax();
		$text  = isset( $_POST['text'] ) ? sanitize_textarea_field( wp_unslash( $_POST['text'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		if ( '' === trim( $text ) ) {
			wp_send_json_error( array( 'message' => __( 'Write the note first.', 'azizbazar-reseller-sync' ) ) );
		}
		$res = AZB_API::request( 'POST', '/orders/' . rawurlencode( (string) $order->get_meta( '_azb_order_id' ) ) . '/notes', array(), array( 'text' => mb_substr( $text, 0, 1000 ), 'for' => 'team' ) );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		$order->update_meta_data( '_azb_sent_hash', self::fingerprint( $order ) ); // the team now knows about the change
		$order->add_order_note( sprintf( __( 'Note sent to Aziz Bazar: %s', 'azizbazar-reseller-sync' ), $text ) );
		$order->save();
		wp_send_json_success( array( 'message' => __( 'Note sent to the Aziz Bazar team.', 'azizbazar-reseller-sync' ) ) );
	}

	/** Search Aziz Bazar products to link an order line. */
	public static function ajax_find() {
		check_ajax_referer( 'azb_admin', 'nonce' );
		if ( ! current_user_can( 'edit_shop_orders' ) ) {
			wp_send_json_error( array( 'message' => __( 'Not allowed.', 'azizbazar-reseller-sync' ) ), 403 );
		}
		$q   = isset( $_POST['q'] ) ? sanitize_text_field( wp_unslash( $_POST['q'] ) ) : '';
		$res = AZB_API::get( '/products', array( 'search' => $q, 'per_page' => 8 ) );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		$rows = array();
		foreach ( (array) $res['data'] as $p ) {
			$rows[] = array(
				'id'       => $p['id'],
				'name'     => $p['name'],
				'image'    => isset( $p['images'][0]['url'] ) ? $p['images'][0]['url'] : '',
				'cost'     => $p['your_cost'],
				'stock'    => $p['total_stock'],
				'variants' => array_map(
					static function ( $v ) {
						return array( 'id' => $v['id'], 'label' => trim( implode( ' / ', array_filter( array( $v['size'], $v['color'] ) ) ) ) ?: $v['sku'], 'stock' => $v['stock'] );
					},
					$p['has_variants'] ? (array) $p['variants'] : array()
				),
			);
		}
		wp_send_json_success( array( 'rows' => $rows ) );
	}

	public static function ajax_link() {
		$order = self::check_ajax();
		if ( ! current_user_can( 'edit_products' ) ) {
			wp_send_json_error( array( 'message' => __( 'You need permission to edit products to link them.', 'azizbazar-reseller-sync' ) ), 403 );
		}
		$item  = $order->get_item( absint( $_POST['item_id'] ?? 0 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $item || ! is_a( $item, 'WC_Order_Item_Product' ) ) {
			wp_send_json_error( array( 'message' => __( 'Order line not found.', 'azizbazar-reseller-sync' ) ) );
		}
		$res = self::link_product( $item->get_product_id(), $item->get_variation_id(), sanitize_text_field( wp_unslash( $_POST['azb_product'] ?? '' ) ), sanitize_text_field( wp_unslash( $_POST['azb_variant'] ?? '' ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => $res->get_error_message() ) );
		}
		wp_send_json_success( array( 'message' => __( 'Linked.', 'azizbazar-reseller-sync' ) ) );
	}

	// ---------------------------------------------------------------- list column, filter and bulk send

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
		echo '<div class="azb-cell" data-order="' . esc_attr( $order->get_id() ) . '">';
		$num = $order->get_meta( '_azb_order_number' );
		if ( $num ) {
			$stage = $order->get_meta( '_azb_stage' );
			echo '<span class="azb-stage azb-stage-' . esc_attr( $stage ) . '">' . esc_html( self::stage_label( $stage ) ) . '</span><br><small>' . esc_html( $num ) . '</small>';
			if ( $order->get_meta( '_azb_tracking' ) ) {
				echo '<br><small>' . esc_html( $order->get_meta( '_azb_tracking' ) ) . '</small>';
			}
			if ( self::changed_since_sent( $order ) ) {
				echo '<br><small class="azb-warn">' . esc_html__( 'Changed after sending', 'azizbazar-reseller-sync' ) . '</small>';
			}
		} elseif ( self::azb_items( $order ) ) {
			if ( $order->get_meta( '_azb_queued' ) ) {
				echo '<span class="azb-stage">' . esc_html__( 'Sending…', 'azizbazar-reseller-sync' ) . '</span>';
			} else {
				if ( $order->get_meta( '_azb_last_error' ) ) {
					echo '<span class="azb-error" title="' . esc_attr( $order->get_meta( '_azb_last_error' ) ) . '">' . esc_html__( 'Not sent', 'azizbazar-reseller-sync' ) . '</span><br>';
				}
				echo '<button type="button" class="button button-small azb-quick">' . esc_html( $order->get_meta( '_azb_last_error' ) ? __( 'Retry', 'azizbazar-reseller-sync' ) : __( 'Send', 'azizbazar-reseller-sync' ) ) . '</button>';
			}
		} else {
			echo '—';
		}
		echo '</div>';
	}

	public static function filter_dropdown() {
		$v = isset( $_GET['azb_state'] ) ? sanitize_key( wp_unslash( $_GET['azb_state'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		echo '<select name="azb_state"><option value="">' . esc_html__( 'Aziz Bazar: all', 'azizbazar-reseller-sync' ) . '</option>';
		foreach ( array( 'not_sent' => __( 'Not sent to Aziz Bazar', 'azizbazar-reseller-sync' ), 'sent' => __( 'Sent to Aziz Bazar', 'azizbazar-reseller-sync' ), 'problem' => __( 'Aziz Bazar: problem', 'azizbazar-reseller-sync' ) ) as $k => $l ) {
			echo '<option value="' . esc_attr( $k ) . '"' . selected( $v, $k, false ) . '>' . esc_html( $l ) . '</option>';
		}
		echo '</select>';
	}

	public static function filter_dropdown_legacy( $post_type ) {
		if ( 'shop_order' === $post_type ) {
			self::filter_dropdown();
		}
	}

	private static function filter_meta() {
		$v = isset( $_GET['azb_state'] ) ? sanitize_key( wp_unslash( $_GET['azb_state'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		if ( 'sent' === $v ) {
			return array( array( 'key' => '_azb_order_id', 'compare' => 'EXISTS' ) );
		}
		if ( 'problem' === $v ) {
			return array( array( 'key' => '_azb_last_error', 'compare' => 'EXISTS' ) );
		}
		if ( 'not_sent' === $v ) {
			return array( array( 'key' => '_azb_order_id', 'compare' => 'NOT EXISTS' ) );
		}
		return null;
	}

	public static function filter_hpos( $args ) {
		$m = self::filter_meta();
		if ( $m ) {
			$args['meta_query'] = array_merge( isset( $args['meta_query'] ) ? (array) $args['meta_query'] : array(), $m ); // phpcs:ignore WordPress.DB.SlowDBQuery
		}
		return $args;
	}

	public static function filter_legacy( $q ) {
		if ( ! is_admin() || ! $q->is_main_query() || 'shop_order' !== $q->get( 'post_type' ) ) {
			return;
		}
		$m = self::filter_meta();
		if ( $m ) {
			$q->set( 'meta_query', array_merge( (array) $q->get( 'meta_query' ), $m ) );
		}
	}

	public static function bulk_actions( $actions ) {
		$actions['azb_send'] = __( 'Send to Aziz Bazar', 'azizbazar-reseller-sync' );
		return $actions;
	}

	/** Bulk send: each order is sent in the background, one by one; results show in the Aziz Bazar column. */
	public static function handle_bulk( $redirect, $action, $ids ) {
		if ( 'azb_send' !== $action || ! current_user_can( 'edit_shop_orders' ) ) {
			return $redirect;
		}
		$queued = 0;
		$skip   = 0;
		foreach ( array_map( 'absint', (array) $ids ) as $id ) {
			$order = wc_get_order( $id );
			if ( ! $order || $order->get_meta( '_azb_order_id' ) || ! self::azb_items( $order ) ) {
				++$skip;
				continue;
			}
			$order->update_meta_data( '_azb_queued', time() );
			$order->delete_meta_data( '_azb_last_error' );
			$order->save();
			if ( function_exists( 'as_enqueue_async_action' ) ) {
				as_enqueue_async_action( 'azb_send_order_job', array( 'order_id' => $id ), 'azizbazar' );
			} else {
				wp_schedule_single_event( time() + $queued, 'azb_send_order_job', array( $id ) );
			}
			++$queued;
		}
		return add_query_arg( array( 'azb_bulk' => $queued, 'azb_skip' => $skip ), $redirect );
	}

	public static function job_send( $order_id ) {
		$order = wc_get_order( is_array( $order_id ) ? (int) $order_id['order_id'] : (int) $order_id );
		if ( ! $order ) {
			return;
		}
		$order->delete_meta_data( '_azb_queued' );
		$order->save();
		if ( ! $order->get_meta( '_azb_order_id' ) ) {
			self::send( $order );
		}
	}

	public static function bulk_notice() {
		if ( ! isset( $_GET['azb_bulk'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		$n = absint( $_GET['azb_bulk'] ); // phpcs:ignore WordPress.Security.NonceVerification
		$s = absint( $_GET['azb_skip'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		echo '<div class="notice notice-info is-dismissible"><p>' . esc_html( sprintf( __( '%1$d orders are being sent to Aziz Bazar in the background — the Aziz Bazar column shows each result (refresh in a minute). %2$d skipped (already sent or no Aziz Bazar products).', 'azizbazar-reseller-sync' ), $n, $s ) ) . '</p></div>';
	}

	// ---------------------------------------------------------------- tracking for the customer (optional)

	public static function customer_tracking( $order ) {
		if ( 'yes' !== AZB_Settings::get( 'show_tracking' ) || ! $order instanceof WC_Order || ! $order->get_meta( '_azb_tracking' ) ) {
			return;
		}
		echo '<section class="azb-tracking"><h2>' . esc_html__( 'Delivery', 'azizbazar-reseller-sync' ) . '</h2><p>';
		if ( $order->get_meta( '_azb_courier' ) ) {
			echo esc_html( $order->get_meta( '_azb_courier' ) ) . ' · ';
		}
		echo esc_html__( 'Tracking number:', 'azizbazar-reseller-sync' ) . ' <strong>' . esc_html( $order->get_meta( '_azb_tracking' ) ) . '</strong></p></section>';
	}

	public static function email_tracking( $order, $sent_to_admin = false, $plain = false ) {
		if ( $sent_to_admin || 'yes' !== AZB_Settings::get( 'show_tracking' ) || ! $order instanceof WC_Order || ! $order->get_meta( '_azb_tracking' ) ) {
			return;
		}
		$t = sprintf( __( 'Tracking number: %s', 'azizbazar-reseller-sync' ), $order->get_meta( '_azb_tracking' ) ) . ( $order->get_meta( '_azb_courier' ) ? ' (' . $order->get_meta( '_azb_courier' ) . ')' : '' );
		echo $plain ? "\n" . esc_html( $t ) . "\n" : '<p>' . esc_html( $t ) . '</p>'; // phpcs:ignore WordPress.Security.EscapeOutput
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
		$wc_id = isset( $o['external_id'] ) ? self::order_id_from_external( $o['external_id'] ) : 0;
		$order = $wc_id ? wc_get_order( $wc_id ) : null;
		if ( $order && ! ctype_digit( (string) $o['external_id'] ) && (string) $o['external_id'] !== self::external_id( $order ) && $order->get_meta( '_azb_order_id' ) !== $o['id'] ) {
			return false; // an earlier, cancelled attempt of an order that was sent again
		}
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
