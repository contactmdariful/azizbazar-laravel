<?php
defined( 'ABSPATH' ) || exit;

/**
 * Scheduled sync: stock + prices for every linked product (via /inventory, 100 ids per call), unpublishing
 * products Aziz Bazar no longer offers; content changes via /products?updated_since; order status polling.
 */
class AZB_Sync {
	const HOOK        = 'azb_sync_inventory';
	const ORDERS_HOOK = 'azb_poll_orders';

	const QUEUE_HOOK = 'azb_process_queue';

	public static function init() {
		add_filter( 'cron_schedules', array( __CLASS__, 'schedules' ) ); // phpcs:ignore WordPress.WP.CronInterval
		add_action( self::HOOK, array( __CLASS__, 'run' ) );
		add_action( self::QUEUE_HOOK, array( __CLASS__, 'process_queue' ) );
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

	/**
	 * Products to (re)import in the background — webhooks must answer within seconds, photos take longer.
	 * @param string $azb_id
	 * @param bool   $is_new  imported because it is new (auto import)
	 */
	public static function enqueue( $azb_id, $is_new ) {
		$q            = get_option( 'azb_queue', array() );
		$q            = is_array( $q ) ? $q : array();
		$q[ $azb_id ] = ! empty( $q[ $azb_id ] ) || $is_new;
		update_option( 'azb_queue', $q, false );
		if ( ! wp_next_scheduled( self::QUEUE_HOOK ) ) {
			wp_schedule_single_event( time(), self::QUEUE_HOOK );
		}
		if ( function_exists( 'spawn_cron' ) ) {
			spawn_cron();
		}
	}

	public static function process_queue() {
		$inv = get_option( 'azb_inv_queue', array() );
		if ( is_array( $inv ) && $inv ) {
			update_option( 'azb_inv_queue', array(), false );
			self::apply_items( array_values( $inv ), AZB_Importer::linked() );
		}
		$q = get_option( 'azb_queue', array() );
		if ( ! is_array( $q ) || ! $q ) {
			return;
		}
		$batch = array_slice( $q, 0, 10, true );
		update_option( 'azb_queue', array_diff_key( $q, $batch ), false );
		$res = AZB_API::get( '/products', array( 'ids' => implode( ',', array_keys( $batch ) ), 'per_page' => 100 ) );
		if ( is_wp_error( $res ) ) {
			AZB_Log::error( 'Background import failed: ' . AZB_API::message( $res ) );
			update_option( 'azb_queue', array_merge( $batch, (array) get_option( 'azb_queue', array() ) ), false );
			wp_schedule_single_event( time() + 300, self::QUEUE_HOOK );
			return;
		}
		foreach ( (array) $res['data'] as $p ) {
			$is_new = ! empty( $batch[ $p['id'] ] ) && ! AZB_Importer::find_product( $p['id'] );
			$r      = AZB_Importer::import( $p, true, $is_new );
			if ( is_wp_error( $r ) ) {
				AZB_Log::error( sprintf( 'Import of "%s" failed: %s', $p['name'], $r->get_error_message() ) );
			} elseif ( $is_new ) {
				AZB_Log::info( sprintf( 'New Aziz Bazar product "%s" was added to your shop.', $p['name'] ) );
			}
		}
		if ( get_option( 'azb_queue', array() ) ) {
			wp_schedule_single_event( time() + 5, self::QUEUE_HOOK );
		}
	}

	/** Webhook items: small sets are applied at once, big ones in the background (the webhook must answer fast). */
	public static function receive_items( array $items ) {
		if ( count( $items ) <= 40 ) {
			self::apply_items( $items, AZB_Importer::linked() );
			return;
		}
		$q = get_option( 'azb_inv_queue', array() );
		$q = is_array( $q ) ? $q : array();
		foreach ( $items as $it ) {
			if ( ! empty( $it['product_id'] ) ) {
				$q[ $it['product_id'] ] = $it; // newest state wins
			}
		}
		update_option( 'azb_inv_queue', $q, false );
		if ( ! wp_next_scheduled( self::QUEUE_HOOK ) ) {
			wp_schedule_single_event( time(), self::QUEUE_HOOK );
		}
		if ( function_exists( 'spawn_cron' ) ) {
			spawn_cron();
		}
	}

	/** Products that existed when the shop connected (or were already seen) — only newer ones are auto-imported. */
	public static function is_known( $azb_id ) {
		$k = get_option( 'azb_known_ids', array() );
		return is_array( $k ) && isset( $k[ $azb_id ] );
	}

	public static function remember( array $ids ) {
		$k = get_option( 'azb_known_ids', array() );
		$k = is_array( $k ) ? $k : array();
		foreach ( $ids as $id ) {
			$k[ $id ] = 1;
		}
		update_option( 'azb_known_ids', $k, false );
	}

	/** Record the whole current catalogue as known (called when the API key is saved). */
	public static function remember_catalogue() {
		$page = 1;
		do {
			$res = AZB_API::get( '/products', array( 'per_page' => 100, 'page' => $page ) );
			if ( is_wp_error( $res ) ) {
				return;
			}
			self::remember( array_column( (array) $res['data'], 'id' ) );
			++$page;
		} while ( ! empty( $res['meta']['has_more'] ) && $page < 200 );
	}

	public static function deactivate() {
		if ( class_exists( 'AZB_Orders' ) ) {
			AZB_Orders::unregister_webhook();
		}
		wp_clear_scheduled_hook( self::QUEUE_HOOK );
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
		return self::apply_items( (array) $res['data'], $links );
	}

	/**
	 * Apply stock/price items (from /inventory or an inventory.updated webhook) to linked products.
	 * @param array             $items
	 * @param array<string,int> $links
	 */
	public static function apply_items( array $items, array $links ) {
		$stats = array( 'updated' => 0, 'unavailable' => 0, 'errors' => 0 );
		foreach ( $items as $item ) {
			$wc_id = isset( $links[ $item['product_id'] ] ) ? $links[ $item['product_id'] ] : 0;
			$prod  = $wc_id ? wc_get_product( $wc_id ) : null;
			if ( ! $prod ) {
				continue;
			}
			if ( empty( $item['available'] ) ) {
				if ( 'draft' === AZB_Settings::get( 'unavailable' ) && 'draft' !== $prod->get_status() ) {
					$prod->set_status( 'draft' );
					$prod->update_meta_data( '_azb_auto_drafted', 1 );
					AZB_Log::warning( sprintf( '"%s" is no longer offered by Aziz Bazar and was set to draft.', $prod->get_name() ) );
				}
				self::set_out_of_stock( $prod );
				$prod->save();
				++$stats['unavailable'];
				continue;
			}
			if ( $prod->get_meta( '_azb_auto_drafted' ) ) {
				// We hid it because Aziz Bazar stopped offering it; it is offered again.
				$prod->set_status( 'publish' );
				$prod->delete_meta_data( '_azb_auto_drafted' );
				AZB_Log::info( sprintf( '"%s" is offered again and was published.', $prod->get_name() ) );
			}
			$prices = AZB_Settings::prices( $item );
			$update = 'yes' === AZB_Settings::get( 'update_prices' );
			$min    = (float) $item['min_selling_price'];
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
					if ( $update || (float) $var->get_price() < $min ) {
						AZB_Importer::apply_prices( $var, $prices ); // never leave a price Aziz Bazar would refuse
					}
					$var->save();
				}
				WC_Product_Variable::sync( $prod->get_id() );
			} else {
				AZB_Importer::simple_stock( $prod, $item );
				if ( $update || (float) $prod->get_price() < $min ) {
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
		if ( $since ) {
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
					} elseif ( 'off' !== AZB_Settings::get( 'auto_import' ) && ! self::is_known( $p['id'] ) ) {
						// A product Aziz Bazar added after you connected (sites without webhooks find them here).
						self::remember( array( $p['id'] ) );
						$r = AZB_Importer::import( $p, true, true );
						if ( ! is_wp_error( $r ) ) {
							++$count;
							AZB_Log::info( sprintf( 'New Aziz Bazar product "%s" was added to your shop.', $p['name'] ) );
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
