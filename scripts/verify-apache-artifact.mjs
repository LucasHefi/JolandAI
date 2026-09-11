import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

for (const requiredPath of [
  'index.html',
  '.htaccess',
  'api/analytics.php',
  'api/src/Analytics.php',
  'api/src/RateLimit.php',
  'api/src/RuntimeConfig.php',
  'api/src/.htaccess',
  'vendor/autoload.php',
  'vendor/.htaccess',
  'ochrana-osobnich-udaju/index.html',
  'PRODUCTION-SETUP.md',
  'production-config.example.env',
  'installer/index.php',
  'installer/.htaccess',
  'installer/.installer-key.example',
]) {
  await access(resolve(dist, requiredPath), constants.R_OK);
}

for (const retiredPath of ['api/lead.php', 'api/src/Lead.php']) {
  try {
    await access(resolve(dist, retiredPath), constants.R_OK);
  } catch {
    continue;
  }
  throw new Error(`Apache artifact must not contain the retired public lead contract: ${retiredPath}.`);
}

const index = await readFile(resolve(dist, 'index.html'), 'utf8');
if (!index.includes('<div id="root"></div>') || !index.includes('src="./assets/') || !index.includes('href="./assets/')) {
  throw new Error('Apache artifact index must contain the root mount and relative asset paths.');
}
if (/\b(?:src|href)="\/[^/]/.test(index) || index.includes('/home/') || index.includes('/tmp/')) {
  throw new Error('Apache artifact index contains an absolute or host-local path.');
}

const privacy = await readFile(resolve(dist, 'ochrana-osobnich-udaju/index.html'), 'utf8');
if (!privacy.includes('<h1>Ochrana osobních údajů</h1>')
  || /WORKING DRAFT|pracovní návrh|tento draft|před publikací/i.test(privacy)
  || privacy.includes('noindex')) {
  throw new Error('Apache artifact privacy page is missing or still marked as a draft.');
}

const rewrite = await readFile(resolve(dist, '.htaccess'), 'utf8');
for (const directive of ['RewriteRule ^api/analytics/collect/?$ api/analytics.php?action=collect', 'RewriteRule ^api/analytics/summary/?$ api/analytics.php?action=summary', 'Content-Security-Policy', 'X-Content-Type-Options']) {
  if (!rewrite.includes(directive)) throw new Error(`Apache artifact is missing ${directive}.`);
}
if (rewrite.includes('api/lead')) {
  throw new Error('Apache artifact must not route the retired public lead contract.');
}

const setup = await readFile(resolve(dist, 'PRODUCTION-SETUP.md'), 'utf8');
if (!setup.includes('ANALYTICS_DB_PATH') || !setup.includes('production-config.example.env') || !setup.includes('Nenahrávejte celý repozitář')) {
  throw new Error('Apache artifact is missing the production setup instructions.');
}
const configExample = await readFile(resolve(dist, 'production-config.example.env'), 'utf8');
if (!configExample.includes('REPLACE_IN_HOSTING_RUNTIME') || !configExample.includes('MAIL_TRANSPORT=') || /SMTP_PASSWORD=(?!REPLACE_IN_HOSTING_RUNTIME$).+/m.test(configExample)) {
  throw new Error('Apache artifact config example must not contain a real SMTP password.');
}
const installer = await readFile(resolve(dist, 'installer/index.php'), 'utf8');
if (!installer.includes('JAI_INSTALLER_KEY') || !installer.includes('MAIL_TRANSPORT') || !installer.includes('php_mail') || !installer.includes('installer is locked') && !installer.includes('Instalátor je uzamčen')) {
  throw new Error('Apache artifact installer is missing its lock/key safety boundary.');
}
const installerKeyExample = await readFile(resolve(dist, 'installer/.installer-key.example'), 'utf8');
if (!installerKeyExample.includes('CHANGE-THIS') || installerKeyExample.trim().length < 20) {
  throw new Error('Apache artifact installer key example is missing its replacement marker.');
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
if (!javascript.includes('./api/analytics')) {
  throw new Error('Apache artifact must keep API endpoints relative for subdirectory deployment.');
}
if (javascript.includes('./api/lead')) {
  throw new Error('Apache artifact must not contain the retired public lead caller.');
}
