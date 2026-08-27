<?php
declare(strict_types=1);

namespace Jolandai\Lead;

use PHPMailer\PHPMailer\PHPMailer;

final class LeadValidationException extends \RuntimeException
{
    public function __construct(public readonly string $errorCode = 'invalid_request')
    {
        parent::__construct($errorCode);
    }
}

final class LeadConfigurationException extends \RuntimeException {}

final class LeadValidator
{
    private const MAX_REQUEST = 5000;
    private const MAX_EMAIL = 254;
    private const MAX_PHONE = 50;
    private const MAX_BODY_BYTES = 60000;

    public function validateBody(string $body): array
    {
        if (strlen($body) > self::MAX_BODY_BYTES) {
            throw new LeadValidationException();
        }
        try {
            $data = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new LeadValidationException();
        }
        if (!is_array($data) || array_is_list($data)) {
            throw new LeadValidationException();
        }
        $allowedFields = ['request', 'email', 'privacy_notice_acknowledged', 'phone', 'details', 'website'];
        foreach (array_keys($data) as $key) {
            if (!is_string($key) || !in_array($key, $allowedFields, true)) {
                throw new LeadValidationException();
            }
        }
        foreach (['request', 'email', 'privacy_notice_acknowledged'] as $key) {
            if (!array_key_exists($key, $data)) {
                throw new LeadValidationException();
            }
        }
        if (!is_string($data['request']) || !is_string($data['email']) || $data['privacy_notice_acknowledged'] !== true) {
            throw new LeadValidationException();
        }
        foreach (['phone', 'details', 'website'] as $key) {
            if (array_key_exists($key, $data) && !is_string($data[$key])) {
                throw new LeadValidationException();
            }
        }
        if (!$this->validLength($data['request'], self::MAX_REQUEST) || trim($data['request']) === '') {
            throw new LeadValidationException();
        }
        if (!$this->validLength($data['email'], self::MAX_EMAIL) || filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
            throw new LeadValidationException();
        }
        if (isset($data['phone']) && !$this->validLength($data['phone'], self::MAX_PHONE)) {
            throw new LeadValidationException();
        }
        if (isset($data['details']) && !$this->validLength($data['details'], self::MAX_REQUEST)) {
            throw new LeadValidationException();
        }
        if (($data['website'] ?? '') !== '') {
            throw new LeadValidationException();
        }
        return [
            'request' => $data['request'], 'email' => $data['email'],
            'phone' => $data['phone'] ?? '', 'details' => $data['details'] ?? '',
        ];
    }

    private function validLength(string $value, int $maximum): bool
    {
        $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
        return $length <= $maximum;
    }
}

interface RateLimiter
{
    public function allow(string $ip): bool;
}

final class FileRateLimiter implements RateLimiter
{
    public function __construct(private readonly string $directory, private readonly int $limit = 5, private readonly int $window = 600)
    {
        if (!is_dir($directory) && !@mkdir($directory, 0700, true) && !is_dir($directory)) {
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        if (!is_writable($directory)) {
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        if (!@chmod($directory, 0700)) {
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        clearstatcache(true, $directory);
        $permissions = fileperms($directory);
        if ($permissions === false || ($permissions & 0077) !== 0) {
            throw new \RuntimeException('rate limiter storage unavailable');
        }
    }

    public function allow(string $ip): bool
    {
        $path = $this->directory . DIRECTORY_SEPARATOR . hash('sha256', $ip) . '.json';
        $now = time();
        $collectionLock = $this->acquireCollectionLock($now);
        $handle = @fopen($path, 'c+');
        if ($handle !== false) @chmod($path, 0600);
        if ($handle === false || !flock($handle, LOCK_EX)) {
            if (is_resource($handle)) fclose($handle);
            flock($collectionLock, LOCK_UN);
            fclose($collectionLock);
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        try {
            rewind($handle);
            $raw = stream_get_contents($handle);
            $state = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
            if (!is_array($state) || !isset($state['started'], $state['count']) || $now - (int)$state['started'] >= $this->window) {
                $state = ['started' => $now, 'count' => 0];
            }
            $allowed = (int)$state['count'] < $this->limit;
            if ($allowed) $state['count']++;
            ftruncate($handle, 0);
            rewind($handle);
            if (fwrite($handle, json_encode($state, JSON_THROW_ON_ERROR)) === false) {
                throw new \RuntimeException('rate limiter storage unavailable');
            }
            fflush($handle);
            return $allowed;
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
            flock($collectionLock, LOCK_UN);
            fclose($collectionLock);
        }
    }

    /** @return resource */
    private function acquireCollectionLock(int $now)
    {
        $lockPath = $this->directory . DIRECTORY_SEPARATOR . '.gc.lock';
        $handle = @fopen($lockPath, 'c+');
        if ($handle === false) {
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        @chmod($lockPath, 0600);
        if (flock($handle, LOCK_EX | LOCK_NB)) {
            rewind($handle);
            $lastCollection = (int)stream_get_contents($handle);
            if ($now - $lastCollection >= min($this->window, 60)) {
                $this->removeExpiredStates($now);
                ftruncate($handle, 0);
                rewind($handle);
                if (fwrite($handle, (string)$now) === false) {
                    flock($handle, LOCK_UN);
                    fclose($handle);
                    throw new \RuntimeException('rate limiter storage unavailable');
                }
                fflush($handle);
            }
            if (!flock($handle, LOCK_SH)) {
                fclose($handle);
                throw new \RuntimeException('rate limiter storage unavailable');
            }
            return $handle;
        }
        if (!flock($handle, LOCK_SH)) {
            fclose($handle);
            throw new \RuntimeException('rate limiter storage unavailable');
        }
        return $handle;
    }

    private function removeExpiredStates(int $now): void
    {
        foreach (new \FilesystemIterator($this->directory, \FilesystemIterator::SKIP_DOTS) as $entry) {
            if (!$entry->isFile() || $entry->isLink() || $entry->getExtension() !== 'json') {
                continue;
            }
            $candidate = @fopen($entry->getPathname(), 'r');
            if ($candidate === false) {
                continue;
            }
            $raw = stream_get_contents($candidate);
            fclose($candidate);
            $state = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
            if (!is_array($state) || !isset($state['started']) || $now - (int)$state['started'] >= $this->window) {
                @unlink($entry->getPathname());
            }
        }
    }
}

interface LeadMailer
{
    public function send(array $lead): void;
}

final class LeadRateLimitException extends \RuntimeException {}
final class LeadDeliveryException extends \RuntimeException {}

final class LeadService
{
    public function __construct(private readonly RateLimiter $limiter, private readonly LeadMailer $mailer) {}

    public function submit(array $lead, string $ip): string
    {
        try {
            if (!$this->limiter->allow($ip)) throw new LeadRateLimitException();
            $this->mailer->send($lead);
        } catch (LeadRateLimitException|LeadDeliveryException $exception) {
            throw $exception;
        } catch (\Throwable $exception) {
            throw new LeadDeliveryException('delivery failed', 0, $exception);
        }
        return bin2hex(random_bytes(12));
    }
}

final class SmtpMailer implements LeadMailer
{
    private const TIMEOUT_SECONDS = 15;

    public function __construct(private readonly SmtpConfig $config) {}

    public function send(array $lead): void
    {
        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Timeout = self::TIMEOUT_SECONDS;
        $mail->getSMTPInstance()->Timelimit = self::TIMEOUT_SECONDS;
        $mail->Host = $this->config->host;
        $mail->Port = $this->config->port;
        $mail->SMTPAuth = true;
        $mail->Username = $this->config->user;
        $mail->Password = $this->config->password;
        $mail->SMTPSecure = $this->config->encryption === 'ssl' ? PHPMailer::ENCRYPTION_SMTPS : PHPMailer::ENCRYPTION_STARTTLS;
        $mail->CharSet = 'UTF-8';
        $mail->setFrom($this->config->from);
        $mail->addAddress($this->config->recipient);
        $mail->addReplyTo($lead['email']);
        $mail->Subject = 'Nová poptávka z bucifalek.cz';
        $mail->isHTML(false);
        $mail->Body = "Požadavek:\n" . $lead['request'] . "\n\nE-mail: " . $lead['email'] .
            ($lead['phone'] !== '' ? "\nTelefon: " . $lead['phone'] : '') .
            ($lead['details'] !== '' ? "\n\nDetaily:\n" . $lead['details'] : '');
        $mail->send();
    }
}

final class SmtpConfig
{
    public function __construct(public readonly string $host, public readonly int $port, public readonly string $encryption, public readonly string $user, public readonly string $password, public readonly string $from, public readonly string $recipient) {}

    public static function fromEnvironment(array $env): self
    {
        $required = static fn(string $name): string => isset($env[$name]) && trim((string)$env[$name]) !== '' ? trim((string)$env[$name]) : throw new LeadConfigurationException('missing SMTP configuration');
        $user = $required('SMTP_USER');
        $from = $required('SMTP_FROM');
        if (filter_var($user, FILTER_VALIDATE_EMAIL) === false || filter_var($from, FILTER_VALIDATE_EMAIL) === false) throw new LeadConfigurationException('invalid mail configuration');
        return new self('mail.webglobe.cz', 587, 'tls', $user, $required('SMTP_PASSWORD'), $from, 'l.hefner@mediamaker.cz');
    }
}
