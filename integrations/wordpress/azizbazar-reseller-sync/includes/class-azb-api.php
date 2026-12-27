<?php
defined( 'ABSPATH' ) || exit;

/**
 * Aziz Bazar Reseller API v1 client. Returns decoded `data`/`meta` or a WP_Error whose code is the API error code
 * (e.g. insufficient_balance) and whose message is the API's plain-language message.
 */
class AZB_API {

	/** @return string */
	public static function base() {
		return untrailingslashit( apply_filters( 'azb_api_base', AZB_API_BASE ) );
	}

	/**
	 * @param string     $method  GET|POST|PUT
	 * @param string     $path    e.g. /products
	 * @param array      $query   query args
	 * @param array|null $body    JSON body
	 * @param array      $headers extra headers
	 * @param string     $key     override API key (for "test connection" before saving)
	 * @return array|WP_Error ['data' => …, 'meta' => …, 'status' => int]
	 */
	public static function request( $method, $path, $query = array(), $body = null, $headers = array(), $key = null ) {
		$key = null === $key ? AZB_Settings::get( 'api_key' ) : $key;
		if ( ! $key ) {
			return new WP_Error( 'missing_api_key', __( 'Add your Aziz Bazar API key in Aziz Bazar → Settings.', 'azizbazar-reseller-sync' ) );
		}
		$url  = self::base() . $path . ( $query ? '?' . http_build_query( $query, '', '&', PHP_QUERY_RFC3986 ) : '' );
		$args = array(
			'method'     => $method,
			'timeout'    => 30,
			'redirection' => 0,
			'user-agent' => 'AzizBazarResellerSync/' . AZB_VERSION . '; ' . home_url( '/' ),
			'headers'    => array_merge(
				array(
					'Authorization' => 'Bearer ' . $key,
					'Accept'        => 'application/json',
				),
				$headers
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}

		// Retry on "busy" (429) and gateway hiccups; POSTs only on 429 (not processed by the server).
		for ( $attempt = 0; $attempt < 3; $attempt++ ) {
			$res = wp_remote_request( $url, $args );
			if ( is_wp_error( $res ) ) {
				if ( 'GET' !== $method || $attempt >= 2 ) {
					return new WP_Error( 'network_error', sprintf( /* translators: %s error */ __( 'Could not reach Aziz Bazar: %s', 'azizbazar-reseller-sync' ), $res->get_error_message() ) );
				}
				sleep( 1 + $attempt );
				continue;
			}
			$code  = (int) wp_remote_retrieve_response_code( $res );
			$retry = 429 === $code || ( 'GET' === $method && in_array( $code, array( 502, 503, 504 ), true ) );
			if ( $retry && $attempt < 2 ) {
				$wait = (int) wp_remote_retrieve_header( $res, 'retry-after' );
				sleep( max( 1, min( 10, $wait ? $wait : 2 + 2 * $attempt ) ) );
				continue;
			}
			break;
		}

		$json = json_decode( wp_remote_retrieve_body( $res ), true );
		if ( $code >= 400 || ! is_array( $json ) ) {
			$err = is_array( $json ) && isset( $json['error'] ) ? $json['error'] : array();
			$msg = isset( $err['message'] ) ? $err['message'] : sprintf( /* translators: %d HTTP status */ __( 'Aziz Bazar answered with HTTP %d.', 'azizbazar-reseller-sync' ), $code );
			return new WP_Error( isset( $err['code'] ) ? $err['code'] : 'http_' . $code, $msg, array( 'status' => $code, 'details' => isset( $err['details'] ) ? $err['details'] : array() ) );
		}
		return array(
			'data'   => isset( $json['data'] ) ? $json['data'] : null,
			'meta'   => isset( $json['meta'] ) ? $json['meta'] : array(),
			'status' => $code,
		);
	}

	public static function get( $path, $query = array() ) {
		return self::request( 'GET', $path, $query );
	}

	/** Readable message for an error, including field details. */
	public static function message( WP_Error $e ) {
		$m    = $e->get_error_message();
		$data = $e->get_error_data();
		if ( is_array( $data ) && ! empty( $data['details'] ) && is_array( $data['details'] ) ) {
			$parts = array();
			foreach ( $data['details'] as $field => $problem ) {
				$parts[] = $field . ': ' . $problem;
			}
			$m .= ' (' . implode( '; ', $parts ) . ')';
		}
		return $m;
	}
}
