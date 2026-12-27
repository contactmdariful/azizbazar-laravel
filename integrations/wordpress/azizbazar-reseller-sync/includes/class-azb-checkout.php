<?php
defined( 'ABSPATH' ) || exit;

/**
 * Last line of defence against selling what Aziz Bazar no longer has: in the cart and when the order is
 * placed, Aziz Bazar items are checked against live stock (cached for 60 seconds). If Aziz Bazar cannot be
 * reached the check is skipped, so a network problem never blocks your checkout.
 */
class AZB_Checkout {

	private static $done = false;

	public static function init() {
		// Classic cart/checkout pages and the legacy hook.
		add_action( 'woocommerce_check_cart_items', array( __CLASS__, 'check' ) );
		// Cart & Checkout blocks (Store API).
		add_action( 'woocommerce_store_api_cart_errors', array( __CLASS__, 'store_api' ), 10, 2 );
	}

	public static function check() {
		if ( self::$done ) {
			return; // already checked through the Store API in this request
		}
		foreach ( self::problems() as $msg ) {
			wc_add_notice( $msg, 'error' );
		}
	}

	public static function store_api( $errors, $cart ) {
		self::$done = true;
		foreach ( self::problems() as $i => $msg ) {
			$errors->add( 'azb_stock_' . $i, $msg );
		}
	}

	/** @return string[] messages for Aziz Bazar items that cannot be supplied */
	public static function problems() {
		$out = array();
		if ( 'yes' !== AZB_Settings::get( 'checkout_check' ) || ! AZB_Settings::get( 'api_key' ) || ! WC()->cart ) {
			return $out;
		}
		$need = array(); // azb product id => list of [variant id|null, qty, name]
		foreach ( WC()->cart->get_cart() as $line ) {
			$product = isset( $line['data'] ) ? $line['data'] : null;
			if ( ! $product instanceof WC_Product ) {
				continue;
			}
			$parent = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : $product;
			$pid    = $parent ? (string) $parent->get_meta( '_azb_product_id' ) : '';
			if ( ! $pid ) {
				continue;
			}
			$need[ $pid ][] = array( $product->is_type( 'variation' ) ? (string) $product->get_meta( '_azb_variant_id' ) : null, (int) $line['quantity'], $product->get_name() );
		}
		if ( ! $need ) {
			return $out;
		}
		$ids   = array_keys( $need );
		sort( $ids );
		$key   = 'azb_live_' . md5( implode( ',', $ids ) );
		$items = get_transient( $key );
		if ( false === $items ) {
			$res = AZB_API::get( '/inventory', array( 'ids' => implode( ',', array_slice( $ids, 0, 100 ) ) ) );
			if ( is_wp_error( $res ) ) {
				return $out; // fail open
			}
			$items = (array) $res['data'];
			set_transient( $key, $items, MINUTE_IN_SECONDS );
			AZB_Sync::apply_items( $items, AZB_Importer::linked() ); // also corrects the shop's own stock
		}
		foreach ( $items as $item ) {
			foreach ( isset( $need[ $item['product_id'] ] ) ? $need[ $item['product_id'] ] : array() as $want ) {
				list( $vid, $qty, $name ) = $want;
				if ( empty( $item['available'] ) ) {
					/* translators: %s product name */
					$out[] = sprintf( __( '"%s" is no longer available. Please remove it from your cart.', 'azizbazar-reseller-sync' ), $name );
					continue;
				}
				$have = null;
				if ( $vid ) {
					foreach ( $item['variants'] as $v ) {
						if ( $v['id'] === $vid ) {
							$have = (int) $v['stock'];
						}
					}
					$have = null === $have ? 0 : $have;
				} elseif ( null !== $item['total_stock'] ) {
					$have = (int) $item['total_stock'];
				}
				if ( null !== $have && $have < $qty ) {
					$out[] = (
						0 === $have
							/* translators: %s product name */
							? sprintf( __( '"%s" is out of stock. Please remove it from your cart.', 'azizbazar-reseller-sync' ), $name )
							/* translators: 1 product name 2 quantity */
							: sprintf( __( 'Only %2$d of "%1$s" left. Please lower the quantity.', 'azizbazar-reseller-sync' ), $name, $have )
					);
				}
			}
		}
		return $out;
	}
}
