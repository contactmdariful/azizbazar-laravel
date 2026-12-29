<?php
/**
 * Aziz Bazar Reseller API v1 — single-file PHP client (PHP 7.4+, ext-curl).
 * Docs: https://azizbazar.com/developers  ·  Keep your API key on the server, never in browser code.
 *
 *   $az = new AzizBazarApi('rsk_your_key');
 *   $quote = $az->previewOrder($body);       // money + problems, nothing is placed
 *   $risk  = $az->customerRisk('01712345678');
 *   $order = $az->sendOrder($body);          // safe to retry: same external_id never creates a second order
 *   // webhook endpoint:
 *   if (!AzizBazarApi::verifyWebhook($_SERVER['HTTP_X_AZIZBAZAR_SIGNATURE'] ?? '', file_get_contents('php://input'), 'whsec_…')) { http_response_code(401); exit; }
 */
class AzizBazarApiException extends RuntimeException
{
    /** @var string API error code, e.g. insufficient_balance */
    public $errorCode;
    /** @var array field => problem (validation_failed) */
    public $details;
    public $status;

    public function __construct($message, $errorCode, $status, array $details = array())
    {
        parent::__construct($message, $status);
        $this->errorCode = $errorCode;
        $this->status = $status;
        $this->details = $details;
    }
}

class AzizBazarApi
{
    private $key;
    private $base;

    public function __construct($apiKey, $base = 'https://azizbazar.com/api/reseller/v1')
    {
        $this->key = $apiKey;
        $this->base = rtrim($base, '/');
    }

    public function me() { return $this->get('/me'); }
    public function products(array $query = array()) { return $this->request('GET', '/products', $query); }
    public function product($id) { return $this->get('/products/' . rawurlencode($id)); }
    public function inventory(array $ids) { return $this->get('/inventory', array('ids' => implode(',', $ids))); }
    /** For parcels you booked with your own courier: in_transit, out_for_delivery, hold, delivered, return_in_transit, returned. */
    public function courierStatus($ref, $status) { return $this->request('POST', '/orders/' . rawurlencode($ref) . '/courier-status', array(), array('status' => $status)); }
    public function previewOrder(array $body) { return $this->request('POST', '/orders/preview', array(), $body); }
    public function customerRisk($phone) { return $this->get('/customers/risk', array('phone' => $phone)); }
    public function order($ref) { return $this->get('/orders/' . rawurlencode($ref)); }
    public function cancelOrder($ref, $reason = '') { return $this->request('POST', '/orders/' . rawurlencode($ref) . '/cancel', array(), array('reason' => $reason)); }
    public function addNote($ref, $text, $for = 'team') { return $this->request('POST', '/orders/' . rawurlencode($ref) . '/notes', array(), array('text' => $text, 'for' => $for)); }

    /** Send an order. Retries a lost answer safely (external_id / Idempotency-Key). */
    public function sendOrder(array $body)
    {
        $key = isset($body['external_id']) ? 'ext-' . $body['external_id'] : bin2hex(random_bytes(12));
        try {
            return $this->request('POST', '/orders', array(), $body, array('Idempotency-Key: ' . substr($key, 0, 120)));
        } catch (AzizBazarApiException $e) {
            if ($e->errorCode === 'network_error' && isset($body['external_id'])) {
                return $this->order('ext:' . $body['external_id']); // did it arrive before the connection dropped?
            }
            throw $e;
        }
    }

    public function get($path, array $query = array()) { return $this->request('GET', $path, $query); }

    /** @return array decoded JSON (data, meta) */
    public function request($method, $path, array $query = array(), $body = null, array $headers = array())
    {
        $url = $this->base . $path . ($query ? '?' . http_build_query($query) : '');
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $ch = curl_init($url);
            $h = array_merge(array('Authorization: Bearer ' . $this->key, 'Accept: application/json'), $headers);
            if ($body !== null) { $h[] = 'Content-Type: application/json'; curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body)); }
            curl_setopt_array($ch, array(CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $h, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_HEADER => true));
            $raw = curl_exec($ch);
            if ($raw === false) {
                $err = curl_error($ch); curl_close($ch);
                if ($method === 'GET' && $attempt < 2) { sleep(1 + $attempt); continue; }
                throw new AzizBazarApiException('Could not reach Aziz Bazar: ' . $err, 'network_error', 0);
            }
            $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $hsize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
            curl_close($ch);
            $retryAfter = preg_match('/^retry-after:\s*(\d+)/mi', substr($raw, 0, $hsize), $m) ? (int) $m[1] : 0;
            if (($status === 429 || ($method === 'GET' && in_array($status, array(502, 503, 504), true))) && $attempt < 2) {
                sleep(max(1, min(10, $retryAfter ?: 2 + 2 * $attempt)));
                continue;
            }
            $json = json_decode(substr($raw, $hsize), true);
            if ($status >= 400 || !is_array($json)) {
                $e = is_array($json) && isset($json['error']) ? $json['error'] : array();
                throw new AzizBazarApiException(isset($e['message']) ? $e['message'] : 'HTTP ' . $status, isset($e['code']) ? $e['code'] : 'http_' . $status, $status, isset($e['details']) ? (array) $e['details'] : array());
            }
            return $json;
        }
    }

    /** Check X-AzizBazar-Signature (t=<unix>,v1=<hex>) on a webhook. */
    public static function verifyWebhook($header, $rawBody, $secret, $tolerance = 600)
    {
        $p = array();
        foreach (explode(',', (string) $header) as $kv) { $x = explode('=', trim($kv), 2); if (count($x) === 2) { $p[$x[0]] = $x[1]; } }
        if (empty($p['t']) || empty($p['v1']) || abs(time() - (int) $p['t']) > $tolerance) { return false; }
        return hash_equals(hash_hmac('sha256', $p['t'] . '.' . $rawBody, $secret), $p['v1']);
    }
}
