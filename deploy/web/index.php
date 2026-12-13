<?php
// Entry point on the shared host: the Laravel app lives outside the web root.
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));
$app_path = '__APP_PATH__';

if (file_exists($maintenance = $app_path.'/storage/framework/maintenance.php')) {
    require $maintenance;
}
require $app_path.'/vendor/autoload.php';
$app = require_once $app_path.'/bootstrap/app.php';
$app->handleRequest(Request::capture());
