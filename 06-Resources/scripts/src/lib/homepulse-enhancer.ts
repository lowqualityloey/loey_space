/**
 * Pure domain logic for `homepulse-loey-enhancer`.
 *
 * Keeps 12-hour AM/PM clock formatting and priority-ordered Open Tasks
 * extraction/sorting independent of Obsidian's DOM/runtime so all behaviors
 * are deterministically unit tested.
 */

import {
  CORE_SHIELD_KEYWORDS,
  OPT_IN_SHIELD_KEYWORDS,
  displayText,
  isLifecycleActive,
  isProjectHub,
  isPromoted,
  requiresPromotion,
  taskIdentity,
} from './task-view';

export type TaskBucket = 'in_progress' | 'todo' | 'backlog';
export type PriorityRank = 0 | 1 | 2 | 3 | 4;

export interface ExtractedTask {
  path: string;
  name: string;
  line: number; // 1-based line index
  text: string;
  rawText: string;
  status: ' ' | '/';
  section: string;
  bucket: TaskBucket;
  priorityRank: PriorityRank;
  sourceWeight: number;
}

export interface SelectOpenTasksOptions {
  includeBacklog?: boolean;
  limit?: number;
  latestDailyPath?: string | null;
}

const BUCKET_ORDER: Record<TaskBucket, number> = {
  in_progress: 0,
  todo: 1,
  backlog: 2,
};

const IN_PROGRESS_SECTIONS = new Set([
  'in progress',
  'currently in progress',
  'doing',
  'wip',
  'review / test',
  'review',
  'test',
  'testing',
  'qa',
]);

const DONE_OR_ARCHIVE_SECTIONS = [
  'archive',
  'done',
  'recently completed',
  'completed tasks',
  'shipped',
];

const AGGREGATE_BOARD_PATHS = new Set(['01-Daily/Tasks Kanban.md']);

/** Format local time as 12-hour `h:mm:ss AM/PM`. */
export function formatClock12h(date: Date): string {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes}:${seconds} ${period}`;
}

/** Rank canonical `#priority/*` tags (0 = p0/critical ... 3 = p3/low, 4 = unranked). */
export function parsePriorityRank(text: string): PriorityRank {
  if (/#priority\/(p0|critical)\b/i.test(text)) return 0;
  if (/#priority\/(p1|high)\b/i.test(text)) return 1;
  if (/#priority\/(p2|medium)\b/i.test(text)) return 2;
  if (/#priority\/(p3|low)\b/i.test(text)) return 3;
  return 4;
}

/** True when a checkbox's text is actually a corrupted markdown heading (e.g. `#### 🎯 ...`). */
export function isHeadingTaskText(text: string): boolean {
  return /^#{1,6}\s+/.test(text.trim());
}

function normalizeSectionHeading(rawHeading: string): string {
  return rawHeading
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s/]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isExcludedSection(path: string, section: string): boolean {
  const lower = section.toLowerCase();
  if (lower === '') return false;

  if (DONE_OR_ARCHIVE_SECTIONS.some((kw) => lower.includes(kw))) {
    return true;
  }

  // Re-use TaskView shield keywords EXCEPT 'backlog', which is routed to its own bucket.
  const baseKeywords = requiresPromotion(path) ? OPT_IN_SHIELD_KEYWORDS : CORE_SHIELD_KEYWORDS;
  return baseKeywords.some((kw) => kw !== 'backlog' && lower.includes(kw));
}

export function classifyTaskBucket(
  status: string,
  section: string
): TaskBucket | 'excluded' {
  const normalizedStatus = status.toLowerCase();
  if (normalizedStatus !== ' ' && normalizedStatus !== '/') {
    return 'excluded';
  }

  const normalizedSection = normalizeSectionHeading(section);
  if (normalizedStatus === '/' || IN_PROGRESS_SECTIONS.has(normalizedSection)) {
    return 'in_progress';
  }
  if (section.toLowerCase().includes('backlog')) {
    return 'backlog';
  }
  return 'todo';
}

/**
 * Extract open top-level task commitments from a vault markdown file.
 */
export function extractOpenTasksFromMarkdown(params: {
  path: string;
  name: string;
  content: string;
  frontmatterStatus?: string;
}): ExtractedTask[] {
  const { path, name, content, frontmatterStatus } = params;

  if (AGGREGATE_BOARD_PATHS.has(path)) return [];
  if (path.startsWith('02-Projects/')) {
    if (isProjectHub(path)) return [];
    if (!isLifecycleActive(frontmatterStatus)) return [];
  }

  const lines = content.split(/\r?\n/);
  const extracted: ExtractedTask[] = [];

  let inFrontmatter = false;
  let fence: { marker: string; length: number } | null = null;
  let currentSection = '';
  let parentTaskIndent: number | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (/^---\s*$/.test(line)) inFrontmatter = false;
      continue;
    }

    const fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.marker &&
        fenceMatch[1].length >= fence.length &&
        fenceMatch[2].trim() === ''
      ) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = { marker: fenceMatch[1][0], length: fenceMatch[1].length };
      continue;
    }

    const headingMatch = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(line);
    if (headingMatch) {
      currentSection = headingMatch[1];
      parentTaskIndent = null;
      continue;
    }

    const taskMatch = /^([ \t]*)[-*+]\s+\[([ xX/>-])\][ \t]+(.+)$/.exec(line);
    if (!taskMatch) {
      if (line.trim() === '') parentTaskIndent = null;
      continue;
    }

    const indent = taskMatch[1].replace(/\t/g, '  ').length;
    const status = taskMatch[2];
    const rawText = taskMatch[3].trim();

    if (parentTaskIndent !== null && indent > parentTaskIndent) {
      // Nested subtask under an active parent card: keep parent as the unit of commitment.
      continue;
    }
    parentTaskIndent = indent;

    if (isHeadingTaskText(rawText)) continue;
    if (isExcludedSection(path, currentSection)) continue;

    if (requiresPromotion(path) && !isPromoted({ text: rawText, path })) {
      continue;
    }

    const bucket = classifyTaskBucket(status, currentSection);
    if (bucket === 'excluded') continue;

    const cleaned = displayText({ text: rawText, path });
    if (cleaned === '') continue;

    extracted.push({
      path,
      name,
      line: i + 1,
      text: cleaned,
      rawText,
      status: status === '/' ? '/' : ' ',
      section: currentSection,
      bucket,
      priorityRank: parsePriorityRank(rawText),
      sourceWeight: path.startsWith('02-Projects/') ? 0 : 1,
    });
  }

  return extracted;
}

/**
 * Filter, sort (`In Progress -> To Do -> Backlog`, then `#priority/p0-p3`),
 * and deduplicate open tasks across vault notes.
 */
export function selectAndSortOpenTasks(
  tasks: readonly ExtractedTask[],
  options: SelectOpenTasksOptions = {}
): ExtractedTask[] {
  const { includeBacklog = true, limit = 0, latestDailyPath } = options;

  const filtered = tasks.filter((task) => {
    if (!includeBacklog && task.bucket === 'backlog') return false;
    if (
      latestDailyPath !== undefined &&
      task.path.startsWith('01-Daily/') &&
      task.path !== latestDailyPath
    ) {
      return false;
    }
    return true;
  });

  // Sort before deduplication so `in_progress` wins over a stale mirrored `todo`.
  const sorted = [...filtered].sort((a, b) => {
    return (
      BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket] ||
      a.priorityRank - b.priorityRank ||
      a.sourceWeight - b.sourceWeight ||
      a.path.localeCompare(b.path) ||
      a.line - b.line
    );
  });

  const seen = new Set<string>();
  const deduped: ExtractedTask[] = [];
  for (const task of sorted) {
    const key = taskIdentity({ text: task.rawText, path: task.path });
    if (key === '') continue;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(task);
    if (limit > 0 && deduped.length >= limit) break;
  }

  return deduped;
}

/** Mark an open task line `[ ]` or `[/]` at 1-based `lineNumber` as `[x]` with `✅ YYYY-MM-DD`. */
export function toggleTaskLineInMarkdown(
  content: string,
  lineNumber: number,
  todayIso: string
): string | null {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const idx = lineNumber - 1;
  if (idx < 0 || idx >= lines.length) return null;

  const current = lines[idx];
  const openMatch = /^([ \t]*[-*+]\s+\[)[ /](\][ \t]+.+)$/.exec(current);
  if (!openMatch) return null;

  let nextLine = `${openMatch[1]}x${openMatch[2]}`;
  if (!/✅\s*\d{4}-\d{2}-\d{2}/.test(nextLine)) {
    nextLine = `${nextLine} ✅ ${todayIso}`;
  }
  lines[idx] = nextLine;
  return lines.join(eol);
}

const HABITS_HEADING_RE = /^#{1,6}\s+.*habits?\b/i;

/** Normalize a habit name for case- and emphasis-insensitive matching. */
export function normalizeHabitKey(rawText: string): string {
  return rawText
    .trim()
    .replace(/^[*_`]+|[*_`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function scanHabitsSection<T>(
  content: string,
  onHabitLine: (info: {
    lineIndex: number;
    prefix: string;
    checked: boolean;
    suffix: string;
    key: string;
  }) => T | void
): void {
  const lines = content.split(/\r?\n/);
  let inFrontmatter = false;
  let fence: { marker: string; length: number } | null = null;
  let inHabitsSection = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (/^---\s*$/.test(line)) inFrontmatter = false;
      continue;
    }

    const fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.marker &&
        fenceMatch[1].length >= fence.length &&
        fenceMatch[2].trim() === ''
      ) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = { marker: fenceMatch[1][0], length: fenceMatch[1].length };
      continue;
    }

    const headingMatch = /^\s{0,3}(#{1,6}\s+.+?)\s*$/.exec(line);
    if (headingMatch) {
      inHabitsSection = HABITS_HEADING_RE.test(headingMatch[1]);
      continue;
    }

    if (inHabitsSection && /^---\s*$/.test(line)) {
      inHabitsSection = false;
      continue;
    }

    if (!inHabitsSection) continue;

    const taskMatch = /^([ \t]*[-*+]\s+\[)([ xX])(\][ \t]+(.+))$/.exec(line);
    if (!taskMatch) continue;

    const key = normalizeHabitKey(taskMatch[4]);
    if (key === '') continue;

    onHabitLine({
      lineIndex: i,
      prefix: taskMatch[1],
      checked: taskMatch[2].toLowerCase() === 'x',
      suffix: taskMatch[3],
      key,
    });
  }
}

/** Extract `{ normalizedHabitName: checked }` strictly under the Habits heading. */
export function extractHabitsFromMarkdown(content: string): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  scanHabitsSection(content, ({ key, checked }) => {
    result[key] = checked;
  });
  return result;
}

/**
 * Sync habit checkbox states strictly inside the Habits section of a daily note.
 * Returns updated markdown if any line changed, or `null` when already in sync.
 */
export function syncHabitsSectionInMarkdown(
  content: string,
  habitStates: Record<string, boolean>
): string | null {
  const normalizedTarget = new Map<string, boolean>();
  for (const [k, v] of Object.entries(habitStates)) {
    const key = normalizeHabitKey(k);
    if (key !== '') normalizedTarget.set(key, Boolean(v));
  }
  if (normalizedTarget.size === 0) return null;

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  let changed = false;

  scanHabitsSection(content, ({ lineIndex, prefix, checked, suffix, key }) => {
    const target = normalizedTarget.get(key);
    if (target === undefined || target === checked) return;
    lines[lineIndex] = `${prefix}${target ? 'x' : ' '}${suffix}`;
    changed = true;
  });

  return changed ? lines.join(eol) : null;
}

/**
 * Merge today's parsed daily-note habit states into a HomePulse habits widget's
 * completion map without touching completions from other dates.
 */
export function mergeDailyHabitsIntoCompletions(params: {
  habits: readonly string[];
  completions: Record<string, boolean>;
  dailyStates: Record<string, boolean>;
  todayIso: string;
}): { nextCompletions: Record<string, boolean>; changed: boolean } {
  const { habits, completions, dailyStates, todayIso } = params;
  const nextCompletions: Record<string, boolean> = { ...completions };
  let changed = false;

  for (const habit of habits) {
    const key = normalizeHabitKey(habit);
    if (key === '' || !Object.prototype.hasOwnProperty.call(dailyStates, key)) continue;

    const compKey = `${habit}|${todayIso}`;
    const shouldCheck = Boolean(dailyStates[key]);
    const wasChecked = Boolean(nextCompletions[compKey]);
    if (shouldCheck && !wasChecked) {
      nextCompletions[compKey] = true;
      changed = true;
    } else if (!shouldCheck && Object.prototype.hasOwnProperty.call(nextCompletions, compKey)) {
      delete nextCompletions[compKey];
      changed = true;
    }
  }

  return { nextCompletions, changed };
}
