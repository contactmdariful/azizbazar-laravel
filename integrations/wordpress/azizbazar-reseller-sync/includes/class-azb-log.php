<?php
defined( 'ABSPATH' ) || exit;

/** Small activity log (last 200 entries) shown on the plugin's Log tab. */
class AZB_Log {
	const OPTION = 'azb_log';
	const MAX    = 200;

	public static function add( $level, $message, $context = array() ) {
		$log = get_option( self::OPTION, array() );
		if ( ! is_array( $log ) ) {
			$log = array();
		}
		array_unshift(
			$log,
			array(
				't'   => time(),
				'lvl' => in_array( $level, array( 'info', 'warning', 'error' ), true ) ? $level : 'info',
				'msg' => wp_strip_all_tags( (string) $message ),
				'ctx' => $context ? wp_json_encode( $context ) : '',
			)
		);
		update_option( self::OPTION, array_slice( $log, 0, self::MAX ), false );
	}

	public static function info( $m, $c = array() ) {
		self::add( 'info', $m, $c );
	}

	public static function warning( $m, $c = array() ) {
		self::add( 'warning', $m, $c );
	}

	public static function error( $m, $c = array() ) {
		self::add( 'error', $m, $c );
	}

	public static function all() {
		$log = get_option( self::OPTION, array() );
		return is_array( $log ) ? $log : array();
	}

	public static function clear() {
		update_option( self::OPTION, array(), false );
	}
}
