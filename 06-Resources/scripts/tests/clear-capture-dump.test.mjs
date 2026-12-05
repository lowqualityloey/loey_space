// Quick Capture archives are filed by the calendar month the owner experienced,
// not by UTC. At 2026-12-01 02:00 NZDT (2026-11-30T13:00:00Z) the UTC slice
// named a November archive while every daily note said December.
import test from 'node:test';
import assert from 'node:assert/strict';
import clearCaptureDump from '../clear-capture-dump.js';

globalThis.window = globalThis;
globalThis.Notice = class {
  constructor(message) { this.message = message; }
};

const DUMP_PATH = '00-Inbox/quick-capture-dump.md';
const ARCHIVE_DIR = '00-Inbox/Archives';

function makeMockVault(initialFiles = {}) {
  const files = new Map(Object.entries(initialFiles));
  const folders = new Set();
  return {
    files,
    folders,
    app: {
      vault: {
        getAbstractFileByPath: (path) => (files.has(path)
          ? { path, extension: 'md' }
          : folders.has(path) ? { path } : null),
        read: async (file) => files.get(file.path),
        modify: async (file, content) => { files.set(file.path, content); },
        process: async (file, transform) => {
          const next = await transform(files.get(file.path));
          files.set(file.path, next);
          return next;
        },
        create: async (path, content) => {
          if (files.has(path)) throw new Error(`File already exists: ${path}`);
          files.set(path, content);
          return { path, extension: 'md' };
        },
        createFolder: async (path) => { folders.add(path); },
      },
    },
  };
}

test('Quick Capture archives under the Auckland calendar month at the UTC boundary', async () => {
  const initial = [
    '---',
    'updated: 2026-11-30',
    '---',
    '',
    '# 📥 Quick Capture Dump',
    '',
    '## Captured Notes',
    '',
    '### 📅 2026-11-30',
    '- boundary capture #ref',
    '',
  ].join('\n');
  const { app, files } = makeMockVault({ [DUMP_PATH]: initial });

  const RealDate = globalThis.Date;
  const instant = '2026-11-30T13:00:00Z';
  class FixedDate extends RealDate {
    constructor(...args) { super(...(args.length === 0 ? [instant] : args)); }
    static now() { return new RealDate(instant).getTime(); }
  }
  globalThis.Date = FixedDate;
  try {
    await clearCaptureDump({ app });
  } finally {
    globalThis.Date = RealDate;
  }

  const archivePath = `${ARCHIVE_DIR}/Quick Capture Archive 2026-12.md`;
  assert.ok(files.has(archivePath),
    `the archive must be ${archivePath}, got ${JSON.stringify([...files.keys()])}`);
  assert.ok(![...files.keys()].some((path) => path.includes('2026-11')),
    'the UTC month must not name a November archive');
  assert.match(files.get(archivePath), /boundary capture/, 'the capture must be in the December archive');
});
