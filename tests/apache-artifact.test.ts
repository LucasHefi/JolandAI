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
    expect(rewrite).toContain('RewriteRule ^api/lead/?$ api/lead.php [END]');
    expect(rewrite).toContain('RewriteCond %{REQUEST_METHOD} POST');
    expect(rewrite).toContain('Content-Security-Policy');
    expect(rewrite).toContain('X-Content-Type-Options');

    for (const input of [
      'api/lead.php',
      'api/src/Lead.php',
      'api/.htaccess',
      'api/src/.htaccess',
      'vendor/autoload.php',
    ]) {
      expect(() => readFileSync(resolve(root, input))).not.toThrow();
    }

    const privacyPage = readFileSync(resolve(root, 'public/ochrana-osobnich-udaju/index.html'), 'utf8');
    expect(privacyPage).toContain('<h1>Ochrana osobních údajů</h1>');
    expect(privacyPage).toContain('l.hefner@mediamaker.cz');
    expect(privacyPage).not.toContain('WORKING DRAFT');
    expect(privacyPage).not.toContain('noindex');
  });
});
