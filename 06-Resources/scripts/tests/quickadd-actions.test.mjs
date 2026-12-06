import test from 'node:test';
import assert from 'node:assert/strict';

import completeTaskAction from '../src/complete-task-action.ts';
import backupVaultAction from '../src/backup-vault-action.ts';

globalThis.window = globalThis;
const notices = [];
globalThis.Notice = class {
  constructor(msg) {
    this.message = msg;
    notices.push(msg);
  }
};

function makeMockApp(initialFiles, metadataByPath = {}, basePath = '/tmp/mock-vault') {
  const files = new Map(Object.entries(initialFiles));
  const fileObjs = new Map();
  for (const p of files.keys()) {
    const parts = p.split('/');
    const name = parts[parts.length - 1];
    fileObjs.set(p, {
      path: p,
      name,
      basename: name.replace(/\.md$/, ''),
      extension: 'md',
    });
  }

  return {
    files,
    app: {
      vault: {
        adapter: basePath ? { getBasePath: () => basePath } : {},
        getMarkdownFiles: () => Array.from(fileObjs.values()),
        getAbstractFileByPath: (p) => fileObjs.get(p) ?? null,
        cachedRead: async (f) => files.get(f.path),
        read: async (f) => files.get(f.path),
        process: async (f, fn) => {
          const next = fn(files.get(f.path));
          files.set(f.path, next);
          return next;
        },
      },
      metadataCache: {
        getFileCache: (f) => ({ frontmatter: metadataByPath[f.path] ?? {} }),
      },
    },
  };
}

test('BEHAVIOR-homepulse-002: completeTaskAction prompts sorted tasks and marks selected task done', async () => {
  notices.length = 0;
  const { app, files } = makeMockApp(
    {
      '01-Daily/2026-12/2026-12-06.md': '### ✅ Tasks\n- [ ] Daily task #priority/p1\n',
      '02-Projects/shelf/shelf Kanban.md': '## In Progress\n- [/] Ship feature #priority/p0\n',
    },
    {
      '02-Projects/shelf/shelf Kanban.md': { status: 'active' },
    }
  );

  let seenLabels = [];
  const quickAddApi = {
    suggester: async (labels, items) => {
      seenLabels = labels;
      return items[0]; // Select highest-priority In Progress item
    },
  };

  await completeTaskAction({ app, quickAddApi });

  assert.equal(seenLabels.length, 2);
  assert.match(seenLabels[0], /^\[IN PROGRESS\].*Ship feature/);
  assert.match(seenLabels[1], /^\[TO DO\].*Daily task/);
  assert.match(
    files.get('02-Projects/shelf/shelf Kanban.md'),
    /^- \[x\] Ship feature #priority\/p0 ✅ \d{4}-\d{2}-\d{2}$/m
  );
  assert.ok(notices.some((m) => m.includes('Completed:')));
});

test('BEHAVIOR-homepulse-002: backupVaultAction shows mobile-unsupported notice when desktop basePath is absent', async () => {
  notices.length = 0;
  const { app } = makeMockApp({}, {}, null);
  await backupVaultAction({ app });
  assert.ok(
    notices.some((m) => /desktop|CLI/i.test(m)),
    `Expected desktop/CLI guard notice, got: ${JSON.stringify(notices)}`
  );
});
