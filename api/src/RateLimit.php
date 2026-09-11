<?php
declare(strict_types=1);

namespace Jolandai\Shared;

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
