<?php
declare(strict_types=1);

$path = parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/';
$routes = [
    '/api/analytics/collect' => 'collect',
    '/api/analytics/auth/request' => 'auth_request',
    '/api/analytics/auth/verify' => 'auth_verify',
    '/api/analytics/auth/logout' => 'auth_logout',
    '/api/analytics/summary' => 'summary',
    '/api/analytics/timeseries' => 'timeseries',
    '/api/analytics/recommendations' => 'recommendations',
    '/api/analytics/health' => 'health',
];
if (isset($routes[$path])) {
    $_GET['action'] = $routes[$path];
    require (string)($_SERVER['DOCUMENT_ROOT'] ?? '') . '/api/analytics.php';
    exit;
}

$file = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/') . $path;
if ($path !== '/' && (is_file($file) || is_dir($file))) return false;
if ($path === '/' && is_file($file . 'index.html')) return false;
http_response_code(404);
echo "not found";
