<?php
defined( 'ABSPATH' ) || exit;

/**
 * Updates from Aziz Bazar: WordPress shows "Update available" for this plugin (Dashboard → Updates and the
 * Plugins screen) as soon as Aziz Bazar publishes a new version, and installs it with the normal Update button.
 * Reads https://azizbazar.com/downloads/azizbazar-reseller-sync.json (cached 6 hours).
 */
class AZB_Updater {
	const SLUG = 'azizbazar-reseller-sync';

	public static function init() {
		add_filter( 'pre_set_site_transient_update_plugins', array( __CLASS__, 'check' ) );
		add_filter( 'plugins_api', array( __CLASS__, 'info' ), 20, 3 );
		add_action( 'upgrader_process_complete', array( __CLASS__, 'clear' ), 10, 0 );
	}

	/** Where the manifest lives: the same server as the API. */
	public static function manifest_url() {
		$u = wp_parse_url( AZB_API_BASE );
		$o = ( isset( $u['scheme'] ) ? $u['scheme'] : 'https' ) . '://' . ( isset( $u['host'] ) ? $u['host'] : 'azizbazar.com' ) . ( isset( $u['port'] ) ? ':' . $u['port'] : '' );
		return apply_filters( 'azb_update_manifest', $o . '/downloads/' . self::SLUG . '.json' );
	}

	/** @return array|null latest version info */
	public static function latest( $force = false ) {
		$m = $force ? false : get_transient( 'azb_update_manifest' );
		if ( is_array( $m ) ) {
			return $m;
		}
		$res = wp_remote_get( self::manifest_url(), array( 'timeout' => 10, 'redirection' => 0 ) );
		if ( is_wp_error( $res ) || 200 !== (int) wp_remote_retrieve_response_code( $res ) ) {
			set_transient( 'azb_update_manifest', array(), HOUR_IN_SECONDS );
			return null;
		}
		$m = json_decode( wp_remote_retrieve_body( $res ), true );
		$origin = preg_replace( '#^(https?://[^/]+).*$#', '$1', self::manifest_url() );
		// Only accept a download from the same server as the manifest.
		if ( ! is_array( $m ) || empty( $m['version'] ) || empty( $m['download_url'] ) || 0 !== strpos( $m['download_url'], $origin . '/' ) ) {
			set_transient( 'azb_update_manifest', array(), HOUR_IN_SECONDS );
			return null;
		}
		set_transient( 'azb_update_manifest', $m, 6 * HOUR_IN_SECONDS );
		return $m;
	}

	public static function check( $transient ) {
		if ( ! is_object( $transient ) ) {
			return $transient;
		}
		$m = self::latest();
		if ( ! $m ) {
			return $transient;
		}
		$file = plugin_basename( AZB_FILE );
		$item = (object) array(
			'id'           => $file,
			'slug'         => self::SLUG,
			'plugin'       => $file,
			'new_version'  => $m['version'],
			'url'          => isset( $m['homepage'] ) ? $m['homepage'] : 'https://azizbazar.com/developers',
			'package'      => $m['download_url'],
			'tested'       => isset( $m['tested'] ) ? $m['tested'] : '',
			'requires'     => isset( $m['requires'] ) ? $m['requires'] : '',
			'requires_php' => isset( $m['requires_php'] ) ? $m['requires_php'] : '',
		);
		if ( version_compare( $m['version'], AZB_VERSION, '>' ) ) {
			$transient->response[ $file ] = $item;
		} else {
			$transient->no_update[ $file ] = $item;
		}
		return $transient;
	}

	public static function info( $res, $action, $args ) {
		if ( 'plugin_information' !== $action || ! isset( $args->slug ) || self::SLUG !== $args->slug ) {
			return $res;
		}
		$m = self::latest( true );
		if ( ! $m ) {
			return $res;
		}
		return (object) array(
			'name'          => 'Aziz Bazar Reseller Sync',
			'slug'          => self::SLUG,
			'version'       => $m['version'],
			'author'        => '<a href="https://azizbazar.com">Aziz Bazar</a>',
			'homepage'      => isset( $m['homepage'] ) ? $m['homepage'] : 'https://azizbazar.com/developers',
			'requires'      => isset( $m['requires'] ) ? $m['requires'] : '',
			'tested'        => isset( $m['tested'] ) ? $m['tested'] : '',
			'requires_php'  => isset( $m['requires_php'] ) ? $m['requires_php'] : '',
			'last_updated'  => isset( $m['released'] ) ? $m['released'] : '',
			'download_link' => $m['download_url'],
			'sections'      => array(
				'description' => isset( $m['description'] ) ? wp_kses_post( $m['description'] ) : '',
				'changelog'   => isset( $m['changelog_html'] ) ? wp_kses_post( $m['changelog_html'] ) : '',
			),
		);
	}

	public static function clear() {
		delete_transient( 'azb_update_manifest' );
	}
}
