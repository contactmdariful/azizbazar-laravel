<?php
/** Stand-in for the payment gateway in the app's emulator run only. No money, never deployed. */
header('Content-Type: application/json');
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$store = sys_get_temp_dir() . '/fake-gateway-back';
if ($path === '/api/checkout-v2') {
    $body = json_decode(file_get_contents('php://input'), true) ?: [];
    file_put_contents($store, (string) ($body['redirect_url'] ?? ''));
    echo json_encode(['status' => true, 'payment_url' => 'http://10.0.2.2:8001/pay', 'invoice_id' => 'e2e-invoice-1']);
} elseif ($path === '/api/verify-payment') {
    echo json_encode(['status' => 'COMPLETED', 'invoice_id' => 'e2e-invoice-1', 'metadata' => ['type' => 'reseller_topup']]);
} else {
    header('Content-Type: text/html; charset=utf-8');
    $back = htmlspecialchars((string) @file_get_contents($store) . '&invoice_id=e2e-invoice-1', ENT_QUOTES);
    echo "<meta name=viewport content='width=device-width,initial-scale=1'><h2>Test payment page</h2><p><a style='font-size:28px' href='$back'>Finish test payment</a></p>";
}
