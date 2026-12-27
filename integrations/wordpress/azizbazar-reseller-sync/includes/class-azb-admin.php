<?php
defined( 'ABSPATH' ) || exit;

/** Admin screen: WooCommerce → Aziz Bazar (Overview, Import, Settings, Log) and its AJAX actions. */
class AZB_Admin {

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 60 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_azb_save_settings', array( __CLASS__, 'save_settings' ) );
		foreach ( array( 'test', 'list', 'import', 'sync', 'clear_log' ) as $a ) {
			add_action( 'wp_ajax_azb_' . $a, array( __CLASS__, 'ajax_' . $a ) );
		}
		add_action( 'admin_notices', array( __CLASS__, 'notices' ) );
	}

	public static function menu() {
		add_submenu_page( 'woocommerce', __( 'Aziz Bazar', 'azizbazar-reseller-sync' ), __( 'Aziz Bazar', 'azizbazar-reseller-sync' ), 'manage_woocommerce', 'azizbazar', array( __CLASS__, 'page' ) );
	}

	public static function assets( $hook ) {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		$orders = $screen && ( in_array( $screen->id, array( 'shop_order', 'edit-shop_order' ), true ) || ( function_exists( 'wc_get_page_screen_id' ) && wc_get_page_screen_id( 'shop-order' ) === $screen->id ) );
		if ( false === strpos( (string) $hook, 'azizbazar' ) && ! $orders ) {
			return;
		}
		wp_enqueue_style( 'azb-admin', AZB_URL . 'assets/admin.css', array(), AZB_VERSION );
		wp_enqueue_script( 'azb-admin', AZB_URL . 'assets/admin.js', array( 'jquery' ), AZB_VERSION, true );
		wp_localize_script(
			'azb-admin',
			'AZB',
			array(
				'ajax'  => admin_url( 'admin-ajax.php' ),
				'topup' => 'https://azizbazar.com/reseller?section=wallet',
				'nonce' => wp_create_nonce( 'azb_admin' ),
				'i18n'  => array(
					'importing' => __( 'Importing %1$d of %2$d…', 'azizbazar-reseller-sync' ),
					'done'      => __( 'Done: %1$d imported, %2$d updated, %3$d failed.', 'azizbazar-reseller-sync' ),
					'syncing'   => __( 'Syncing %1$d of %2$d…', 'azizbazar-reseller-sync' ),
					'synced'    => __( 'Sync finished.', 'azizbazar-reseller-sync' ),
					'confirm'   => __( 'Send this order to Aziz Bazar? The delivery charge and packaging are reserved from your prepaid balance.', 'azizbazar-reseller-sync' ),
					'send'      => __( 'Send to Aziz Bazar', 'azizbazar-reseller-sync' ),
					'title'     => __( 'Send order #%1$d to Aziz Bazar', 'azizbazar-reseller-sync' ),
					'none'      => __( 'Select at least one product.', 'azizbazar-reseller-sync' ),
					'imported'  => __( 'Imported', 'azizbazar-reseller-sync' ),
				),
			)
		);
	}

	private static function guard() {
		check_ajax_referer( 'azb_admin', 'nonce' );
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_send_json_error( array( 'message' => __( 'Not allowed.', 'azizbazar-reseller-sync' ) ), 403 );
		}
	}

	public static function notices() {
		if ( ! current_user_can( 'manage_woocommerce' ) || AZB_Settings::get( 'api_key' ) ) {
			return;
		}
		$screen = get_current_screen();
		if ( $screen && in_array( $screen->id, array( 'plugins', 'dashboard' ), true ) ) {
			echo '<div class="notice notice-info"><p>' . wp_kses_post( sprintf( __( 'Aziz Bazar Reseller Sync is active. <a href="%s">Add your API key</a> to import products.', 'azizbazar-reseller-sync' ), esc_url( admin_url( 'admin.php?page=azizbazar&tab=settings' ) ) ) ) . '</p></div>';
		}
	}

	// ---------------------------------------------------------------- page

	public static function page() {
		$tab  = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : ( AZB_Settings::get( 'api_key' ) ? 'overview' : 'settings' ); // phpcs:ignore WordPress.Security.NonceVerification
		$tabs = array(
			'overview' => __( 'Overview', 'azizbazar-reseller-sync' ),
			'import'   => __( 'Import products', 'azizbazar-reseller-sync' ),
			'settings' => __( 'Settings', 'azizbazar-reseller-sync' ),
			'log'      => __( 'Log', 'azizbazar-reseller-sync' ),
		);
		echo '<div class="wrap azb-wrap"><h1>' . esc_html__( 'Aziz Bazar Reseller Sync', 'azizbazar-reseller-sync' ) . '</h1>';
		if ( isset( $_GET['azb_msg'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$ok = 'saved' === $_GET['azb_msg']; // phpcs:ignore WordPress.Security.NonceVerification
			$m  = get_transient( 'azb_notice' );
			echo '<div class="notice notice-' . ( $ok ? 'success' : 'error' ) . ' is-dismissible"><p>' . esc_html( $m ? $m : __( 'Settings saved.', 'azizbazar-reseller-sync' ) ) . '</p></div>';
			delete_transient( 'azb_notice' );
		}
		echo '<nav class="nav-tab-wrapper">';
		foreach ( $tabs as $k => $l ) {
			echo '<a class="nav-tab' . ( $tab === $k ? ' nav-tab-active' : '' ) . '" href="' . esc_url( admin_url( 'admin.php?page=azizbazar&tab=' . $k ) ) . '">' . esc_html( $l ) . '</a>';
		}
		echo '</nav><div class="azb-tab">';
		switch ( $tab ) {
			case 'import':
				self::tab_import();
				break;
			case 'settings':
				self::tab_settings();
				break;
			case 'log':
				self::tab_log();
				break;
			default:
				self::tab_overview();
		}
		echo '</div></div>';
	}

	private static function tab_overview() {
		$s     = AZB_Settings::all();
		$links = AZB_Importer::linked();
		$last  = get_option( 'azb_last_sync', array() );
		$hook  = (int) get_option( 'azb_last_webhook', 0 );
		echo '<div class="azb-cards">';
		echo '<div class="azb-card"><h2>' . esc_html__( 'Connection', 'azizbazar-reseller-sync' ) . '</h2>';
		if ( $s['api_key'] ) {
			echo '<p class="azb-ok">' . esc_html( sprintf( __( 'Connected as %s', 'azizbazar-reseller-sync' ), $s['account'] ? $s['account'] : __( 'your reseller account', 'azizbazar-reseller-sync' ) ) ) . '</p>';
		} else {
			echo '<p>' . wp_kses_post( sprintf( __( 'Not connected. <a href="%s">Add your API key</a>.', 'azizbazar-reseller-sync' ), esc_url( admin_url( 'admin.php?page=azizbazar&tab=settings' ) ) ) ) . '</p>';
		}
		echo '<p>' . esc_html__( 'Stock, price, new products and order updates:', 'azizbazar-reseller-sync' ) . ' ' . ( $s['webhook_secret'] ? esc_html__( 'instant (webhook)', 'azizbazar-reseller-sync' ) . ( $hook ? ' · ' . esc_html( sprintf( __( 'last %s ago', 'azizbazar-reseller-sync' ), human_time_diff( $hook ) ) ) : '' ) : esc_html__( 'checked on the sync schedule (webhooks need HTTPS)', 'azizbazar-reseller-sync' ) ) . '</p></div>';
		echo '<div class="azb-card"><h2>' . esc_html__( 'Products', 'azizbazar-reseller-sync' ) . '</h2><p class="azb-big">' . esc_html( number_format_i18n( count( $links ) ) ) . '</p><p>' . esc_html__( 'imported from Aziz Bazar', 'azizbazar-reseller-sync' ) . '</p>';
		echo '<p><a class="button button-primary" href="' . esc_url( admin_url( 'admin.php?page=azizbazar&tab=import' ) ) . '">' . esc_html__( 'Import products', 'azizbazar-reseller-sync' ) . '</a></p></div>';
		echo '<div class="azb-card"><h2>' . esc_html__( 'Stock & price sync', 'azizbazar-reseller-sync' ) . '</h2>';
		echo '<p>' . ( ! empty( $last['time'] ) ? esc_html( sprintf( __( 'Last sync %1$s ago: %2$d updated, %3$d no longer offered.', 'azizbazar-reseller-sync' ), human_time_diff( $last['time'] ), $last['updated'], $last['unavailable'] ) ) : esc_html__( 'Not synced yet.', 'azizbazar-reseller-sync' ) ) . '</p>';
		$next = wp_next_scheduled( AZB_Sync::HOOK );
		if ( $next ) {
			echo '<p class="description">' . esc_html( sprintf( __( 'Next automatic sync in %s.', 'azizbazar-reseller-sync' ), human_time_diff( $next ) ) ) . '</p>';
		}
		echo '<p><button type="button" class="button azb-sync-now"' . disabled( ! $s['api_key'] || ! $links, true, false ) . '>' . esc_html__( 'Sync now', 'azizbazar-reseller-sync' ) . '</button></p><p class="azb-progress" role="status"></p></div>';
		echo '</div>';
		echo '<div class="azb-card azb-help"><h2>' . esc_html__( 'How orders work', 'azizbazar-reseller-sync' ) . '</h2><ol>';
		echo '<li>' . esc_html__( 'A customer orders Aziz Bazar products on your shop.', 'azizbazar-reseller-sync' ) . '</li>';
		echo '<li>' . ( 'auto' === $s['order_mode'] ? esc_html( sprintf( __( 'When the order becomes "%s", it is sent to Aziz Bazar automatically.', 'azizbazar-reseller-sync' ), wc_get_order_status_name( $s['auto_status'] ) ) ) : esc_html__( 'Open the order and press "Send to Aziz Bazar" (or turn on automatic sending in Settings).', 'azizbazar-reseller-sync' ) ) . '</li>';
		echo '<li>' . esc_html__( 'Aziz Bazar confirms, packs and delivers. Status, courier and tracking code appear on the order; delivered orders become Completed.', 'azizbazar-reseller-sync' ) . '</li></ol>';
		echo '<p class="description">' . wp_kses_post( sprintf( __( 'Developer documentation: <a href="%s" target="_blank" rel="noopener">azizbazar.com/developers</a>', 'azizbazar-reseller-sync' ), 'https://azizbazar.com/developers' ) ) . '</p></div>';
	}

	private static function tab_import() {
		if ( ! AZB_Settings::get( 'api_key' ) ) {
			echo '<p>' . esc_html__( 'Add your API key in Settings first.', 'azizbazar-reseller-sync' ) . '</p>';
			return;
		}
		$cats = AZB_API::get( '/categories' );
		echo '<div class="azb-import"><div class="azb-toolbar">';
		echo '<input type="search" class="azb-search" placeholder="' . esc_attr__( 'Search products', 'azizbazar-reseller-sync' ) . '" aria-label="' . esc_attr__( 'Search products', 'azizbazar-reseller-sync' ) . '">';
		echo '<select class="azb-cat" aria-label="' . esc_attr__( 'Category', 'azizbazar-reseller-sync' ) . '"><option value="">' . esc_html__( 'All categories', 'azizbazar-reseller-sync' ) . '</option>';
		if ( ! is_wp_error( $cats ) ) {
			foreach ( (array) $cats['data'] as $c ) {
				echo '<option value="' . esc_attr( $c['id'] ) . '">' . esc_html( ( $c['parent_id'] ? '— ' : '' ) . $c['name'] . ' (' . $c['product_count'] . ')' ) . '</option>';
			}
		}
		echo '</select><label><input type="checkbox" class="azb-hide-imported"> ' . esc_html__( 'Hide already imported', 'azizbazar-reseller-sync' ) . '</label>';
		echo '<span class="azb-spacer"></span><button type="button" class="button azb-import-all">' . esc_html__( 'Import ALL products', 'azizbazar-reseller-sync' ) . '</button> ';
		echo '<button type="button" class="button button-primary azb-import-selected">' . esc_html__( 'Import selected', 'azizbazar-reseller-sync' ) . '</button></div>';
		echo '<p class="azb-progress" role="status"></p><div class="azb-bar" hidden><span></span></div>';
		echo '<table class="widefat striped azb-products"><thead><tr><td class="check-column"><input type="checkbox" class="azb-check-all" aria-label="' . esc_attr__( 'Select all on this page', 'azizbazar-reseller-sync' ) . '"></td><th>' . esc_html__( 'Product', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Your cost', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Your price', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Stock', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Status', 'azizbazar-reseller-sync' ) . '</th></tr></thead><tbody><tr><td colspan="6">' . esc_html__( 'Loading…', 'azizbazar-reseller-sync' ) . '</td></tr></tbody></table>';
		echo '<div class="azb-pager"><button type="button" class="button azb-prev">&larr;</button> <span class="azb-page"></span> <button type="button" class="button azb-next">&rarr;</button></div></div>';
	}

	private static function tab_settings() {
		$s = AZB_Settings::all();
		$f = static function ( $k, $v ) use ( $s ) {
			return selected( $s[ $k ], $v, false );
		};
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" class="azb-settings">';
		wp_nonce_field( 'azb_save_settings' );
		echo '<input type="hidden" name="action" value="azb_save_settings"><table class="form-table" role="presentation">';
		echo '<tr><th scope="row"><label for="azb-key">' . esc_html__( 'API key', 'azizbazar-reseller-sync' ) . '</label></th><td><input id="azb-key" name="api_key" type="password" class="regular-text code" autocomplete="off" placeholder="' . esc_attr( $s['api_key'] ? substr( $s['api_key'], 0, 12 ) . '••••••••' : 'rsk_…' ) . '"> <button type="button" class="button azb-test">' . esc_html__( 'Test connection', 'azizbazar-reseller-sync' ) . '</button><p class="azb-test-result" role="status"></p><p class="description">' . wp_kses_post( __( 'Create it in your Aziz Bazar reseller panel → <strong>API &amp; integrations</strong>. Leave empty to keep the current key.', 'azizbazar-reseller-sync' ) ) . '</p></td></tr>';
		echo '<tr><th scope="row">' . esc_html__( 'Your selling price', 'azizbazar-reseller-sync' ) . '</th><td><select name="pricing">';
		foreach ( array( 'suggested' => __( 'Aziz Bazar suggested price', 'azizbazar-reseller-sync' ), 'retail' => __( 'Aziz Bazar shop price', 'azizbazar-reseller-sync' ), 'markup_percent' => __( 'My cost + percent', 'azizbazar-reseller-sync' ), 'markup_fixed' => __( 'My cost + fixed amount', 'azizbazar-reseller-sync' ) ) as $k => $l ) {
			echo '<option value="' . esc_attr( $k ) . '"' . $f( 'pricing', $k ) . '>' . esc_html( $l ) . '</option>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</select> <label>' . esc_html__( 'Markup', 'azizbazar-reseller-sync' ) . ' <input name="markup" type="number" min="0" step="0.01" class="small-text" value="' . esc_attr( $s['markup'] ) . '"></label>';
		echo '<p><label>' . esc_html__( 'Rounding', 'azizbazar-reseller-sync' ) . ' <select name="rounding"><option value="none"' . $f( 'rounding', 'none' ) . '>' . esc_html__( 'Whole taka', 'azizbazar-reseller-sync' ) . '</option><option value="10"' . $f( 'rounding', '10' ) . '>' . esc_html__( 'Up to the next 10 (e.g. 750)', 'azizbazar-reseller-sync' ) . '</option><option value="9"' . $f( 'rounding', '9' ) . '>' . esc_html__( 'Ending in 9 (e.g. 749)', 'azizbazar-reseller-sync' ) . '</option></select></label></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<p><label><input type="checkbox" name="use_compare" value="1"' . checked( $s['use_compare'], 'yes', false ) . '> ' . esc_html__( 'Show the Aziz Bazar crossed-out price as the regular price', 'azizbazar-reseller-sync' ) . '</label></p>';
		echo '<p class="description">' . esc_html__( 'Prices are never set below your cost plus packaging (the minimum Aziz Bazar accepts).', 'azizbazar-reseller-sync' ) . '</p></td></tr>';
		echo '<tr><th scope="row">' . esc_html__( 'New products', 'azizbazar-reseller-sync' ) . '</th><td><select name="default_status"><option value="publish"' . $f( 'default_status', 'publish' ) . '>' . esc_html__( 'Publish immediately', 'azizbazar-reseller-sync' ) . '</option><option value="draft"' . $f( 'default_status', 'draft' ) . '>' . esc_html__( 'Save as draft (review first)', 'azizbazar-reseller-sync' ) . '</option></select></td></tr>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<tr><th scope="row">' . esc_html__( 'Products Aziz Bazar adds later', 'azizbazar-reseller-sync' ) . '</th><td><select name="auto_import"><option value="publish"' . $f( 'auto_import', 'publish' ) . '>' . esc_html__( 'Add to my shop and publish automatically', 'azizbazar-reseller-sync' ) . '</option><option value="draft"' . $f( 'auto_import', 'draft' ) . '>' . esc_html__( 'Add as draft so I can review', 'azizbazar-reseller-sync' ) . '</option><option value="off"' . $f( 'auto_import', 'off' ) . '>' . esc_html__( 'Do not add; I import them myself', 'azizbazar-reseller-sync' ) . '</option></select></td></tr>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<tr><th scope="row">' . esc_html__( 'Stock safety', 'azizbazar-reseller-sync' ) . '</th><td><label><input type="checkbox" name="checkout_check" value="1"' . checked( $s['checkout_check'], 'yes', false ) . '> ' . esc_html__( 'Check live Aziz Bazar stock in the cart and at checkout, so customers cannot order what is sold out', 'azizbazar-reseller-sync' ) . '</label></td></tr>';
		echo '<tr><th scope="row">' . esc_html__( 'Automatic sync', 'azizbazar-reseller-sync' ) . '</th><td><select name="sync_interval"><option value="azb_15min"' . $f( 'sync_interval', 'azb_15min' ) . '>' . esc_html__( 'Every 15 minutes', 'azizbazar-reseller-sync' ) . '</option><option value="hourly"' . $f( 'sync_interval', 'hourly' ) . '>' . esc_html__( 'Every hour', 'azizbazar-reseller-sync' ) . '</option><option value="twicedaily"' . $f( 'sync_interval', 'twicedaily' ) . '>' . esc_html__( 'Twice a day', 'azizbazar-reseller-sync' ) . '</option></select>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<p><label><input type="checkbox" name="update_prices" value="1"' . checked( $s['update_prices'], 'yes', false ) . '> ' . esc_html__( 'Keep prices updated from your price rule', 'azizbazar-reseller-sync' ) . '</label></p>';
		echo '<p><label><input type="checkbox" name="update_content" value="1"' . checked( $s['update_content'], 'yes', false ) . '> ' . esc_html__( 'Also update titles, descriptions and photos when Aziz Bazar changes them (overwrites your edits)', 'azizbazar-reseller-sync' ) . '</label></p>';
		echo '<p><label>' . esc_html__( 'When Aziz Bazar stops offering a product:', 'azizbazar-reseller-sync' ) . ' <select name="unavailable"><option value="draft"' . $f( 'unavailable', 'draft' ) . '>' . esc_html__( 'Set to draft', 'azizbazar-reseller-sync' ) . '</option><option value="outofstock"' . $f( 'unavailable', 'outofstock' ) . '>' . esc_html__( 'Keep visible, out of stock', 'azizbazar-reseller-sync' ) . '</option></select></label></p></td></tr>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<tr><th scope="row">' . esc_html__( 'Sending orders', 'azizbazar-reseller-sync' ) . '</th><td><select name="order_mode"><option value="manual"' . $f( 'order_mode', 'manual' ) . '>' . esc_html__( 'Manually, with the button on each order', 'azizbazar-reseller-sync' ) . '</option><option value="auto"' . $f( 'order_mode', 'auto' ) . '>' . esc_html__( 'Automatically when the order status becomes…', 'azizbazar-reseller-sync' ) . '</option></select> <select name="auto_status">'; // phpcs:ignore WordPress.Security.EscapeOutput
		foreach ( array( 'processing', 'on-hold', 'completed' ) as $st ) {
			echo '<option value="' . esc_attr( $st ) . '"' . $f( 'auto_status', $st ) . '>' . esc_html( wc_get_order_status_name( $st ) ) . '</option>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</select><p><label>' . esc_html__( 'Delivery area:', 'azizbazar-reseller-sync' ) . ' <select name="dhaka_rule"><option value="city"' . $f( 'dhaka_rule', 'city' ) . '>' . esc_html__( 'Inside Dhaka when the town / city contains "Dhaka"', 'azizbazar-reseller-sync' ) . '</option><option value="state"' . $f( 'dhaka_rule', 'state' ) . '>' . esc_html__( 'Inside Dhaka when the district is Dhaka', 'azizbazar-reseller-sync' ) . '</option><option value="always_outside"' . $f( 'dhaka_rule', 'always_outside' ) . '>' . esc_html__( 'Always outside Dhaka', 'azizbazar-reseller-sync' ) . '</option></select></label></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<p><label>' . esc_html__( 'The "Send" button in the orders list:', 'azizbazar-reseller-sync' ) . ' <select name="send_review"><option value="always"' . $f( 'send_review', 'always' ) . '>' . esc_html__( 'Always open the review window first', 'azizbazar-reseller-sync' ) . '</option><option value="problems_only"' . $f( 'send_review', 'problems_only' ) . '>' . esc_html__( 'Send at once when nothing needs a look (one click)', 'azizbazar-reseller-sync' ) . '</option></select></label></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<p><label><input type="checkbox" name="show_tracking" value="1"' . checked( $s['show_tracking'], 'yes', false ) . '> ' . esc_html__( 'Show the courier tracking number to my customer (order page and emails). The courier shows Aziz Bazar as the sender.', 'azizbazar-reseller-sync' ) . '</label></p>';
		echo '<p><label><input type="checkbox" name="complete_on_delivered" value="1"' . checked( $s['complete_on_delivered'], 'yes', false ) . '> ' . esc_html__( 'Mark the order Completed when Aziz Bazar delivers it', 'azizbazar-reseller-sync' ) . '</label></p>';
		echo '<p><label><input type="checkbox" name="cancel_on_cancelled" value="1"' . checked( $s['cancel_on_cancelled'], 'yes', false ) . '> ' . esc_html__( 'Mark the order Cancelled when Aziz Bazar cancels it or it is returned', 'azizbazar-reseller-sync' ) . '</label></p></td></tr>';
		echo '</table>';
		submit_button( __( 'Save settings', 'azizbazar-reseller-sync' ) );
		echo '</form>';
	}

	private static function tab_log() {
		$log = AZB_Log::all();
		echo '<p><button type="button" class="button azb-clear-log">' . esc_html__( 'Clear log', 'azizbazar-reseller-sync' ) . '</button></p>';
		if ( ! $log ) {
			echo '<p>' . esc_html__( 'Nothing logged yet.', 'azizbazar-reseller-sync' ) . '</p>';
			return;
		}
		echo '<table class="widefat striped"><thead><tr><th>' . esc_html__( 'Time', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Level', 'azizbazar-reseller-sync' ) . '</th><th>' . esc_html__( 'Message', 'azizbazar-reseller-sync' ) . '</th></tr></thead><tbody>';
		foreach ( $log as $row ) {
			echo '<tr><td>' . esc_html( wp_date( 'Y-m-d H:i:s', $row['t'] ) ) . '</td><td><span class="azb-lvl azb-lvl-' . esc_attr( $row['lvl'] ) . '">' . esc_html( $row['lvl'] ) . '</span></td><td>' . esc_html( $row['msg'] ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	// ---------------------------------------------------------------- actions

	public static function save_settings() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'Not allowed.', 'azizbazar-reseller-sync' ) );
		}
		check_admin_referer( 'azb_save_settings' );
		$in      = wp_unslash( $_POST );
		$changes = AZB_Settings::sanitize( is_array( $in ) ? $in : array() );
		$key     = isset( $in['api_key'] ) ? trim( sanitize_text_field( $in['api_key'] ) ) : '';
		$msg     = 'saved';
		if ( '' !== $key ) {
			$me = AZB_API::request( 'GET', '/me', array(), null, array(), $key );
			if ( is_wp_error( $me ) ) {
				set_transient( 'azb_notice', sprintf( __( 'The API key was not saved: %s', 'azizbazar-reseller-sync' ), AZB_API::message( $me ) ), 60 );
				$msg = 'error';
			} else {
				$changes['api_key'] = $key;
				$changes['account'] = $me['data']['business_name'];
			}
		}
		AZB_Settings::update( $changes );
		AZB_Sync::ensure_scheduled();
		if ( 'saved' === $msg && '' !== $key ) {
			$w = AZB_Orders::register_webhook();
			set_transient( 'azb_notice', __( 'Connected and saved.', 'azizbazar-reseller-sync' ) . ( is_wp_error( $w ) ? ' ' . $w->get_error_message() : ' ' . __( 'Order updates will arrive instantly.', 'azizbazar-reseller-sync' ) ), 60 );
			update_option( 'azb_content_since', time(), false );
			AZB_Sync::remember_catalogue();
		}
		wp_safe_redirect( admin_url( 'admin.php?page=azizbazar&tab=settings&azb_msg=' . $msg ) );
		exit;
	}

	public static function ajax_test() {
		self::guard();
		$key = isset( $_POST['key'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['key'] ) ) ) : '';
		$res = AZB_API::request( 'GET', '/me', array(), null, array(), $key ? $key : null );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		$d = $res['data'];
		wp_send_json_success( array( 'message' => sprintf( __( 'Connected as %1$s · Prepaid balance ৳%2$s', 'azizbazar-reseller-sync' ), $d['business_name'], number_format_i18n( $d['balances']['prepaid'], 2 ) ) ) );
	}

	public static function ajax_list() {
		self::guard();
		$args = array(
			'page'     => max( 1, absint( $_POST['page'] ?? 1 ) ),
			'per_page' => 25,
		);
		if ( ! empty( $_POST['search'] ) ) {
			$args['search'] = sanitize_text_field( wp_unslash( $_POST['search'] ) );
		}
		if ( ! empty( $_POST['category'] ) ) {
			$args['category'] = sanitize_text_field( wp_unslash( $_POST['category'] ) );
		}
		$res = AZB_API::get( '/products', $args );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		$links = AZB_Importer::linked();
		$rows  = array();
		foreach ( (array) $res['data'] as $p ) {
			$prices = AZB_Settings::prices( $p );
			$rows[] = array(
				'id'       => $p['id'],
				'name'     => $p['name'],
				'image'    => isset( $p['images'][0]['url'] ) && 0 !== strpos( $p['images'][0]['url'], 'data:' ) ? $p['images'][0]['url'] : '',
				'cost'     => $p['your_cost'],
				'price'    => $prices['price'],
				'stock'    => null === $p['total_stock'] ? ( $p['in_stock'] ? '✓' : '0' ) : (string) $p['total_stock'],
				'variants' => empty( $p['has_variants'] ) ? 0 : count( $p['variants'] ),
				'imported' => isset( $links[ $p['id'] ] ),
				'edit'     => isset( $links[ $p['id'] ] ) ? get_edit_post_link( $links[ $p['id'] ], 'raw' ) : '',
			);
		}
		wp_send_json_success( array( 'rows' => $rows, 'meta' => $res['meta'] ) );
	}

	/** Import a small batch (photos take time): ids[] or page=N for "import all". */
	public static function ajax_import() {
		self::guard();
		wc_set_time_limit( 300 );
		if ( isset( $_POST['all_page'] ) ) {
			$res = AZB_API::get( '/products', array( 'page' => max( 1, absint( $_POST['all_page'] ) ), 'per_page' => 5 ) );
		} else {
			$ids = array_slice( array_map( 'sanitize_text_field', (array) wp_unslash( $_POST['ids'] ?? array() ) ), 0, 5 );
			if ( ! $ids ) {
				wp_send_json_error( array( 'message' => __( 'Nothing to import.', 'azizbazar-reseller-sync' ) ) );
			}
			$res = AZB_API::get( '/products', array( 'ids' => implode( ',', $ids ), 'per_page' => 100 ) );
		}
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => AZB_API::message( $res ) ) );
		}
		$out = array( 'created' => 0, 'updated' => 0, 'failed' => 0, 'errors' => array(), 'meta' => $res['meta'] );
		foreach ( (array) $res['data'] as $p ) {
			$r = AZB_Importer::import( $p );
			if ( is_wp_error( $r ) ) {
				++$out['failed'];
				$out['errors'][] = $p['name'] . ': ' . $r->get_error_message();
				AZB_Log::error( sprintf( 'Import of "%s" failed: %s', $p['name'], $r->get_error_message() ) );
			} else {
				++$out[ $r['created'] ? 'created' : 'updated' ];
			}
		}
		if ( $out['created'] || $out['updated'] ) {
			AZB_Log::info( sprintf( 'Imported %d new and updated %d products.', $out['created'], $out['updated'] ) );
		}
		wp_send_json_success( $out );
	}

	/** "Sync now", in steps of 100 linked products. */
	public static function ajax_sync() {
		self::guard();
		wc_set_time_limit( 300 );
		$links  = AZB_Importer::linked();
		$offset = absint( $_POST['offset'] ?? 0 );
		$chunk  = array_slice( array_keys( $links ), $offset, 100 );
		$stats  = $chunk ? AZB_Sync::inventory_batch( $chunk, $links ) : array( 'updated' => 0, 'unavailable' => 0, 'errors' => 0 );
		$acc    = 0 === $offset ? array( 'updated' => 0, 'unavailable' => 0, 'errors' => 0 ) : (array) get_transient( 'azb_sync_acc' );
		foreach ( $stats as $k => $v ) {
			$acc[ $k ] = ( isset( $acc[ $k ] ) ? (int) $acc[ $k ] : 0 ) + $v;
		}
		set_transient( 'azb_sync_acc', $acc, HOUR_IN_SECONDS );
		$next = $offset + count( $chunk );
		if ( $next >= count( $links ) ) {
			update_option( 'azb_last_sync', array( 'time' => time() ) + $acc + array( 'content' => 0 ), false );
			AZB_Log::info( sprintf( 'Manual sync finished: %d products updated, %d no longer offered, %d errors.', $acc['updated'], $acc['unavailable'], $acc['errors'] ) );
			$stats = $acc;
		}
		wp_send_json_success( array( 'next' => $next, 'total' => count( $links ), 'stats' => $stats ) );
	}

	public static function ajax_clear_log() {
		self::guard();
		AZB_Log::clear();
		wp_send_json_success();
	}
}
