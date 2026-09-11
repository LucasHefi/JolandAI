<?php
declare(strict_types=1);

namespace Jolandai\Runtime;

final class RuntimeConfig
{
    /** @param list<string> $names
     *  @return array<string, mixed> */
    public static function load(array $names): array
    {
        $allowed = array_fill_keys($names, true);
        $values = [];
        $configPath = self::configPath();
        if ($configPath !== null && is_file($configPath)) {
            clearstatcache(true, $configPath);
            $permissions = fileperms($configPath);
            if ($permissions !== false && ($permissions & 0077) === 0) {
                $configured = require $configPath;
                if (is_array($configured)) {
                    foreach ($configured as $name => $value) {
                        if (is_string($name) && isset($allowed[$name])) $values[$name] = $value;
                    }
                }
            }
        }
        foreach ($_ENV as $name => $value) if (isset($allowed[$name])) $values[$name] = $value;
        foreach ($_SERVER as $name => $value) if (isset($allowed[$name])) $values[$name] = $value;
        foreach ($names as $name) {
            $value = getenv($name);
            if ($value !== false) $values[$name] = $value;
        }
        return $values;
    }

    public static function configPath(): ?string
    {
        $configured = trim((string)(getenv('JAI_RUNTIME_CONFIG_PATH') ?: ''));
        if ($configured !== '') return self::isPrivatePath($configured) ? $configured : null;
        $documentRoot = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
        if ($documentRoot === false) return null;
        $privateName = 'jolandai-private-' . substr(hash('sha256', $documentRoot), 0, 12);
        return dirname($documentRoot) . DIRECTORY_SEPARATOR . $privateName . DIRECTORY_SEPARATOR . 'config.php';
    }

    private static function isPrivatePath(string $path): bool
    {
        if (!str_starts_with($path, '/')) return false;
        $documentRoot = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
        if ($documentRoot === false) return true;
        $candidate = realpath($path) ?: $path;
        return $candidate !== $documentRoot && !str_starts_with($candidate, $documentRoot . DIRECTORY_SEPARATOR);
    }
}
