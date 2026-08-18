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

    const rewrite = readFileSync(resolve(root, 'public/.htaccess'), 'utf8');
    expect(rewrite).toContain('RewriteRule ^api/lead/?$ api/lead.php [END]');
    expect(rewrite).toContain('RewriteCond %{REQUEST_METHOD} POST');

    for (const input of [
      'api/lead.php',
      'api/src/Lead.php',
      'api/.htaccess',
      'api/src/.htaccess',
      'vendor/autoload.php',
    ]) {
      expect(() => readFileSync(resolve(root, input))).not.toThrow();
    }
  });
});
