<?php
declare(strict_types=1);

require __DIR__ . '/../../api/src/Analytics.php';


use Jolandai\Analytics\AnalyticsClock;
use Jolandai\Analytics\AnalyticsStore;
use Jolandai\Analytics\AnalyticsValidationException;
use Jolandai\Analytics\SmtpAnalyticsMailer;

final class TestAnalyticsClock implements AnalyticsClock
{
    public function __construct(public DateTimeImmutable $value) {}
    public function now(): DateTimeImmutable { return $this->value; }
}

function check_analytics(bool $condition, string $message): void
{
    if (!$condition) throw new RuntimeException($message);
}

function rejects_analytics(callable $callback): void
{
    try { $callback(); } catch (AnalyticsValidationException) { return; }
    throw new RuntimeException('expected analytics validation failure');
}

$directory = sys_get_temp_dir() . '/jolandai-analytics-test-' . bin2hex(random_bytes(6));
mkdir($directory, 0700, true);
$clock = new TestAnalyticsClock(new DateTimeImmutable('2026-09-03T10:00:00+00:00', new DateTimeZone('UTC')));
$store = AnalyticsStore::fromPath($directory . '/analytics.sqlite', $clock);

$valid = AnalyticsStore::validatePublicPayload(json_encode([
    'schema_version' => 1, 'event_type' => 'page_loaded', 'route' => 'landing', 'build_id' => 'build-1', 'device_class' => 'desktop', 'viewport_class' => 'wide',
], JSON_THROW_ON_ERROR));
$store->record($valid);
foreach (['cta_started' => 6, 'contact_mailto_clicked' => 5] as $event => $count) {
    for ($i = 0; $i < $count; $i++) $store->record(AnalyticsStore::validatePublicPayload(json_encode(['schema_version' => 1, 'event_type' => $event, 'route' => 'landing', 'build_id' => 'build-1'], JSON_THROW_ON_ERROR)));
}
for ($i = 0; $i < 2; $i++) $store->recordInternal('api_request_result', ['route' => 'landing', 'status_class' => 'success', 'error_class' => 'none', 'duration_ms' => 100]);
for ($i = 0; $i < 3; $i++) $store->recordInternal('api_request_result', ['route' => 'landing', 'status_class' => 'unavailable', 'error_class' => 'smtp', 'duration_ms' => 2500]);

rejects_analytics(static fn() => AnalyticsStore::validatePublicPayload('{'));
rejects_analytics(static fn() => AnalyticsStore::validatePublicPayload(json_encode(['schema_version' => 1, 'event_type' => 'page_loaded', 'route' => 'landing', 'build_id' => 'x', 'email' => 'secret@example.test'], JSON_THROW_ON_ERROR)));
rejects_analytics(static fn() => AnalyticsStore::validatePublicPayload(json_encode(['schema_version' => 1, 'event_type' => 'api_request_result', 'route' => 'landing', 'build_id' => 'x'], JSON_THROW_ON_ERROR)));

$summary = $store->summary(7);
check_analytics($summary['kpis']['page_loaded'] === 1, 'page count');
check_analytics($summary['kpis']['contact_mailto_clicked'] === 5, 'mailto clicks');
check_analytics($summary['latency']['p95_ms'] === 2500, 'internal API latency sample');
check_analytics($summary['recommendations'][0]['id'] === 'api-latency', 'deterministic latency recommendation');

$tokenHash = hash('sha256', 'token-one');
$store->createMagicToken($tokenHash, $clock->now()->modify('+24 hours'));
check_analytics($store->consumeMagicToken($tokenHash), 'token first use');
check_analytics(!$store->consumeMagicToken($tokenHash), 'token replay rejected');
$expiredHash = hash('sha256', 'token-expired');
$store->createMagicToken($expiredHash, $clock->now()->modify('-1 minute'));
check_analytics(!$store->consumeMagicToken($expiredHash), 'expired token rejected');

$clock->value = $clock->now()->modify('-31 days');
$store->recordInternal('runtime_error_category', ['route' => 'landing', 'error_class' => 'unknown', 'status_class' => 'server_error']);
$clock->value = new DateTimeImmutable('2026-09-03T10:00:00+00:00', new DateTimeZone('UTC'));
$cleanup = $store->cleanup();
check_analytics($cleanup['raw_deleted'] >= 1, 'raw retention cleanup');
$permissions = fileperms($directory . '/analytics.sqlite');
check_analytics($permissions !== false && ($permissions & 0077) === 0, 'private sqlite permissions');

$phpMailConfig = SmtpAnalyticsMailer::fromEnvironment(['MAIL_TRANSPORT' => 'php_mail', 'SMTP_FROM' => 'sender@example.test']);
check_analytics($phpMailConfig instanceof SmtpAnalyticsMailer, 'PHP mail analytics transport not accepted');
try { SmtpAnalyticsMailer::fromEnvironment(['MAIL_TRANSPORT' => 'php_mail', 'SMTP_FROM' => 'not-an-email']); } catch (\Jolandai\Analytics\AnalyticsConfigurationException) { goto analytics_php_mail_config_done; }
throw new RuntimeException('invalid PHP mail analytics sender config accepted');
analytics_php_mail_config_done:

echo "Analytics PHP tests passed\n";
