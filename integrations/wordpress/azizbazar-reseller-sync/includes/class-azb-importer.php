<?php
defined( 'ABSPATH' ) || exit;

/**
 * Creates / updates WooCommerce products from Aziz Bazar API products.
 * Links are kept in meta: _azb_product_id on products, _azb_variant_id on variations, _azb_category_id on terms,
 * _azb_src on attachments (so the same photo is never downloaded twice).
 */
class AZB_Importer {

	/** @return int|null WooCommerce product id linked to an Aziz Bazar product */
	public static function find_product( $azb_id ) {
		$ids = get_posts(
			array(
				'post_type'        => 'product',
				'post_status'      => array( 'publish', 'draft', 'pending', 'private' ),
				'meta_key'         => '_azb_product_id', // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value'       => $azb_id, // phpcs:ignore WordPress.DB.SlowDBQuery
				'fields'           => 'ids',
				'posts_per_page'   => 1,
				'suppress_filters' => true,
			)
		);
		return $ids ? (int) $ids[0] : null;
	}

	/** @return array<string,int> Aziz Bazar product id => WooCommerce product id, for every linked product */
	public static function linked() {
		global $wpdb;
		$rows = $wpdb->get_results( "SELECT pm.post_id, pm.meta_value FROM {$wpdb->postmeta} pm JOIN {$wpdb->posts} p ON p.ID = pm.post_id WHERE pm.meta_key = '_azb_product_id' AND p.post_type = 'product' AND p.post_status <> 'trash'" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$out  = array();
		foreach ( $rows as $r ) {
			$out[ $r->meta_value ] = (int) $r->post_id;
		}
		return $out;
	}

	/**
	 * Import or update one product.
	 * @param array $p API product object
	 * @return array{id:int, created:bool}|WP_Error
	 */
	public static function import( array $p, $is_sync = false, $auto_new = false ) {
		try {
			$existing = self::find_product( $p['id'] );
			$variable = ! empty( $p['has_variants'] );
			if ( $existing ) {
				$product = wc_get_product( $existing );
				if ( $product && $variable !== $product->is_type( 'variable' ) ) {
					// Variants were added/removed upstream: rebuild as the right type, keep the same post.
					$classname = $variable ? 'WC_Product_Variable' : 'WC_Product_Simple';
					$product   = new $classname( $existing );
				}
			}
			$created = empty( $product );
			if ( $created ) {
				$product = $variable ? new WC_Product_Variable() : new WC_Product_Simple();
				$product->set_status( $auto_new && 'draft' === AZB_Settings::get( 'auto_import' ) ? 'draft' : AZB_Settings::get( 'default_status' ) );
			}

			if ( $created || ! $is_sync || 'yes' === AZB_Settings::get( 'update_content' ) ) {
				$product->set_name( $p['name'] );
				$product->set_description( wp_kses_post( (string) $p['description_html'] ) );
				$product->set_short_description( wp_kses_post( self::short_description( $p ) ) );
				$product->set_category_ids( self::category_ids( $p['categories'] ) );
				$images = self::image_ids( $p['images'], $p['name'] );
				if ( $images ) {
					$product->set_image_id( array_shift( $images ) );
					$product->set_gallery_image_ids( $images );
				}
			}
			if ( $created ) {
				self::safe_sku( $product, $p['sku'] );
			}
			$product->update_meta_data( '_azb_product_id', $p['id'] );
			$product->update_meta_data( '_azb_your_cost', $p['your_cost'] );
			$product->update_meta_data( '_azb_min_price', $p['min_selling_price'] );
			$product->update_meta_data( '_azb_synced_at', time() );

			$prices = AZB_Settings::prices( $p );
			if ( $variable ) {
				$product->set_attributes( self::attributes( $p['variants'] ) );
				$product->set_manage_stock( false );
				$id = $product->save();
				self::sync_variations( $product, $p['variants'], $prices, $created || ! $is_sync || 'yes' === AZB_Settings::get( 'update_prices' ) );
				WC_Product_Variable::sync( $id );
			} else {
				if ( $created || 'yes' === AZB_Settings::get( 'update_prices' ) || ! $is_sync ) {
					self::apply_prices( $product, $prices );
				}
				self::simple_stock( $product, $p );
				$id = $product->save();
			}
			wc_delete_product_transients( $id );
			return array( 'id' => (int) $id, 'created' => $created );
		} catch ( Exception $e ) {
			return new WP_Error( 'import_failed', $e->getMessage() );
		}
	}

	/** Simple product: stock tracked when Aziz Bazar tracks it (one stock record), otherwise just in/out of stock. */
	public static function simple_stock( WC_Product $product, array $p ) {
		if ( isset( $p['total_stock'] ) && null !== $p['total_stock'] ) {
			$product->set_manage_stock( true );
			$product->set_stock_quantity( (int) $p['total_stock'] );
			$product->set_backorders( 'no' );
		} else {
			$product->set_manage_stock( false );
			$product->set_stock_status( empty( $p['in_stock'] ) ? 'outofstock' : 'instock' );
		}
	}

	private static function short_description( array $p ) {
		$html = $p['short_description'] ? '<p>' . esc_html( $p['short_description'] ) . '</p>' : '';
		if ( ! empty( $p['highlights'] ) ) {
			$html .= '<ul>';
			foreach ( $p['highlights'] as $h ) {
				$html .= '<li>' . esc_html( $h ) . '</li>';
			}
			$html .= '</ul>';
		}
		return $html;
	}

	private static function safe_sku( WC_Product $product, $sku ) {
		if ( ! $sku ) {
			return;
		}
		try {
			if ( ! wc_get_product_id_by_sku( $sku ) ) {
				$product->set_sku( $sku );
			}
		} catch ( WC_Data_Exception $e ) {
			// Duplicate or invalid SKU in this shop: leave it empty rather than failing the import.
			unset( $e );
		}
	}

	public static function apply_prices( WC_Product $product, array $prices ) {
		$product->set_regular_price( (string) $prices['regular'] );
		$product->set_sale_price( '' === $prices['sale'] ? '' : (string) $prices['sale'] );
	}

	/** @return WC_Product_Attribute[] */
	private static function attributes( array $variants ) {
		$sizes  = array_values( array_unique( array_filter( array_column( $variants, 'size' ) ) ) );
		$colors = array_values( array_unique( array_filter( array_column( $variants, 'color' ) ) ) );
		$attrs  = array();
		$pos    = 0;
		foreach ( array( 'Size' => $sizes, 'Color' => $colors ) as $name => $options ) {
			if ( ! $options ) {
				continue;
			}
			$a = new WC_Product_Attribute();
			$a->set_id( 0 );
			$a->set_name( $name );
			$a->set_options( $options );
			$a->set_position( $pos++ );
			$a->set_visible( true );
			$a->set_variation( true );
			$attrs[] = $a;
		}
		return $attrs;
	}

	private static function sync_variations( WC_Product_Variable $product, array $variants, array $prices, $set_prices ) {
		$existing = array();
		foreach ( $product->get_children() as $child_id ) {
			$vid = get_post_meta( $child_id, '_azb_variant_id', true );
			if ( $vid ) {
				$existing[ $vid ] = $child_id;
			}
		}
		$has_size  = (bool) array_filter( array_column( $variants, 'size' ) );
		$has_color = (bool) array_filter( array_column( $variants, 'color' ) );
		$seen      = array();
		foreach ( $variants as $v ) {
			$seen[ $v['id'] ] = true;
			$var              = isset( $existing[ $v['id'] ] ) ? wc_get_product( $existing[ $v['id'] ] ) : null;
			$new              = ! $var;
			if ( $new ) {
				$var = new WC_Product_Variation();
				$var->set_parent_id( $product->get_id() );
			}
			$attrs = array();
			if ( $has_size ) {
				$attrs['size'] = (string) $v['size'];
			}
			if ( $has_color ) {
				$attrs['color'] = (string) $v['color'];
			}
			$var->set_attributes( $attrs );
			if ( $new ) {
				self::safe_sku( $var, $v['sku'] );
				if ( ! empty( $v['image'] ) ) {
					$img = self::image_ids( array( array( 'url' => $v['image'], 'alt' => $product->get_name() ) ), $product->get_name() );
					if ( $img ) {
						$var->set_image_id( $img[0] );
					}
				}
			}
			if ( $new || $set_prices ) {
				self::apply_prices( $var, $prices );
			}
			$var->set_manage_stock( true );
			$var->set_stock_quantity( (int) $v['stock'] );
			$var->set_backorders( 'no' );
			$var->set_status( 'publish' );
			$var->update_meta_data( '_azb_variant_id', $v['id'] );
			$var->save();
		}
		foreach ( $existing as $vid => $child_id ) {
			if ( empty( $seen[ $vid ] ) ) {
				wp_delete_post( $child_id, true ); // size/colour no longer offered
			}
		}
	}

	/** Find or create WooCommerce categories for the API categories. */
	private static function category_ids( array $cats ) {
		$ids = array();
		foreach ( $cats as $c ) {
			$term_id = self::term_for( $c );
			if ( $term_id ) {
				$ids[] = $term_id;
			}
		}
		return $ids;
	}

	private static function term_for( array $c ) {
		$found = get_terms(
			array(
				'taxonomy'   => 'product_cat',
				'hide_empty' => false,
				'meta_key'   => '_azb_category_id', // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => $c['id'], // phpcs:ignore WordPress.DB.SlowDBQuery
				'fields'     => 'ids',
				'number'     => 1,
			)
		);
		if ( ! is_wp_error( $found ) && $found ) {
			return (int) $found[0];
		}
		$parent = 0;
		if ( ! empty( $c['parent_id'] ) ) {
			$cats = self::all_categories();
			if ( isset( $cats[ $c['parent_id'] ] ) ) {
				$parent = (int) self::term_for( $cats[ $c['parent_id'] ] );
			}
		}
		$existing = term_exists( $c['name'], 'product_cat', $parent );
		$term_id  = $existing ? (int) $existing['term_id'] : 0;
		if ( ! $term_id ) {
			$res = wp_insert_term( $c['name'], 'product_cat', array( 'parent' => $parent, 'slug' => sanitize_title( $c['slug'] ? $c['slug'] : $c['name'] ) ) );
			if ( is_wp_error( $res ) ) {
				$res = wp_insert_term( $c['name'], 'product_cat', array( 'parent' => $parent ) );
			}
			if ( is_wp_error( $res ) ) {
				return 0;
			}
			$term_id = (int) $res['term_id'];
		}
		update_term_meta( $term_id, '_azb_category_id', $c['id'] );
		return $term_id;
	}

	private static function all_categories() {
		static $cache = null;
		if ( null === $cache ) {
			$cache = array();
			$res   = AZB_API::get( '/categories' );
			if ( ! is_wp_error( $res ) ) {
				foreach ( (array) $res['data'] as $c ) {
					$cache[ $c['id'] ] = $c;
				}
			}
		}
		return $cache;
	}

	/** Download photos into the Media Library (once per source URL). @return int[] */
	private static function image_ids( array $images, $title ) {
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		$ids = array();
		foreach ( array_slice( $images, 0, 10 ) as $img ) {
			$url = isset( $img['url'] ) ? (string) $img['url'] : '';
			if ( ! $url || 0 === strpos( $url, 'data:' ) ) {
				continue;
			}
			$found = get_posts(
				array(
					'post_type'      => 'attachment',
					'post_status'    => 'inherit',
					'meta_key'       => '_azb_src', // phpcs:ignore WordPress.DB.SlowDBQuery
					'meta_value'     => $url, // phpcs:ignore WordPress.DB.SlowDBQuery
					'fields'         => 'ids',
					'posts_per_page' => 1,
				)
			);
			if ( $found ) {
				$ids[] = (int) $found[0];
				continue;
			}
			$tmp = download_url( $url, 60 );
			if ( is_wp_error( $tmp ) ) {
				AZB_Log::warning( sprintf( 'Photo could not be downloaded (%s): %s', $url, $tmp->get_error_message() ) );
				continue;
			}
			$name = sanitize_file_name( wp_basename( (string) wp_parse_url( $url, PHP_URL_PATH ) ) );
			if ( ! preg_match( '/\.(jpe?g|png|gif|webp|avif)$/i', $name ) ) {
				$name .= '.jpg';
			}
			$id = media_handle_sideload( array( 'name' => $name, 'tmp_name' => $tmp ), 0, $title );
			if ( is_wp_error( $id ) ) {
				wp_delete_file( $tmp );
				AZB_Log::warning( sprintf( 'Photo could not be saved (%s): %s', $url, $id->get_error_message() ) );
				continue;
			}
			update_post_meta( $id, '_azb_src', $url );
			update_post_meta( $id, '_wp_attachment_image_alt', sanitize_text_field( isset( $img['alt'] ) ? $img['alt'] : $title ) );
			$ids[] = (int) $id;
		}
		return $ids;
	}
}
