<?php
/**
 * Plugin Name:       Aziz Bazar Reseller Sync
 * Plugin URI:        https://azizbazar.com/developers#wordpress
 * Description:       Import Aziz Bazar reseller products into WooCommerce in one click, keep stock, prices and new products in sync instantly, and send your orders to Aziz Bazar for delivery with one click from the orders list.
 * Version:           1.3.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Aziz Bazar
 * Author URI:        https://azizbazar.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       azizbazar-reseller-sync
 * WC requires at least: 7.0
 * WC tested up to:   9.5
 */

defined( 'ABSPATH' ) || exit;

define( 'AZB_VERSION', '1.3.0' );
define( 'AZB_FILE', __FILE__ );
define( 'AZB_DIR', plugin_dir_path( __FILE__ ) );
define( 'AZB_URL', plugin_dir_url( __FILE__ ) );
if ( ! defined( 'AZB_API_BASE' ) ) {
	// Can be overridden in wp-config.php for testing.
	define( 'AZB_API_BASE', 'https://azizbazar.com/api/reseller/v1' );
}

require_once AZB_DIR . 'includes/class-azb-log.php';
require_once AZB_DIR . 'includes/class-azb-api.php';
require_once AZB_DIR . 'includes/class-azb-settings.php';
require_once AZB_DIR . 'includes/class-azb-importer.php';
require_once AZB_DIR . 'includes/class-azb-sync.php';
require_once AZB_DIR . 'includes/class-azb-orders.php';
require_once AZB_DIR . 'includes/class-azb-checkout.php';
require_once AZB_DIR . 'includes/class-azb-admin.php';
require_once AZB_DIR . 'includes/class-azb-updater.php';

AZB_Updater::init(); // works even while WooCommerce is off, so a fix can always be installed

// WooCommerce High-Performance Order Storage compatibility.
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
		}
	}
);

add_action(
	'plugins_loaded',
	static function () {
		load_plugin_textdomain( 'azizbazar-reseller-sync', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' );
		if ( ! class_exists( 'WooCommerce' ) ) {
			add_action(
				'admin_notices',
				static function () {
					echo '<div class="notice notice-error"><p>' . esc_html__( 'Aziz Bazar Reseller Sync needs WooCommerce. Please install and activate WooCommerce.', 'azizbazar-reseller-sync' ) . '</p></div>';
				}
			);
			return;
		}
		AZB_Sync::init();
		AZB_Orders::init();
		AZB_Checkout::init();
		AZB_Admin::init();
	}
);

register_activation_hook( __FILE__, array( 'AZB_Sync', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'AZB_Sync', 'deactivate' ) );

add_filter(
	'plugin_action_links_' . plugin_basename( __FILE__ ),
	static function ( $links ) {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'admin.php?page=azizbazar' ) ) . '">' . esc_html__( 'Open', 'azizbazar-reseller-sync' ) . '</a>' );
		return $links;
	}
);
