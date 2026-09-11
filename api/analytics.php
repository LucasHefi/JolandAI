<?php
declare(strict_types=1);

use Jolandai\Analytics\AnalyticsConfig;
use Jolandai\Analytics\AnalyticsStore;
use Jolandai\Analytics\AnalyticsValidationException;
use Jolandai\Analytics\SmtpAnalyticsMailer;
use Jolandai\Shared\FileRateLimiter;

require dirname(__DIR__) . '/vendor/autoload.php';
require __DIR__ . '/src/Analytics.php';
require __DIR__ . '/src/RuntimeConfig.php';

/** @return array<string, mixed> */
function analytics_environment(): array
{
    return Jolandai\Runtime\RuntimeConfig::load(['ANALYTICS_ENABLED', 'ANALYTICS_DB_PATH', 'ANALYTICS_PUBLIC_URL', 'JAI_BUILD_ID', 'ANALYTICS_RATE_LIMIT_DIR', 'MAIL_TRANSPORT', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_ENCRYPTION', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'JAI_RUNTIME_CONFIG_PATH']);
}

/** @param array<string, mixed> $body */
function analytics_response(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('Referrer-Policy: no-referrer');
    echo json_encode($body, JSON_THROW_ON_ERROR);
    exit;
}

function analytics_rate_limit(array $env, string $bucket, string $ip, int $limit): void
{
    $directory = trim((string)($env['ANALYTICS_RATE_LIMIT_DIR'] ?? ''));
    if ($directory === '') $directory = sys_get_temp_dir() . '/jolandai-analytics-rate/' . $bucket;
    try {
        $allowed = (new FileRateLimiter($directory, $limit, 600))->allow($ip);
    } catch (Throwable) {
        throw new RuntimeException('analytics rate limiter unavailable');
    }
    if (!$allowed) {
        header('Retry-After: 600');
        analytics_response(429, ['status' => 'error', 'code' => 'rate_limited']);
    }
}

function analytics_session_hash(): ?string
{
    $raw = (string)($_COOKIE['jai_analytics_session'] ?? '');
    return preg_match('/^[a-f0-9]{64}$/', $raw) === 1 ? hash('sha256', $raw) : null;
}

function analytics_secure_cookie(): bool
{
    return strtolower((string)($_SERVER['HTTPS'] ?? '')) === 'on' || (string)($_SERVER['SERVER_PORT'] ?? '') === '443';
}

/** @param array<string, mixed> $env */
function analytics_store(array $env): AnalyticsStore
{
    $config = AnalyticsConfig::fromEnvironment($env);
    if (!$config->enabled) analytics_response(503, ['status' => 'not_configured', 'code' => 'analytics_disabled']);
    return AnalyticsStore::fromPath($config->databasePath);
}

function analytics_json_body(): string
{
    $contentType = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
    if (!str_starts_with($contentType, 'application/json')) analytics_response(415, ['status' => 'error', 'code' => 'invalid_request']);
    $length = filter_var($_SERVER['CONTENT_LENGTH'] ?? null, FILTER_VALIDATE_INT);
    if ($length !== false && $length > 8192) analytics_response(413, ['status' => 'error', 'code' => 'invalid_request']);
    $body = file_get_contents('php://input', false, null, 0, 8193);
    if ($body === false) analytics_response(400, ['status' => 'error', 'code' => 'invalid_request']);
    return $body;
}

function analytics_require_session(AnalyticsStore $store): void
{
    $sessionHash = analytics_session_hash();
    if ($sessionHash === null || !$store->hasValidSession($sessionHash)) analytics_response(401, ['status' => 'error', 'code' => 'unauthorized']);
}

$env = analytics_environment();
$action = (string)($_GET['action'] ?? '');
$method = (string)($_SERVER['REQUEST_METHOD'] ?? '');
$ip = filter_var($_SERVER['REMOTE_ADDR'] ?? '', FILTER_VALIDATE_IP);

try {
    if ($action === 'collect') {
        if ($method !== 'POST') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        if ($ip === false) analytics_response(400, ['status' => 'error', 'code' => 'invalid_request']);
        analytics_rate_limit($env, 'collect', $ip, 60);
        $store = analytics_store($env);
        $event = AnalyticsStore::validatePublicPayload(analytics_json_body());
        if ($event['route'] !== 'landing') throw new AnalyticsValidationException('public route not allowed');
        $store->record($event);
        $store->cleanup();
        analytics_response(202, ['status' => 'accepted']);
    }

    if ($action === 'auth_request') {
        if ($method !== 'POST') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        if ($ip === false) analytics_response(400, ['status' => 'error', 'code' => 'invalid_request']);
        analytics_rate_limit($env, 'auth', $ip, 3);
        $requestBody = json_decode(analytics_json_body(), true, 8, JSON_THROW_ON_ERROR);
        if ($requestBody !== []) analytics_response(422, ['status' => 'error', 'code' => 'invalid_request']);
        $config = AnalyticsConfig::fromEnvironment($env);
        $store = analytics_store($env);
        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);
        $expiresAt = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify('+24 hours');
        $store->createMagicToken($tokenHash, $expiresAt);
        $link = rtrim($config->publicUrl, '/') . '/#token=' . $token;
        try {
            SmtpAnalyticsMailer::fromEnvironment($env)->sendMagicLink($link, $expiresAt);
        } catch (Throwable $error) {
            $store->deleteMagicToken($tokenHash);
            throw $error;
        }
        $store->recordAuthAudit('requested');
        analytics_response(202, ['status' => 'accepted']);
    }

    if ($action === 'auth_verify') {
        if ($method !== 'POST') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        if ($ip === false) analytics_response(400, ['status' => 'error', 'code' => 'invalid_request']);
        analytics_rate_limit($env, 'verify', $ip, 20);
        $decoded = json_decode(analytics_json_body(), true, 8, JSON_THROW_ON_ERROR);
        if (!is_array($decoded) || array_is_list($decoded) || array_diff(array_keys($decoded), ['token']) !== [] || !is_string($decoded['token'] ?? null) || preg_match('/^[a-f0-9]{64}$/', $decoded['token']) !== 1) {
            analytics_response(422, ['status' => 'error', 'code' => 'invalid_request']);
        }
        $store = analytics_store($env);
        $consumed = $store->consumeMagicToken(hash('sha256', $decoded['token']));
        if (!$consumed) {
            $store->recordAuthAudit('replayed');
            analytics_response(401, ['status' => 'error', 'code' => 'unauthorized']);
        }
        $session = bin2hex(random_bytes(32));
        $expiresAt = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify('+24 hours');
        $store->createSession(hash('sha256', $session), $expiresAt);
        setcookie('jai_analytics_session', $session, ['expires' => $expiresAt->getTimestamp(), 'path' => '/', 'secure' => analytics_secure_cookie(), 'httponly' => true, 'samesite' => 'Strict']);
        $store->recordAuthAudit('verified');
        analytics_response(200, ['status' => 'authenticated']);
    }

    if ($action === 'auth_logout') {
        if ($method !== 'POST') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        $store = analytics_store($env);
        $sessionHash = analytics_session_hash();
        if ($sessionHash !== null) {
            $store->revokeSession($sessionHash);
            $store->recordAuthAudit('logged_out');
        }
        setcookie('jai_analytics_session', '', ['expires' => time() - 3600, 'path' => '/', 'secure' => analytics_secure_cookie(), 'httponly' => true, 'samesite' => 'Strict']);
        analytics_response(200, ['status' => 'logged_out']);
    }

    if ($action === 'summary') {
        if ($method !== 'GET') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        $store = analytics_store($env);
        analytics_require_session($store);
        $days = filter_var($_GET['days'] ?? 30, FILTER_VALIDATE_INT);
        if ($days === false || $days < 1 || $days > 30) analytics_response(422, ['status' => 'error', 'code' => 'invalid_request']);
        analytics_response(200, $store->summary($days));
    }

    if (in_array($action, ['timeseries', 'recommendations', 'health'], true)) {
        if ($method !== 'GET') analytics_response(405, ['status' => 'error', 'code' => 'invalid_request']);
        $store = analytics_store($env);
        analytics_require_session($store);
        $days = filter_var($_GET['days'] ?? 30, FILTER_VALIDATE_INT);
        if ($days === false || $days < 1 || $days > 30) analytics_response(422, ['status' => 'error', 'code' => 'invalid_request']);
        $summary = $store->summary($days);
        if ($action === 'timeseries') analytics_response(200, ['schema_version' => 1, 'status' => $summary['status'], 'window' => $summary['window'], 'timeseries' => $summary['timeseries']]);
        if ($action === 'recommendations') analytics_response(200, ['schema_version' => 1, 'status' => $summary['status'], 'window' => $summary['window'], 'recommendations' => $summary['recommendations']]);
        analytics_response(200, ['schema_version' => 1, 'status' => $summary['status'], 'generated_at' => $summary['generated_at'], 'freshness' => $summary['freshness']]);
    }

    analytics_response(404, ['status' => 'error', 'code' => 'not_found']);
} catch (AnalyticsValidationException) {
    analytics_response(422, ['status' => 'error', 'code' => 'invalid_request']);
} catch (Throwable) {
    analytics_response(503, ['status' => 'error', 'code' => 'unavailable']);
}
