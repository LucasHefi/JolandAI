<?php
declare(strict_types=1);

use Jolandai\Lead\FileRateLimiter;
use Jolandai\Lead\LeadDeliveryException;
use Jolandai\Lead\LeadRateLimitException;
use Jolandai\Lead\LeadValidationException;
use Jolandai\Lead\LeadConfigurationException;
use Jolandai\Lead\LeadService;
use Jolandai\Lead\LeadValidator;
use Jolandai\Lead\SmtpConfig;
use Jolandai\Lead\SmtpMailer;

require dirname(__DIR__) . '/vendor/autoload.php';

function lead_environment(): array
{
    $values = $_ENV + $_SERVER;
    foreach (['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as $name) {
        $value = getenv($name);
        if ($value !== false) $values[$name] = $value;
    }
    return $values;
}

function lead_response(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_THROW_ON_ERROR);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    lead_response(405, ['status' => 'error', 'code' => 'invalid_request']);
}
$contentType = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
if (!str_starts_with($contentType, 'application/json')) lead_response(415, ['status' => 'error', 'code' => 'invalid_request']);
$length = filter_var($_SERVER['CONTENT_LENGTH'] ?? null, FILTER_VALIDATE_INT);
if ($length !== false && $length > 60000) lead_response(413, ['status' => 'error', 'code' => 'invalid_request']);
$body = file_get_contents('php://input', false, null, 0, 60001);
if ($body === false) lead_response(400, ['status' => 'error', 'code' => 'invalid_request']);

try {
    $lead = (new LeadValidator())->validateBody($body);
    $ip = filter_var($_SERVER['REMOTE_ADDR'] ?? '', FILTER_VALIDATE_IP);
    if ($ip === false) throw new \RuntimeException('missing client address');
    $directory = getenv('LEAD_RATE_LIMIT_DIR') ?: sys_get_temp_dir() . '/jolandai-lead-rate';
    $service = new LeadService(new FileRateLimiter($directory), new SmtpMailer(SmtpConfig::fromEnvironment(lead_environment())));
    lead_response(200, ['status' => 'sent', 'reference' => $service->submit($lead, $ip)]);
} catch (LeadValidationException) {
    lead_response(422, ['status' => 'error', 'code' => 'invalid_request']);
} catch (LeadRateLimitException) {
    header('Retry-After: 600');
    lead_response(429, ['status' => 'error', 'code' => 'rate_limited']);
} catch (LeadConfigurationException) {
    lead_response(500, ['status' => 'error', 'code' => 'misconfigured']);
} catch (LeadDeliveryException) {
    lead_response(503, ['status' => 'error', 'code' => 'unavailable']);
} catch (\Throwable) {
    lead_response(503, ['status' => 'error', 'code' => 'unavailable']);
}
