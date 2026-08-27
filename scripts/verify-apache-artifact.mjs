import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

for (const requiredPath of [
  'index.html',
  '.htaccess',
  'api/lead.php',
  'api/src/Lead.php',
  'api/src/.htaccess',
  'vendor/autoload.php',
  'vendor/.htaccess',
  'ochrana-osobnich-udaju/index.html',
]) {
  await access(resolve(dist, requiredPath), constants.R_OK);
}

const index = await readFile(resolve(dist, 'index.html'), 'utf8');
if (!index.includes('<div id="root"></div>') || !index.includes('src="./assets/') || !index.includes('href="./assets/')) {
  throw new Error('Apache artifact index must contain the root mount and relative asset paths.');
}
if (/\b(?:src|href)="\/(?!\/)/.test(index) || index.includes('/home/') || index.includes('/tmp/')) {
  throw new Error('Apache artifact index contains an absolute or host-local path.');
}

const privacy = await readFile(resolve(dist, 'ochrana-osobnich-udaju/index.html'), 'utf8');
if (!privacy.includes('<h1>Ochrana osobních údajů</h1>')
  || /WORKING DRAFT|pracovní návrh|tento draft|před publikací/i.test(privacy)
  || privacy.includes('noindex')) {
  throw new Error('Apache artifact privacy page is missing or still marked as a draft.');
}

const rewrite = await readFile(resolve(dist, '.htaccess'), 'utf8');
for (const directive of ['RewriteRule ^api/lead/?$ api/lead.php [END]', 'Content-Security-Policy', 'X-Content-Type-Options']) {
  if (!rewrite.includes(directive)) throw new Error(`Apache artifact is missing ${directive}.`);
}

const assetFiles = await readdir(resolve(dist, 'assets'));
if (!assetFiles.some((file) => file.endsWith('.js')) || !assetFiles.some((file) => file.endsWith('.css'))) {
  throw new Error('Apache artifact is missing JavaScript or CSS assets.');
}
if (assetFiles.some((file) => file.endsWith('.map'))) {
  throw new Error('Apache artifact must not publish source maps.');
}

const javascript = (await Promise.all(
  assetFiles.filter((file) => file.endsWith('.js')).map((file) => readFile(resolve(dist, 'assets', file), 'utf8')),
)).join('\n');
if (!javascript.includes('./api/lead')) {
  throw new Error('Apache artifact must keep the lead endpoint relative for subdirectory deployment.');
}
