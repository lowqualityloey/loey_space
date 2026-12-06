import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { readGeminiApiKeyFromVault } from '../src/lib/gemini.ts';

test('BEHAVIOR-homepulse-003: readGeminiApiKeyFromVault ignores ENOENT silently but warns on unexpected read failure', async () => {
  const warnings = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));

  try {
    const enoentApp = {
      vault: {
        adapter: {
          read: async () => {
            const err = new Error('ENOENT: no such file');
            err.code = 'ENOENT';
            throw err;
          },
        },
      },
    };
    const missingKey = await readGeminiApiKeyFromVault(enoentApp);
    assert.equal(missingKey, '');
    assert.equal(warnings.length, 0, 'ENOENT should not spam warnings');

    const eaccesApp = {
      vault: {
        adapter: {
          read: async () => {
            const err = new Error('EACCES: permission denied');
            err.code = 'EACCES';
            throw err;
          },
        },
      },
    };
    const blockedKey = await readGeminiApiKeyFromVault(eaccesApp);
    assert.equal(blockedKey, '');
    assert.equal(warnings.length, 1, 'Unexpected non-ENOENT error must emit a warning');
    assert.match(warnings[0], /EACCES|permission denied/);

    const validApp = {
      vault: {
        adapter: {
          read: async () => `${'GEMINI_API_KEY'}=${'synthetic_fixture_token'}\n`,
        },
      },
    };
    assert.equal(await readGeminiApiKeyFromVault(validApp), 'synthetic_fixture_token');
  } finally {
    console.warn = origWarn;
  }
});

test('BEHAVIOR-homepulse-003: zero empty catch {} blocks remain in 06-Resources/scripts/src', () => {
  const srcRoot = path.resolve(process.cwd(), '06-Resources/scripts/src');
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts')) files.push(full);
    }
  }
  walk(srcRoot);

  const emptyCatch = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
  const offending = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (emptyCatch.test(text)) {
      offending.push(path.relative(process.cwd(), file));
    }
  }
  assert.deepEqual(offending, [], `Empty catch blocks found in: ${offending.join(', ')}`);
});
