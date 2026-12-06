import type { App, TFile } from 'obsidian';
import type { QuickAddParams } from './types';
import {
  ExtractedTask,
  extractOpenTasksFromMarkdown,
  selectAndSortOpenTasks,
  toggleTaskLineInMarkdown,
} from './lib/homepulse-enhancer';

const BUCKET_TAGS: Record<ExtractedTask['bucket'], string> = {
  in_progress: 'IN PROGRESS',
  todo: 'TO DO',
  backlog: 'BACKLOG',
};

function isTFile(file: unknown): file is TFile {
  return Boolean(file && typeof file === 'object' && 'extension' in file && 'path' in file);
}

function getLocalIsoDate(date = new Date()): string {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function collectCompletableTasks(app: App): Promise<ExtractedTask[]> {
  const files = app.vault.getMarkdownFiles();
  const todayIso = getLocalIsoDate();

  let latestDailyDate = '';
  let latestDailyPath: string | null = null;
  for (const file of files) {
    if (!file.path.startsWith('01-Daily/')) continue;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(file.basename);
    if (!match || match[1] > todayIso) continue;
    if (match[1] > latestDailyDate) {
      latestDailyDate = match[1];
      latestDailyPath = file.path;
    }
  }

  const candidates: ExtractedTask[] = [];
  for (const file of files) {
    if (
      !file.path.startsWith('02-Projects/') &&
      file.path !== latestDailyPath &&
      !file.path.startsWith('04-Learning/') &&
      !file.path.startsWith('05-Personal/')
    ) {
      continue;
    }
    const content = await app.vault.cachedRead(file);
    const cache = app.metadataCache.getFileCache(file);
    const fmStatus =
      cache?.frontmatter?.status != null ? String(cache.frontmatter.status) : undefined;
    candidates.push(
      ...extractOpenTasksFromMarkdown({
        path: file.path,
        name: file.basename,
        content,
        frontmatterStatus: fmStatus,
      })
    );
  }

  return selectAndSortOpenTasks(candidates, {
    includeBacklog: true,
    limit: 0,
    latestDailyPath,
  });
}

async function completeTaskAction(params?: QuickAddParams): Promise<void> {
  const app =
    params?.app ||
    (typeof window !== 'undefined' ? (window as any).app : (globalThis as any).app);
  const NoticeCtor =
    typeof window !== 'undefined' ? (window as any).Notice : (globalThis as any).Notice;
  const quickAddApi = params?.quickAddApi;

  if (!app) {
    console.error('❌ complete-task-action must be run from Obsidian QuickAdd.');
    process.exitCode = 1;
    return;
  }

  const tasks = await collectCompletableTasks(app);
  if (tasks.length === 0) {
    if (NoticeCtor) new NoticeCtor('ℹ️ No open tasks found across active boards or daily notes.');
    return;
  }

  let selected: ExtractedTask | null = null;
  if (quickAddApi && typeof quickAddApi.suggester === 'function') {
    const labels = tasks.map((task) => {
      const p = task.priorityRank < 4 ? ` [P${task.priorityRank}]` : '';
      return `[${BUCKET_TAGS[task.bucket]}]${p} ${task.text} (${task.name})`;
    });
    selected = (await quickAddApi.suggester(labels, tasks)) ?? null;
    if (!selected) return;
  } else {
    selected = tasks[0];
  }

  const target = app.vault.getAbstractFileByPath(selected.path);
  if (!isTFile(target)) {
    if (NoticeCtor) new NoticeCtor(`❌ Task file not found: ${selected.path}`);
    return;
  }

  const todayIso = getLocalIsoDate();
  let updated = false;
  await app.vault.process(target, (raw: string) => {
    const next = toggleTaskLineInMarkdown(raw, selected!.line, todayIso);
    if (next === null) return raw;
    updated = true;
    return next;
  });

  if (NoticeCtor) {
    if (updated) {
      new NoticeCtor(`✅ Completed: ${selected.text}`);
    } else {
      new NoticeCtor(`⚠️ Could not mark task completed on line ${selected.line} of ${selected.name}.`);
    }
  }
}

export = Object.assign(completeTaskAction, { collectCompletableTasks });
