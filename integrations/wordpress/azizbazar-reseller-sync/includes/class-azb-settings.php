<?php
defined( 'ABSPATH' ) || exit;

/** Plugin settings (one option array). */
class AZB_Settings {
	const OPTION = 'azb_settings';

	public static function defaults() {
		return array(
			'api_key'         => '',
			'account'         => '',      // business name from /me, for display
			'pricing'         => 'suggested', // suggested | retail | markup_percent | markup_fixed
			'markup'          => 30,
			'rounding'        => 'none',  // none | 10 | 9
			'use_compare'     => 'yes',   // show Aziz Bazar compare price as regular price
			'update_prices'   => 'yes',   // keep prices updated on sync
			'update_content'  => 'no',    // overwrite title/description on sync
			'unavailable'     => 'draft', // draft | outofstock
			'sync_interval'   => 'hourly', // azb_15min | hourly | twicedaily
			'order_mode'      => 'manual', // manual | auto
			'auto_status'     => 'processing',
			'dhaka_rule'      => 'city', // city | state | always_outside
			'complete_on_delivered' => 'yes',
			'cancel_on_cancelled'   => 'yes',
			'default_status'  => 'publish',
			'auto_import'     => 'publish', // new Aziz Bazar products: publish | draft | off
			'checkout_check'  => 'yes',     // check live Aziz Bazar stock before checkout
			'send_review'     => 'always',  // always | problems_only (list "Send" sends straight away when all is fine)
			'show_tracking'   => 'no',      // show the courier tracking number to the customer
			'webhook_secret'  => '',
			'webhook_url'     => '',
		);
	}

	public static function all() {
		$s = get_option( self::OPTION, array() );
		return array_merge( self::defaults(), is_array( $s ) ? $s : array() );
	}

	public static function get( $key ) {
		$all = self::all();
		return isset( $all[ $key ] ) ? $all[ $key ] : null;
	}

	public static function update( array $changes ) {
		update_option( self::OPTION, array_merge( self::all(), $changes ), false );
	}

	/** Sanitise the settings form. */
	public static function sanitize( array $in ) {
		$d   = self::defaults();
		$out = array();
		$out['pricing']       = in_array( $in['pricing'] ?? '', array( 'suggested', 'retail', 'markup_percent', 'markup_fixed' ), true ) ? $in['pricing'] : $d['pricing'];
		$out['markup']        = max( 0, min( 100000, (float) ( $in['markup'] ?? 0 ) ) );
		$out['rounding']      = in_array( $in['rounding'] ?? '', array( 'none', '10', '9' ), true ) ? $in['rounding'] : 'none';
		foreach ( array( 'use_compare', 'update_prices', 'update_content', 'complete_on_delivered', 'cancel_on_cancelled' ) as $yn ) {
			$out[ $yn ] = ! empty( $in[ $yn ] ) ? 'yes' : 'no';
		}
		$out['unavailable']   = in_array( $in['unavailable'] ?? '', array( 'draft', 'outofstock' ), true ) ? $in['unavailable'] : 'draft';
		$out['sync_interval'] = in_array( $in['sync_interval'] ?? '', array( 'azb_15min', 'hourly', 'twicedaily' ), true ) ? $in['sync_interval'] : 'hourly';
		$out['order_mode']    = in_array( $in['order_mode'] ?? '', array( 'manual', 'auto' ), true ) ? $in['order_mode'] : 'manual';
		$out['auto_status']   = in_array( $in['auto_status'] ?? '', array( 'processing', 'on-hold', 'completed' ), true ) ? $in['auto_status'] : 'processing';
		$out['dhaka_rule']    = in_array( $in['dhaka_rule'] ?? '', array( 'city', 'state', 'always_outside' ), true ) ? $in['dhaka_rule'] : 'city';
		$out['auto_import']    = in_array( $in['auto_import'] ?? '', array( 'publish', 'draft', 'off' ), true ) ? $in['auto_import'] : 'publish';
		$out['checkout_check'] = ! empty( $in['checkout_check'] ) ? 'yes' : 'no';
		$out['send_review']    = in_array( $in['send_review'] ?? '', array( 'always', 'problems_only' ), true ) ? $in['send_review'] : 'always';
		$out['show_tracking']  = ! empty( $in['show_tracking'] ) ? 'yes' : 'no';
		$out['default_status'] = in_array( $in['default_status'] ?? '', array( 'publish', 'draft' ), true ) ? $in['default_status'] : 'publish';
		return $out;
	}

	/**
	 * Selling price in the shop from an API product/inventory item, never below Aziz Bazar's minimum.
	 * @return array{price: float, regular: float, sale: float|string}
	 */
	public static function prices( array $p ) {
		$cost = (float) $p['your_cost'];
		switch ( self::get( 'pricing' ) ) {
			case 'retail':
				$price = (float) $p['retail_price'];
				break;
			case 'markup_percent':
				$price = $cost * ( 1 + (float) self::get( 'markup' ) / 100 );
				break;
			case 'markup_fixed':
				$price = $cost + (float) self::get( 'markup' );
				break;
			default:
				$price = null !== $p['suggested_price'] ? (float) $p['suggested_price'] : (float) $p['retail_price'];
		}
		$price = max( $price, (float) $p['min_selling_price'] );
		$r     = self::get( 'rounding' );
		if ( '10' === $r ) {
			$price = ceil( $price / 10 ) * 10;
		} elseif ( '9' === $r ) {
			$price = ceil( ( $price + 1 ) / 10 ) * 10 - 1;
		} else {
			$price = ceil( $price );
		}
		$compare = isset( $p['compare_price'] ) ? (float) $p['compare_price'] : 0;
		if ( 'yes' === self::get( 'use_compare' ) && $compare > $price ) {
			return array( 'price' => $price, 'regular' => $compare, 'sale' => $price );
		}
		return array( 'price' => $price, 'regular' => $price, 'sale' => '' );
	}
}
