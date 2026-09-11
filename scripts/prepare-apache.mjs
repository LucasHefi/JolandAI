import { cp, mkdir, access, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const vendor = resolve(root, 'vendor');

try {
  await access(resolve(vendor, 'autoload.php'), constants.R_OK);
} catch {
  throw new Error(
    'Apache artifact preparation requires vendor/autoload.php. Run "composer install --no-dev --classmap-authoritative" first.',
  );
}

await mkdir(resolve(dist, 'api/src'), { recursive: true });
await mkdir(resolve(dist, 'installer'), { recursive: true });
await cp(resolve(root, 'api/analytics.php'), resolve(dist, 'api/analytics.php'));
await cp(resolve(root, 'api/src/Analytics.php'), resolve(dist, 'api/src/Analytics.php'));
await cp(resolve(root, 'api/src/RateLimit.php'), resolve(dist, 'api/src/RateLimit.php'));
await cp(resolve(root, 'api/src/RuntimeConfig.php'), resolve(dist, 'api/src/RuntimeConfig.php'));
await cp(resolve(root, 'api/.htaccess'), resolve(dist, 'api/.htaccess'));
await cp(resolve(root, 'api/src/.htaccess'), resolve(dist, 'api/src/.htaccess'));
await cp(resolve(root, 'installer/index.php'), resolve(dist, 'installer/index.php'));
await cp(resolve(root, 'installer/.htaccess'), resolve(dist, 'installer/.htaccess'));
await cp(resolve(root, 'installer/.installer-key.example'), resolve(dist, 'installer/.installer-key.example'));
await cp(resolve(root, 'PRODUCTION-SETUP.md'), resolve(dist, 'PRODUCTION-SETUP.md'));
await cp(resolve(root, 'production-config.example.env'), resolve(dist, 'production-config.example.env'));
await cp(vendor, resolve(dist, 'vendor'), { recursive: true });
await writeFile(
  resolve(dist, 'vendor/.htaccess'),
  "Require all denied\n",
  'utf8',
);
