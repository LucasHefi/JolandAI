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
await cp(resolve(root, 'api/lead.php'), resolve(dist, 'api/lead.php'));
await cp(resolve(root, 'api/src/Lead.php'), resolve(dist, 'api/src/Lead.php'));
await cp(resolve(root, 'api/.htaccess'), resolve(dist, 'api/.htaccess'));
await cp(resolve(root, 'api/src/.htaccess'), resolve(dist, 'api/src/.htaccess'));
await cp(vendor, resolve(dist, 'vendor'), { recursive: true });
await writeFile(
  resolve(dist, 'vendor/.htaccess'),
  "Require all denied\n",
  'utf8',
);
