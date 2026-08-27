<?php
declare(strict_types=1);

require dirname(__DIR__, 2) . '/api/src/Lead.php';

use Jolandai\Lead\FileRateLimiter;
use Jolandai\Lead\LeadDeliveryException;
use Jolandai\Lead\LeadRateLimitException;
use Jolandai\Lead\LeadService;
use Jolandai\Lead\LeadValidator;
use Jolandai\Lead\SmtpConfig;
use Jolandai\Lead\SmtpMailer;

function check(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function rejects(string $json): void { try { (new LeadValidator())->validateBody($json); } catch (Throwable $e) { check($e->getMessage() === 'invalid_request', 'wrong validation code'); return; } throw new RuntimeException('expected rejection'); }

$valid = json_encode(['request' => 'Test', 'email' => 'visitor@example.test', 'phone' => '+420 123', 'details' => 'Context', 'privacy_notice_acknowledged' => true], JSON_THROW_ON_ERROR);
$validated = (new LeadValidator())->validateBody($valid);
check($validated === ['request' => 'Test', 'email' => 'visitor@example.test', 'phone' => '+420 123', 'details' => 'Context'], 'valid payload fields preserved without acknowledgement');
foreach (['{', '{"request":1,"email":"a@b.cz","privacy_notice_acknowledged":true}', '{"request":"x","email":"bad","privacy_notice_acknowledged":true}', '{"request":"x","email":"a@b.cz"}', '{"request":"x","email":"a@b.cz","privacy_notice_acknowledged":false}', '{"request":"x","email":"a@b.cz","privacy_notice_acknowledged":"true"}', '{"request":"x","email":"a@b.cz","privacy_notice_acknowledged":true,"website":"x"}', '{"request":"x","email":"a@b.cz","privacy_notice_acknowledged":true,"unexpected":"x"}'] as $invalid) rejects($invalid);
rejects(json_encode(['request' => str_repeat('x', 5001), 'email' => 'a@b.cz', 'privacy_notice_acknowledged' => true], JSON_THROW_ON_ERROR));

$directory = sys_get_temp_dir() . '/jolandai-test-' . bin2hex(random_bytes(4));
$limiter = new FileRateLimiter($directory, 5, 1);
clearstatcache(true, $directory);
check((fileperms($directory) & 0777) === 0700, 'rate limit directory is private');
for ($i = 0; $i < 5; $i++) check($limiter->allow('127.0.0.1'), 'rate limit allows first five');
check(!$limiter->allow('127.0.0.1'), 'rate limit blocks sixth');
$expiredPath = $directory . '/' . hash('sha256', '127.0.0.1') . '.json';
sleep(2); check($limiter->allow('127.0.0.2'), 'rate limit expires');
check(!is_file($expiredPath), 'expired rate-limit state is removed');
$mailer = new class implements \Jolandai\Lead\LeadMailer { public int $calls = 0; public function send(array $lead): void { $this->calls++; } };
$service = new LeadService(new FileRateLimiter($directory . '-service'), $mailer);
$reference = $service->submit(['email' => 'visitor@example.test', 'request' => 'x', 'phone' => '', 'details' => ''], '127.0.0.2');
check(strlen($reference) === 24 && $mailer->calls === 1, 'fake mailer success');
$failing = new class implements \Jolandai\Lead\LeadMailer { public function send(array $lead): void { throw new RuntimeException('not exposed'); } };
try { (new LeadService(new FileRateLimiter($directory . '-fail'), $failing))->submit([], '127.0.0.3'); } catch (LeadDeliveryException) { goto delivery_done; }
throw new RuntimeException('fake mailer failure');
delivery_done:
try { SmtpConfig::fromEnvironment([]); } catch (\Jolandai\Lead\LeadConfigurationException) { goto config_done; }
throw new RuntimeException('missing config accepted');
config_done:
$config = SmtpConfig::fromEnvironment([
    'SMTP_USER' => 'sender@example.test',
    'SMTP_PASSWORD' => 'offline-password',
    'SMTP_FROM' => 'sender@example.test',
    'LEAD_TO' => 'attacker@example.test',
    'SMTP_HOST' => 'attacker.example.test',
    'SMTP_PORT' => '25',
    'SMTP_ENCRYPTION' => 'ssl',
]);
check($config->recipient === 'l.hefner@mediamaker.cz', 'recipient override rejected');
check($config->host === 'mail.webglobe.cz' && $config->port === 587 && $config->encryption === 'tls', 'SMTP endpoint override rejected');
check((new ReflectionClass(SmtpMailer::class))->getConstant('TIMEOUT_SECONDS') === 15, 'SMTP timeout is bounded');
foreach ([
    ['SMTP_USER' => 'not-an-email', 'SMTP_PASSWORD' => 'offline-password', 'SMTP_FROM' => 'sender@example.test'],
    ['SMTP_USER' => 'sender@example.test', 'SMTP_PASSWORD' => 'offline-password', 'SMTP_FROM' => 'not-an-email'],
    ['SMTP_USER' => '', 'SMTP_PASSWORD' => 'offline-password', 'SMTP_FROM' => 'sender@example.test'],
    ['SMTP_USER' => 'sender@example.test', 'SMTP_PASSWORD' => 'offline-password', 'SMTP_FROM' => ''],
] as $invalidConfig) {
    try { SmtpConfig::fromEnvironment($invalidConfig); } catch (\Jolandai\Lead\LeadConfigurationException) { continue; }
    throw new RuntimeException('invalid sender config accepted');
}
foreach ([$directory, $directory . '-service', $directory . '-fail'] as $testDirectory) {
    array_map('unlink', glob($testDirectory . '/*') ?: []);
    @unlink($testDirectory . '/.gc.lock');
    @rmdir($testDirectory);
}
fwrite(STDOUT, "PHP lead adapter tests passed\n");
