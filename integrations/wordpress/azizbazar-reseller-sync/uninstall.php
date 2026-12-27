<?php
/** Removes the plugin's settings and schedules. Products, photos and orders stay in your shop. */
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;
foreach ( array( 'azb_settings', 'azb_log', 'azb_last_sync', 'azb_last_webhook', 'azb_content_since', 'azb_orders_since', 'azb_queue', 'azb_inv_queue', 'azb_known_ids' ) as $o ) {
	delete_option( $o );
}
delete_transient( 'azb_sync_acc' );
wp_clear_scheduled_hook( 'azb_sync_inventory' );
wp_clear_scheduled_hook( 'azb_poll_orders' );
wp_clear_scheduled_hook( 'azb_process_queue' );
