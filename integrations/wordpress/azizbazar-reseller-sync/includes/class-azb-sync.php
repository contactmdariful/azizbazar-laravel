<?php
defined( 'ABSPATH' ) || exit;

/**
 * Scheduled sync: stock + prices for every linked product (via /inventory, 100 ids per call), unpublishing
 * products Aziz Bazar no longer offers; content changes via /products?updated_since; order status polling.
 */
class AZB_Sync {
	const HOOK        = 'azb_sync_inventory';
	const ORDERS_HOOK = 'azb_poll_orders';

	public static function init() {
		add_filter( 'cron_schedules', array( __CLASS__, 'schedules' ) ); // phpcs:ignore WordPress.WP.CronInterval
		add_action( self::HOOK, array( __CLASS__, 'run' ) );
		add_action( self::ORDERS_HOOK, array( 'AZB_Orders', 'poll' ) );
		self::ensure_scheduled();
	}

	public static function schedules( $s ) {
		$s['azb_15min'] = array( 'interval' => 15 * MINUTE_IN_SECONDS, 'display' => __( 'Every 15 minutes', 'azizbazar-reseller-sync' ) );
		return $s;
	}

	public static function ensure_scheduled() {
		$interval = AZB_Settings::get( 'sync_interval' );
		$next     = wp_get_scheduled_event( self::HOOK );
		if ( $next && $next->schedule !== $interval ) {
			wp_clear_scheduled_hook( self::HOOK );
			$next = false;
		}
		if ( ! $next ) {
			wp_schedule_event( time() + 300, $interval, self::HOOK );
		}
		if ( ! wp_next_scheduled( self::ORDERS_HOOK ) ) {
			wp_schedule_event( time() + 600, 'azb_15min', self::ORDERS_HOOK );
		}
	}

	public static function activate() {
		add_filter( 'cron_schedules', array( __CLASS__, 'schedules' ) ); // phpcs:ignore WordPress.WP.CronInterval
		self::ensure_scheduled();
	}

	public static function deactivate() {
		wp_clear_scheduled_hook( self::HOOK );
		wp_clear_scheduled_hook( self::ORDERS_HOOK );
	}

	/** Full scheduled run. */
	public static function run() {
		if ( ! AZB_Settings::get( 'api_key' ) ) {
			return;
		}
		$links = AZB_Importer::linked();
		$stats = array( 'updated' => 0, 'unavailable' => 0, 'errors' => 0 );
		foreach ( array_chunk( array_keys( $links ), 100 ) as $chunk ) {
			$r = self::inventory_batch( $chunk, $links );
			foreach ( $stats as $k => $v ) {
				$stats[ $k ] += $r[ $k ];
			}
		}
		$c = self::content_updates();
		update_option( 'azb_last_sync', array( 'time' => time() ) + $stats + array( 'content' => $c ), false );
		AZB_Log::info( sprintf( 'Sync finished: %d products updated, %d no longer offered, %d content updates, %d errors.', $stats['updated'], $stats['unavailable'], $c, $stats['errors'] ) );
	}

	/**
	 * Update stock/prices for up to 100 linked products.
	 * @param string[]          $azb_ids
	 * @param array<string,int> $links
	 */
	public static function inventory_batch( array $azb_ids, array $links ) {
		$stats = array( 'updated' => 0, 'unavailable' => 0, 'errors' => 0 );
		$res   = AZB_API::get( '/inventory', array( 'ids' => implode( ',', $azb_ids ) ) );
		if ( is_wp_error( $res ) ) {
			AZB_Log::error( 'Stock sync failed: ' . AZB_API::message( $res ) );
			$stats['errors'] = count( $azb_ids );
			return $stats;
		}
		foreach ( (array) $res['data'] as $item ) {
			$wc_id = isset( $links[ $item['product_id'] ] ) ? $links[ $item['product_id'] ] : 0;
			$prod  = $wc_id ? wc_get_product( $wc_id ) : null;
			if ( ! $prod ) {
				continue;
			}
			if ( empty( $item['available'] ) ) {
				if ( 'draft' === AZB_Settings::get( 'unavailable' ) && 'draft' !== $prod->get_status() ) {
					$prod->set_status( 'draft' );
					AZB_Log::warning( sprintf( '"%s" is no longer offered by Aziz Bazar and was set to draft.', $prod->get_name() ) );
				}
				self::set_out_of_stock( $prod );
				$prod->save();
				++$stats['unavailable'];
				continue;
			}
			$prices = AZB_Settings::prices( $item );
			$update = 'yes' === AZB_Settings::get( 'update_prices' );
			if ( $prod->is_type( 'variable' ) ) {
				$stock = array();
				foreach ( $item['variants'] as $v ) {
					$stock[ $v['id'] ] = (int) $v['stock'];
				}
				foreach ( $prod->get_children() as $child_id ) {
					$var = wc_get_product( $child_id );
					$vid = $var ? $var->get_meta( '_azb_variant_id' ) : '';
					if ( ! $var || ! $vid ) {
						continue;
					}
					$var->set_manage_stock( true );
					$var->set_stock_quantity( isset( $stock[ $vid ] ) ? $stock[ $vid ] : 0 );
					if ( $update ) {
						AZB_Importer::apply_prices( $var, $prices );
					}
					$var->save();
				}
				WC_Product_Variable::sync( $prod->get_id() );
			} else {
				AZB_Importer::simple_stock( $prod, $item );
				if ( $update ) {
					AZB_Importer::apply_prices( $prod, $prices );
				}
			}
			$prod->update_meta_data( '_azb_your_cost', $item['your_cost'] );
			$prod->update_meta_data( '_azb_min_price', $item['min_selling_price'] );
			$prod->update_meta_data( '_azb_synced_at', time() );
			$prod->save();
			wc_delete_product_transients( $prod->get_id() );
			++$stats['updated'];
		}
		return $stats;
	}

	private static function set_out_of_stock( WC_Product $prod ) {
		if ( $prod->is_type( 'variable' ) ) {
			foreach ( $prod->get_children() as $child_id ) {
				$var = wc_get_product( $child_id );
				if ( $var ) {
					$var->set_manage_stock( true );
					$var->set_stock_quantity( 0 );
					$var->save();
				}
			}
			WC_Product_Variable::sync( $prod->get_id() );
		} elseif ( $prod->get_manage_stock() ) {
			$prod->set_stock_quantity( 0 );
		} else {
			$prod->set_stock_status( 'outofstock' );
		}
	}

	/** Products whose details changed upstream since the last run (title, photos, description only when enabled). */
	public static function content_updates() {
		$since = (int) get_option( 'azb_content_since', 0 );
		$now   = time();
		$links = AZB_Importer::linked();
		$count = 0;
		if ( $since && $links ) {
			$page = 1;
			do {
				$res = AZB_API::get( '/products', array( 'updated_since' => gmdate( 'Y-m-d\TH:i:s\Z', $since ), 'per_page' => 100, 'page' => $page ) );
				if ( is_wp_error( $res ) ) {
					AZB_Log::error( 'Content sync failed: ' . AZB_API::message( $res ) );
					return $count;
				}
				foreach ( (array) $res['data'] as $p ) {
					if ( isset( $links[ $p['id'] ] ) ) {
						$r = AZB_Importer::import( $p, true );
						if ( ! is_wp_error( $r ) ) {
							++$count;
						}
					}
				}
				++$page;
			} while ( ! empty( $res['meta']['has_more'] ) && $page < 50 );
		}
		update_option( 'azb_content_since', $now - 60, false );
		return $count;
	}
}
