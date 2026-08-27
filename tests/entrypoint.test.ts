import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('static entrypoint contract', () => {
  it('contains the React mount and module entrypoint', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<script type="module" src="./src/main.tsx"></script>');
    expect(html).not.toContain('href="/"');
  });
});
