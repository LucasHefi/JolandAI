import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

describe('Apache deployment artifact contract', () => {
  it('builds the self-contained PHP runtime after Vite', () => {
    const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    const script = packageJson.scripts?.['build:apache'];

    expect(script).toContain('vite build --mode apache');
    expect(script).toContain('scripts/prepare-apache.mjs');
    expect(script).toContain('scripts/verify-apache-artifact.mjs');

    const rewrite = readFileSync(resolve(root, 'public/.htaccess'), 'utf8');
    expect(rewrite).not.toContain('api/lead');
    expect(rewrite).toContain('RewriteRule ^api/analytics/collect/?$ api/analytics.php?action=collect');
    expect(rewrite).toContain('RewriteRule ^api/analytics/summary/?$ api/analytics.php?action=summary');
    expect(rewrite).toContain('Content-Security-Policy');
    expect(rewrite).toContain('X-Content-Type-Options');

    const installerRules = readFileSync(resolve(root, 'installer/.htaccess'), 'utf8');
    expect(installerRules).toContain('RewriteRule ^\\.installer-key(?:\\.example)?$ - [F,END]');
    const installer = readFileSync(resolve(root, 'installer/index.php'), 'utf8');
    expect(installer).toContain('MAIL_TRANSPORT');
    expect(installer).toContain('php_mail');

    for (const input of [
      'api/analytics.php',
      'api/src/Analytics.php',
      'api/src/RateLimit.php',
      'api/src/RuntimeConfig.php',
      'api/.htaccess',
      'api/src/.htaccess',
      'installer/index.php',
      'installer/.htaccess',
      'PRODUCTION-SETUP.md',
      'production-config.example.env',
      'vendor/autoload.php',
    ]) {
      expect(() => readFileSync(resolve(root, input))).not.toThrow();
    }

    for (const retired of ['api/lead.php', 'api/src/Lead.php', 'src/leadApi.ts']) {
      expect(() => readFileSync(resolve(root, retired))).toThrow();
    }

    const privacyPage = readFileSync(resolve(root, 'public/ochrana-osobnich-udaju/index.html'), 'utf8');
    expect(privacyPage).toContain('<h1>Ochrana osobních údajů</h1>');
    expect(privacyPage).toContain('l.hefner@mediamaker.cz');
    expect(privacyPage).not.toContain('WORKING DRAFT');
    expect(privacyPage).not.toContain('noindex');
  });
});
