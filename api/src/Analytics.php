<?php
declare(strict_types=1);

namespace Jolandai\Analytics;

use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use PDO;
use PDOException;
use PHPMailer\PHPMailer\PHPMailer;
use RuntimeException;

final class AnalyticsValidationException extends RuntimeException {}
final class AnalyticsConfigurationException extends RuntimeException {}
final class AnalyticsAuthenticationException extends RuntimeException {}

interface AnalyticsClock
{
    public function now(): DateTimeImmutable;
}

final class SystemAnalyticsClock implements AnalyticsClock
{
    public function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('UTC'));
    }
}

interface AnalyticsMailer
{
    public function sendMagicLink(string $link, DateTimeImmutable $expiresAt): void;
}

final class AnalyticsConfig
{
    public function __construct(
        public readonly bool $enabled,
        public readonly string $databasePath,
        public readonly string $publicUrl,
        public readonly string $adminEmail,
        public readonly string $buildId,
    ) {}

    /** @param array<string, mixed> $env */
    public static function fromEnvironment(array $env): self
    {
        $enabled = in_array(strtolower(trim((string)($env['ANALYTICS_ENABLED'] ?? '0'))), ['1', 'true', 'yes'], true);
        if (!$enabled) {
            return new self(false, '', '', 'l.hefner@mediamaker.cz', 'landing-local');
        }

        $databasePath = trim((string)($env['ANALYTICS_DB_PATH'] ?? ''));
        $publicUrl = trim((string)($env['ANALYTICS_PUBLIC_URL'] ?? ''));
        if ($databasePath === '' || $publicUrl === '') {
            throw new AnalyticsConfigurationException('missing analytics configuration');
        }
        if (!str_starts_with($databasePath, '/')) {
            throw new AnalyticsConfigurationException('analytics database must use an absolute private path');
        }

        $buildId = trim((string)($env['JAI_BUILD_ID'] ?? 'landing-local'));
        if (!preg_match('/^[A-Za-z0-9._-]{1,64}$/', $buildId)) {
            throw new AnalyticsConfigurationException('invalid build id');
        }
        return new self(true, $databasePath, $publicUrl, 'l.hefner@mediamaker.cz', $buildId);
    }
}

final class AnalyticsStore
{
    public const SCHEMA_VERSION = 1;
    public const RAW_RETENTION_DAYS = 30;
    public const AGGREGATE_RETENTION_DAYS = 365;
    public const AUTH_AUDIT_RETENTION_DAYS = 90;

    /** @var list<string> */
    public const PUBLIC_EVENTS = ['page_loaded', 'cta_started', 'contact_mailto_clicked'];
    /** @var list<string> */
    public const INTERNAL_EVENTS = ['api_request_result', 'runtime_error_category', 'health_snapshot'];
    /** @var list<string> */
    public const ROUTES = ['landing', 'analytics'];
    /** @var list<string> */
    public const DEVICE_CLASSES = ['unknown', 'mobile', 'tablet', 'desktop'];
    /** @var list<string> */
    public const VIEWPORT_CLASSES = ['unknown', 'narrow', 'medium', 'wide'];
    /** @var list<string> */
    public const STATUS_CLASSES = ['success', 'client_error', 'server_error', 'unavailable', 'unknown', 'blocked'];
    /** @var list<string> */
    public const ERROR_CLASSES = ['none', 'invalid_request', 'rate_limited', 'timeout', 'malformed', 'smtp', 'sqlite', 'not_configured', 'expired', 'replayed', 'unknown'];

    public function __construct(private readonly PDO $pdo, private readonly AnalyticsClock $clock)
    {
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->pdo->exec('PRAGMA busy_timeout = 5000');
        $this->pdo->exec('PRAGMA foreign_keys = ON');
        $this->ensureSchema();
    }

    public static function fromPath(string $path, ?AnalyticsClock $clock = null): self
    {
        if ($path === '' || !str_starts_with($path, '/')) {
            throw new AnalyticsConfigurationException('analytics database must use an absolute private path');
        }
        $documentRoot = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
        $candidate = realpath($path) ?: $path;
        if ($documentRoot !== false && ($candidate === $documentRoot || str_starts_with($candidate, $documentRoot . DIRECTORY_SEPARATOR))) {
            throw new AnalyticsConfigurationException('analytics database must be outside the document root');
        }
        $directory = dirname($path);
        if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
            throw new AnalyticsConfigurationException('analytics database directory is not writable');
        }
        if (!is_writable($directory)) {
            throw new AnalyticsConfigurationException('analytics database directory is not writable');
        }
        try {
            $store = new self(new PDO('sqlite:' . $path), $clock ?? new SystemAnalyticsClock());
            if (!@chmod($path, 0600)) throw new AnalyticsConfigurationException('analytics database permissions unavailable');
            clearstatcache(true, $path);
            $permissions = fileperms($path);
            if ($permissions === false || ($permissions & 0077) !== 0) throw new AnalyticsConfigurationException('analytics database must not be group/world accessible');
            return $store;
        } catch (PDOException $error) {
            throw new AnalyticsConfigurationException('sqlite is unavailable', 0, $error);
        }
    }

    /** @return array<string, mixed> */
    public static function validatePublicPayload(string $body): array
    {
        if (strlen($body) > 8192) throw new AnalyticsValidationException('payload too large');
        try {
            $decoded = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
        } catch (\JsonException $error) {
            throw new AnalyticsValidationException('invalid json', 0, $error);
        }
        if (!is_array($decoded) || array_is_list($decoded)) throw new AnalyticsValidationException('event must be an object');
        $allowed = ['schema_version', 'event_type', 'route', 'build_id', 'device_class', 'viewport_class'];
        if (array_diff(array_keys($decoded), $allowed) !== []) throw new AnalyticsValidationException('unknown field');
        return self::normalizeEvent($decoded, false);
    }

    /** @param array<string, mixed> $event
     *  @return array<string, mixed> */
    public static function normalizeEvent(array $event, bool $internal): array
    {
        $required = ['schema_version', 'event_type', 'build_id'];
        foreach ($required as $field) {
            if (!array_key_exists($field, $event)) throw new AnalyticsValidationException('missing field');
        }
        if ($event['schema_version'] !== self::SCHEMA_VERSION) throw new AnalyticsValidationException('unsupported schema');
        if (!is_string($event['event_type'])) throw new AnalyticsValidationException('invalid event type');
        $allowedEvents = $internal ? array_merge(self::PUBLIC_EVENTS, self::INTERNAL_EVENTS) : self::PUBLIC_EVENTS;
        if (!in_array($event['event_type'], $allowedEvents, true)) throw new AnalyticsValidationException('event source not allowed');
        if (!is_string($event['build_id']) || !preg_match('/^[A-Za-z0-9._-]{1,64}$/', $event['build_id'])) throw new AnalyticsValidationException('invalid build id');

        $route = $event['route'] ?? 'landing';
        if (!is_string($route) || !in_array($route, self::ROUTES, true)) throw new AnalyticsValidationException('invalid route');
        $device = $event['device_class'] ?? 'unknown';
        if (!is_string($device) || !in_array($device, self::DEVICE_CLASSES, true)) throw new AnalyticsValidationException('invalid device class');
        $viewport = $event['viewport_class'] ?? 'unknown';
        if (!is_string($viewport) || !in_array($viewport, self::VIEWPORT_CLASSES, true)) throw new AnalyticsValidationException('invalid viewport class');

        $status = $event['status_class'] ?? null;
        if ($status !== null && (!is_string($status) || !in_array($status, self::STATUS_CLASSES, true))) throw new AnalyticsValidationException('invalid status class');
        $error = $event['error_class'] ?? null;
        if ($error !== null && (!is_string($error) || !in_array($error, self::ERROR_CLASSES, true))) throw new AnalyticsValidationException('invalid error class');
        $duration = $event['duration_ms'] ?? null;
        if ($duration !== null && (!is_int($duration) || $duration < 0 || $duration > 600000)) throw new AnalyticsValidationException('invalid duration');
        if (!$internal && ($status !== null || $error !== null || $duration !== null)) throw new AnalyticsValidationException('internal field on public event');

        return [
            'schema_version' => self::SCHEMA_VERSION,
            'event_type' => $event['event_type'],
            'route' => $route,
            'build_id' => $event['build_id'],
            'device_class' => $device,
            'viewport_class' => $viewport,
            'status_class' => $status,
            'error_class' => $error,
            'duration_ms' => $duration,
            'source' => $internal ? 'server' : 'public',
        ];
    }

    /** @param array<string, mixed> $event */
    public function record(array $event): void
    {
        $occurredAt = $this->clock->now()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM);
        $route = (string)($event['route'] ?? '');
        $status = (string)($event['status_class'] ?? '');
        $error = (string)($event['error_class'] ?? '');
        $source = (string)($event['source'] ?? 'server');
        $this->pdo->beginTransaction();
        try {
            $insert = $this->pdo->prepare('INSERT INTO raw_events (schema_version,event_type,occurred_at,route,build_id,device_class,viewport_class,status_class,error_class,duration_ms,source) VALUES (:schema_version,:event_type,:occurred_at,:route,:build_id,:device_class,:viewport_class,:status_class,:error_class,:duration_ms,:source)');
            $insert->execute([
                'schema_version' => self::SCHEMA_VERSION,
                'event_type' => $event['event_type'],
                'occurred_at' => $occurredAt,
                'route' => $route,
                'build_id' => $event['build_id'],
                'device_class' => $event['device_class'] ?? 'unknown',
                'viewport_class' => $event['viewport_class'] ?? 'unknown',
                'status_class' => $status,
                'error_class' => $error,
                'duration_ms' => $event['duration_ms'] ?? null,
                'source' => $source,
            ]);
            $day = substr($occurredAt, 0, 10);
            $aggregate = $this->pdo->prepare('INSERT INTO daily_aggregates (day,event_type,route,status_class,error_class,source,event_count,duration_sum_ms,duration_count) VALUES (:day,:event_type,:route,:status_class,:error_class,:source,1,:duration_sum_ms,:duration_count) ON CONFLICT(day,event_type,route,status_class,error_class,source) DO UPDATE SET event_count = event_count + 1, duration_sum_ms = duration_sum_ms + excluded.duration_sum_ms, duration_count = duration_count + excluded.duration_count');
            $hasDuration = $event['duration_ms'] !== null;
            $aggregate->execute([
                'day' => $day,
                'event_type' => $event['event_type'],
                'route' => $route,
                'status_class' => $status,
                'error_class' => $error,
                'source' => $source,
                'duration_sum_ms' => $hasDuration ? $event['duration_ms'] : 0,
                'duration_count' => $hasDuration ? 1 : 0,
            ]);
            $this->pdo->commit();
        } catch (\Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }
    }

    /** @param array<string, mixed> $fields */
    public function recordInternal(string $eventType, array $fields = []): void
    {
        $event = self::normalizeEvent(array_merge([
            'schema_version' => self::SCHEMA_VERSION,
            'event_type' => $eventType,
            'route' => 'landing',
            'build_id' => 'server',
            'device_class' => 'unknown',
            'viewport_class' => 'unknown',
        ], $fields), true);
        $this->record($event);
    }

    /** @return array{raw_deleted:int,aggregate_deleted:int,audit_deleted:int} */
    public function cleanup(): array
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));
        $this->pdo->beginTransaction();
        try {
            $raw = $this->pdo->prepare('DELETE FROM raw_events WHERE occurred_at < :cutoff');
            $raw->execute(['cutoff' => $now->modify('-' . self::RAW_RETENTION_DAYS . ' days')->format(DateTimeInterface::ATOM)]);
            $aggregate = $this->pdo->prepare('DELETE FROM daily_aggregates WHERE day < :cutoff');
            $aggregate->execute(['cutoff' => $now->modify('-' . self::AGGREGATE_RETENTION_DAYS . ' days')->format('Y-m-d')]);
            $audit = $this->pdo->prepare('DELETE FROM auth_audit WHERE occurred_at < :cutoff');
            $audit->execute(['cutoff' => $now->modify('-' . self::AUTH_AUDIT_RETENTION_DAYS . ' days')->format(DateTimeInterface::ATOM)]);
            $this->pdo->prepare('DELETE FROM auth_tokens WHERE expires_at < :now OR consumed_at < :cutoff')->execute([
                'now' => $now->format(DateTimeInterface::ATOM),
                'cutoff' => $now->modify('-' . self::AUTH_AUDIT_RETENTION_DAYS . ' days')->format(DateTimeInterface::ATOM),
            ]);
            $this->pdo->prepare('DELETE FROM auth_sessions WHERE expires_at < :now')->execute(['now' => $now->format(DateTimeInterface::ATOM)]);
            $result = ['raw_deleted' => $raw->rowCount(), 'aggregate_deleted' => $aggregate->rowCount(), 'audit_deleted' => $audit->rowCount()];
            $this->pdo->commit();
            return $result;
        } catch (\Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }
    }

    public function createMagicToken(string $tokenHash, DateTimeImmutable $expiresAt): void
    {
        $statement = $this->pdo->prepare('INSERT INTO auth_tokens (token_hash,created_at,expires_at,consumed_at) VALUES (:hash,:created,:expires,NULL)');
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM);
        $statement->execute(['hash' => $tokenHash, 'created' => $now, 'expires' => $expiresAt->format(DateTimeInterface::ATOM)]);
    }

    public function consumeMagicToken(string $tokenHash): bool
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM);
        $statement = $this->pdo->prepare('UPDATE auth_tokens SET consumed_at = :now WHERE token_hash = :hash AND consumed_at IS NULL AND expires_at > :now');
        $statement->execute(['hash' => $tokenHash, 'now' => $now]);
        return $statement->rowCount() === 1;
    }

    public function createSession(string $sessionHash, DateTimeImmutable $expiresAt): void
    {
        $statement = $this->pdo->prepare('INSERT INTO auth_sessions (session_hash,created_at,expires_at) VALUES (:hash,:created,:expires)');
        $statement->execute(['hash' => $sessionHash, 'created' => $this->clock->now()->format(DateTimeInterface::ATOM), 'expires' => $expiresAt->format(DateTimeInterface::ATOM)]);
    }

    public function hasValidSession(string $sessionHash): bool
    {
        $statement = $this->pdo->prepare('SELECT 1 FROM auth_sessions WHERE session_hash = :hash AND expires_at > :now LIMIT 1');
        $statement->execute(['hash' => $sessionHash, 'now' => $this->clock->now()->format(DateTimeInterface::ATOM)]);
        return $statement->fetchColumn() !== false;
    }

    public function revokeSession(string $sessionHash): void
    {
        $this->pdo->prepare('DELETE FROM auth_sessions WHERE session_hash = :hash')->execute(['hash' => $sessionHash]);
    }

    public function deleteMagicToken(string $tokenHash): void
    {
        $this->pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :hash')->execute(['hash' => $tokenHash]);
    }

    public function recordAuthAudit(string $result): void
    {
        if (!in_array($result, ['requested', 'verified', 'expired', 'replayed', 'rate_limited', 'logged_out'], true)) throw new AnalyticsValidationException('invalid auth audit result');
        $this->pdo->prepare('INSERT INTO auth_audit (occurred_at,result_class) VALUES (:occurred_at,:result_class)')->execute([
            'occurred_at' => $this->clock->now()->format(DateTimeInterface::ATOM),
            'result_class' => $result,
        ]);
    }

    /** @return array<string, mixed> */
    public function summary(int $days = 30): array
    {
        $days = max(1, min(30, $days));
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));
        $from = $now->modify('-' . $days . ' days')->format(DateTimeInterface::ATOM);
        $counts = array_fill_keys(array_merge(self::PUBLIC_EVENTS, self::INTERNAL_EVENTS), 0);
        $query = $this->pdo->prepare('SELECT event_type, SUM(event_count) AS total FROM daily_aggregates WHERE day >= :from GROUP BY event_type');
        $query->execute(['from' => substr($from, 0, 10)]);
        foreach ($query->fetchAll() as $row) if (array_key_exists($row['event_type'], $counts)) $counts[$row['event_type']] = (int)$row['total'];

        $timeseries = [];
        for ($offset = $days - 1; $offset >= 0; $offset--) {
            $day = $now->modify('-' . $offset . ' days')->format('Y-m-d');
            $series = ['day' => $day, 'page_loaded' => 0, 'cta_started' => 0, 'contact_mailto_clicked' => 0];
            $dayQuery = $this->pdo->prepare('SELECT event_type,status_class,SUM(event_count) AS total FROM daily_aggregates WHERE day = :day GROUP BY event_type,status_class');
            $dayQuery->execute(['day' => $day]);
            foreach ($dayQuery->fetchAll() as $row) {
                if (array_key_exists($row['event_type'], $series)) {
                    $series[$row['event_type']] += (int)$row['total'];
                }
            }
            $timeseries[] = $series;
        }

        $latencyQuery = $this->pdo->prepare("SELECT duration_ms FROM raw_events WHERE occurred_at >= :from AND event_type = 'api_request_result' AND duration_ms IS NOT NULL ORDER BY duration_ms ASC");
        $latencyQuery->execute(['from' => $from]);
        $latencies = array_map(static fn(array $row): int => (int)$row['duration_ms'], $latencyQuery->fetchAll());
        $lastQuery = $this->pdo->query('SELECT occurred_at FROM raw_events ORDER BY occurred_at DESC LIMIT 1');
        $lastEvent = $lastQuery->fetchColumn();
        $age = $lastEvent === false ? null : max(0, $now->getTimestamp() - (new DateTimeImmutable((string)$lastEvent))->getTimestamp());
        $freshnessState = $lastEvent === false ? 'unknown' : ($age !== null && $age > 86400 ? 'stale' : 'fresh');
        $status = $lastEvent === false ? 'unknown' : ($freshnessState === 'stale' ? 'degraded' : 'healthy');

        $errors = [];
        $errorQuery = $this->pdo->prepare("SELECT error_class,SUM(event_count) AS total FROM daily_aggregates WHERE day >= :from AND error_class <> '' GROUP BY error_class ORDER BY total DESC");
        $errorQuery->execute(['from' => substr($from, 0, 10)]);
        foreach ($errorQuery->fetchAll() as $row) $errors[] = ['error_class' => $row['error_class'], 'count' => (int)$row['total']];

        $deviceBreakdown = [];
        $deviceQuery = $this->pdo->prepare('SELECT device_class,COUNT(*) AS total FROM raw_events WHERE occurred_at >= :from GROUP BY device_class ORDER BY total DESC');
        $deviceQuery->execute(['from' => $from]);
        foreach ($deviceQuery->fetchAll() as $row) $deviceBreakdown[] = ['label' => $row['device_class'], 'count' => (int)$row['total']];
        $statusBreakdown = [];
        $statusQuery = $this->pdo->prepare("SELECT CASE WHEN status_class = '' THEN 'unknown' ELSE status_class END AS status_class,COUNT(*) AS total FROM raw_events WHERE occurred_at >= :from GROUP BY status_class ORDER BY total DESC");
        $statusQuery->execute(['from' => $from]);
        foreach ($statusQuery->fetchAll() as $row) $statusBreakdown[] = ['label' => $row['status_class'], 'count' => (int)$row['total']];

        $summary = [
            'schema_version' => self::SCHEMA_VERSION,
            'status' => $status,
            'generated_at' => $now->format(DateTimeInterface::ATOM),
            'window' => ['days' => $days, 'from' => $from, 'to' => $now->format(DateTimeInterface::ATOM), 'timezone' => 'UTC'],
            'freshness' => ['state' => $freshnessState, 'last_event_at' => $lastEvent === false ? null : $lastEvent, 'age_seconds' => $age],
            'kpis' => [
                'events' => array_sum($counts),
                'page_loaded' => $counts['page_loaded'],
                'cta_started' => $counts['cta_started'],
                'contact_mailto_clicked' => $counts['contact_mailto_clicked'],
            ],
            'funnel' => [
                ['event_type' => 'page_loaded', 'label' => 'Načtení stránky', 'count' => $counts['page_loaded']],
                ['event_type' => 'cta_started', 'label' => 'Začatý kontakt', 'count' => $counts['cta_started']],
                ['event_type' => 'contact_mailto_clicked', 'label' => 'E-mail CTA', 'count' => $counts['contact_mailto_clicked']],
            ],
            'timeseries' => $timeseries,
            'errors' => $errors,
            'breakdown' => ['device' => $deviceBreakdown, 'status' => $statusBreakdown],
            'latency' => ['sample_count' => count($latencies), 'p50_ms' => self::percentile($latencies, 0.50), 'p95_ms' => self::percentile($latencies, 0.95)],
            'recommendations' => [],
        ];
        $summary['recommendations'] = RecommendationEngine::fromSummary($summary);
        return $summary;
    }


    /** @param list<int> $values */
    private static function percentile(array $values, float $percentile): ?int
    {
        if ($values === []) return null;
        $index = max(0, min(count($values) - 1, (int)ceil(count($values) * $percentile) - 1));
        return $values[$index];
    }

    private function ensureSchema(): void
    {
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS raw_events (id INTEGER PRIMARY KEY AUTOINCREMENT, schema_version INTEGER NOT NULL, event_type TEXT NOT NULL, occurred_at TEXT NOT NULL, route TEXT NOT NULL, build_id TEXT NOT NULL, device_class TEXT NOT NULL, viewport_class TEXT NOT NULL, status_class TEXT NOT NULL DEFAULT "", error_class TEXT NOT NULL DEFAULT "", duration_ms INTEGER NULL, source TEXT NOT NULL)');
        $this->pdo->exec('CREATE INDEX IF NOT EXISTS raw_events_occurred_at ON raw_events (occurred_at)');
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS daily_aggregates (day TEXT NOT NULL, event_type TEXT NOT NULL, route TEXT NOT NULL, status_class TEXT NOT NULL, error_class TEXT NOT NULL, source TEXT NOT NULL, event_count INTEGER NOT NULL, duration_sum_ms INTEGER NOT NULL DEFAULT 0, duration_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day,event_type,route,status_class,error_class,source))');
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS auth_tokens (token_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, consumed_at TEXT NULL)');
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS auth_sessions (session_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)');
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS auth_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL, result_class TEXT NOT NULL)');
        $this->pdo->exec('CREATE INDEX IF NOT EXISTS auth_audit_occurred_at ON auth_audit (occurred_at)');
    }
}

final class AnalyticsRuntime
{
    /** @param array<string, mixed> $env
     *  @param array<string, mixed> $fields */
    public static function tryRecord(array $env, string $eventType, array $fields = []): void
    {
        try {
            $config = AnalyticsConfig::fromEnvironment($env);
            if (!$config->enabled) return;
            $store = AnalyticsStore::fromPath($config->databasePath);
            $store->recordInternal($eventType, array_merge(['build_id' => $config->buildId], $fields));
        } catch (\Throwable) {
            // Product delivery must never fail because optional analytics is unavailable.
        }
    }
}

final class RecommendationEngine
{
    /** @param array<string, mixed> $summary
     *  @return list<array<string, mixed>> */
    public static function fromSummary(array $summary): array
    {
        if (($summary['status'] ?? 'unknown') === 'unknown') {
            return [[
                'id' => 'data-availability', 'severity' => 'info', 'title' => 'Nejprve nasbírat provozní vzorek',
                'evidence' => 'V aktuálním okně nejsou dostupné žádné události.', 'threshold' => 'alespoň 5 událostí', 'sample_count' => 0,
                'confidence' => 0.0, 'window' => $summary['window'], 'next_step' => 'Ověřit aktivaci collect endpointu a znovu načíst dashboard po prvních událostech.',
            ]];
        }
        $recommendations = [];
        $kpis = $summary['kpis'];
        $latency = $summary['latency']['p95_ms'];
        if (is_int($latency) && $latency >= 2000 && (int)$summary['latency']['sample_count'] >= 5) {
            $recommendations[] = [
                'id' => 'api-latency', 'severity' => 'warning', 'title' => 'Prověřit vysokou p95 latenci API',
                'evidence' => sprintf('p95 latence je %d ms z %d měření.', $latency, $summary['latency']['sample_count']),
                'threshold' => 'p95 ≥ 2000 ms při vzorku ≥ 5', 'sample_count' => (int)$summary['latency']['sample_count'], 'confidence' => min(0.99, (int)$summary['latency']['sample_count'] / 20),
                'window' => $summary['window'], 'next_step' => 'Rozlišit serverovou, SMTP a síťovou část podle route/status/error evidence.',
            ];
        }
        if ($recommendations === []) {
            $recommendations[] = [
                'id' => 'no-threshold-breach', 'severity' => 'info', 'title' => 'Bez překročení sledovaných prahů',
                'evidence' => 'Dostupná data nepřekračují minimální prahy deterministického MVP.', 'threshold' => 'funnel < 70 % nebo p95 ≥ 2000 ms',
                'sample_count' => (int)$kpis['events'], 'confidence' => min(0.99, (int)$kpis['events'] / 20), 'window' => $summary['window'],
                'next_step' => 'Pokračovat ve sledování trendu; výsledek není důkazem příčiny ani úplného zdraví systému.',
            ];
        }
        return $recommendations;
    }
}

final class SmtpAnalyticsMailer implements AnalyticsMailer
{
    /** @param array<string, mixed> $env */
    public static function fromEnvironment(array $env): self
    {
        $required = static fn(string $name): string => isset($env[$name]) && trim((string)$env[$name]) !== '' ? trim((string)$env[$name]) : throw new AnalyticsConfigurationException('missing mail configuration');
        $transport = strtolower(trim((string)($env['MAIL_TRANSPORT'] ?? 'smtp')));
        $from = $required('SMTP_FROM');
        if (filter_var($from, FILTER_VALIDATE_EMAIL) === false) throw new AnalyticsConfigurationException('invalid mail configuration');
        if ($transport === 'php_mail') return new self('php_mail', '', 0, '', '', '', $from, 'l.hefner@mediamaker.cz');
        if ($transport !== 'smtp') throw new AnalyticsConfigurationException('invalid mail transport');
        $host = $required('SMTP_HOST');
        $portValue = $required('SMTP_PORT');
        $encryption = strtolower($required('SMTP_ENCRYPTION'));
        $user = $required('SMTP_USER');
        $password = $required('SMTP_PASSWORD');
        $port = filter_var($portValue, FILTER_VALIDATE_INT);
        $validHost = filter_var($host, FILTER_VALIDATE_IP) !== false || preg_match('/^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$/', $host) === 1;
        if (!$validHost || $port === false || $port < 1 || $port > 65535 || !in_array($encryption, ['starttls', 'ssl'], true)) throw new AnalyticsConfigurationException('invalid SMTP transport configuration');
        if (filter_var($user, FILTER_VALIDATE_EMAIL) === false) throw new AnalyticsConfigurationException('invalid mail configuration');
        return new self('smtp', $host, $port, $encryption, $user, $password, $from, 'l.hefner@mediamaker.cz');
    }

    public function __construct(private readonly string $transport, private readonly string $host, private readonly int $port, private readonly string $encryption, private readonly string $user, private readonly string $password, private readonly string $from, private readonly string $recipient) {}

    public function sendMagicLink(string $link, DateTimeImmutable $expiresAt): void
    {
        $subject = 'JolandAI — přístup k analytice';
        $body = "Jednorázový odkaz k analytice JolandAI:\n\n" . $link . "\n\nOdkaz platí do " . $expiresAt->format('Y-m-d H:i T') . " a po prvním použití se zneplatní. Pokud jste o něj nežádali, zprávu ignorujte.";
        if ($this->transport === 'php_mail') {
            if (!function_exists('mail')) throw new AnalyticsConfigurationException('PHP mail is unavailable');
            $headers = "From: {$this->from}\r\nContent-Type: text/plain; charset=UTF-8\r\n";
            if (!mail($this->recipient, $subject, $body, $headers, '-f' . $this->from)) throw new AnalyticsConfigurationException('analytics mail delivery failed');
            return;
        }
        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = $this->host;
        $mail->Port = $this->port;
        $mail->SMTPAuth = true;
        $mail->Username = $this->user;
        $mail->Password = $this->password;
        $mail->SMTPSecure = $this->encryption === 'ssl' ? PHPMailer::ENCRYPTION_SMTPS : PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Timeout = 15;
        $mail->getSMTPInstance()->Timelimit = 15;
        $mail->CharSet = 'UTF-8';
        $mail->setFrom($this->from);
        $mail->addAddress($this->recipient);
        $mail->Subject = $subject;
        $mail->isHTML(false);
        $mail->Body = $body;
        try {
            $mail->send();
        } catch (\Throwable $error) {
            throw new RuntimeException('analytics mail delivery failed', 0, $error);
        }
    }
}
