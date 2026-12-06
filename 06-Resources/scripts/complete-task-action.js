// 06-Resources/scripts/src/lib/task-view.ts
var PROMOTION_TAG = "#promote";
var CORE_SHIELD_KEYWORDS = ["habit", "backlog", "archive"];
var OPT_IN_SHIELD_KEYWORDS = [
  ...CORE_SHIELD_KEYWORDS,
  "syllabus",
  "reference",
  "auto-backlink",
  "module",
  "example"
];
var PROMOTION_REQUIRED_PREFIXES = ["04-Learning", "05-Personal"];
function requiresPromotion(path) {
  return PROMOTION_REQUIRED_PREFIXES.some((prefix) => path.startsWith(prefix));
}
var PROJECT_ROOT = "02-Projects/";
function isBoardCard(path) {
  return path.startsWith(PROJECT_ROOT) && / Kanban\.md$/i.test(path);
}
function isProjectHub(path) {
  return path.startsWith(PROJECT_ROOT) && !isBoardCard(path) && path.endsWith(".md");
}
var ACTIVE_LIFECYCLES = [
  "active",
  "in progress",
  "in-progress",
  "doing",
  "wip"
];
function normalizeLifecycle(value) {
  return String(value ?? "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}
function isLifecycleActive(value) {
  const normalized = normalizeLifecycle(value);
  if (normalized === "")
    return true;
  return ACTIVE_LIFECYCLES.includes(normalized);
}
var PRIORITY_TAG = /#priority\/[^\s]+/gi;
function isPromoted(task) {
  return (task.text ?? "").toLowerCase().includes(PROMOTION_TAG);
}
function taskIdentity(task) {
  return String(task.text ?? "").toLowerCase().replaceAll(PROMOTION_TAG, " ").replace(PRIORITY_TAG, " ").replace(/\[\[[^\]]+\]\]/g, " ").replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
}
function displayText(task) {
  return String(task.text ?? "").replaceAll(PROMOTION_TAG, " ").replace(/\s+/g, " ").trim();
}

// 06-Resources/scripts/src/lib/homepulse-enhancer.ts
var BUCKET_ORDER = {
  in_progress: 0,
  todo: 1,
  backlog: 2
};
var IN_PROGRESS_SECTIONS = /* @__PURE__ */ new Set([
  "in progress",
  "currently in progress",
  "doing",
  "wip",
  "review / test",
  "review",
  "test",
  "testing",
  "qa"
]);
var DONE_OR_ARCHIVE_SECTIONS = [
  "archive",
  "done",
  "recently completed",
  "completed tasks",
  "shipped"
];
var AGGREGATE_BOARD_PATHS = /* @__PURE__ */ new Set(["01-Daily/Tasks Kanban.md"]);
function parsePriorityRank(text) {
  if (/#priority\/(p0|critical)\b/i.test(text))
    return 0;
  if (/#priority\/(p1|high)\b/i.test(text))
    return 1;
  if (/#priority\/(p2|medium)\b/i.test(text))
    return 2;
  if (/#priority\/(p3|low)\b/i.test(text))
    return 3;
  return 4;
}
function isHeadingTaskText(text) {
  return /^#{1,6}\s+/.test(text.trim());
}
function normalizeSectionHeading(rawHeading) {
  return rawHeading.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}\s/]/gu, " ").replace(/\s+/g, " ").trim();
}
function isExcludedSection(path, section) {
  const lower = section.toLowerCase();
  if (lower === "")
    return false;
  if (DONE_OR_ARCHIVE_SECTIONS.some((kw) => lower.includes(kw))) {
    return true;
  }
  const baseKeywords = requiresPromotion(path) ? OPT_IN_SHIELD_KEYWORDS : CORE_SHIELD_KEYWORDS;
  return baseKeywords.some((kw) => kw !== "backlog" && lower.includes(kw));
}
function classifyTaskBucket(status, section) {
  const normalizedStatus = status.toLowerCase();
  if (normalizedStatus !== " " && normalizedStatus !== "/") {
    return "excluded";
  }
  const normalizedSection = normalizeSectionHeading(section);
  if (normalizedStatus === "/" || IN_PROGRESS_SECTIONS.has(normalizedSection)) {
    return "in_progress";
  }
  if (section.toLowerCase().includes("backlog")) {
    return "backlog";
  }
  return "todo";
}
function extractOpenTasksFromMarkdown(params) {
  const { path, name, content, frontmatterStatus } = params;
  if (AGGREGATE_BOARD_PATHS.has(path))
    return [];
  if (path.startsWith("02-Projects/")) {
    if (isProjectHub(path))
      return [];
    if (!isLifecycleActive(frontmatterStatus))
      return [];
  }
  const lines = content.split(/\r?\n/);
  const extracted = [];
  let inFrontmatter = false;
  let fence = null;
  let currentSection = "";
  let parentTaskIndent = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (/^---\s*$/.test(line))
        inFrontmatter = false;
      continue;
    }
    const fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence.marker && fenceMatch[1].length >= fence.length && fenceMatch[2].trim() === "") {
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
      if (line.trim() === "")
        parentTaskIndent = null;
      continue;
    }
    const indent = taskMatch[1].replace(/\t/g, "  ").length;
    const status = taskMatch[2];
    const rawText = taskMatch[3].trim();
    if (parentTaskIndent !== null && indent > parentTaskIndent) {
      continue;
    }
    parentTaskIndent = indent;
    if (isHeadingTaskText(rawText))
      continue;
    if (isExcludedSection(path, currentSection))
      continue;
    if (requiresPromotion(path) && !isPromoted({ text: rawText, path })) {
      continue;
    }
    const bucket = classifyTaskBucket(status, currentSection);
    if (bucket === "excluded")
      continue;
    const cleaned = displayText({ text: rawText, path });
    if (cleaned === "")
      continue;
    extracted.push({
      path,
      name,
      line: i + 1,
      text: cleaned,
      rawText,
      status: status === "/" ? "/" : " ",
      section: currentSection,
      bucket,
      priorityRank: parsePriorityRank(rawText),
      sourceWeight: path.startsWith("02-Projects/") ? 0 : 1
    });
  }
  return extracted;
}
function selectAndSortOpenTasks(tasks, options = {}) {
  const { includeBacklog = true, limit = 0, latestDailyPath } = options;
  const filtered = tasks.filter((task) => {
    if (!includeBacklog && task.bucket === "backlog")
      return false;
    if (latestDailyPath !== void 0 && task.path.startsWith("01-Daily/") && task.path !== latestDailyPath) {
      return false;
    }
    return true;
  });
  const sorted = [...filtered].sort((a, b) => {
    return BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket] || a.priorityRank - b.priorityRank || a.sourceWeight - b.sourceWeight || a.path.localeCompare(b.path) || a.line - b.line;
  });
  const seen = /* @__PURE__ */ new Set();
  const deduped = [];
  for (const task of sorted) {
    const key = taskIdentity({ text: task.rawText, path: task.path });
    if (key === "")
      continue;
    if (seen.has(key))
      continue;
    seen.add(key);
    deduped.push(task);
    if (limit > 0 && deduped.length >= limit)
      break;
  }
  return deduped;
}
function toggleTaskLineInMarkdown(content, lineNumber, todayIso) {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const idx = lineNumber - 1;
  if (idx < 0 || idx >= lines.length)
    return null;
  const current = lines[idx];
  const openMatch = /^([ \t]*[-*+]\s+\[)[ /](\][ \t]+.+)$/.exec(current);
  if (!openMatch)
    return null;
  let nextLine = `${openMatch[1]}x${openMatch[2]}`;
  if (!/✅\s*\d{4}-\d{2}-\d{2}/.test(nextLine)) {
    nextLine = `${nextLine} \u2705 ${todayIso}`;
  }
  lines[idx] = nextLine;
  return lines.join(eol);
}

// 06-Resources/scripts/src/complete-task-action.ts
var BUCKET_TAGS = {
  in_progress: "IN PROGRESS",
  todo: "TO DO",
  backlog: "BACKLOG"
};
function isTFile(file) {
  return Boolean(file && typeof file === "object" && "extension" in file && "path" in file);
}
function getLocalIsoDate(date = /* @__PURE__ */ new Date()) {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
async function collectCompletableTasks(app) {
  const files = app.vault.getMarkdownFiles();
  const todayIso = getLocalIsoDate();
  let latestDailyDate = "";
  let latestDailyPath = null;
  for (const file of files) {
    if (!file.path.startsWith("01-Daily/"))
      continue;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(file.basename);
    if (!match || match[1] > todayIso)
      continue;
    if (match[1] > latestDailyDate) {
      latestDailyDate = match[1];
      latestDailyPath = file.path;
    }
  }
  const candidates = [];
  for (const file of files) {
    if (!file.path.startsWith("02-Projects/") && file.path !== latestDailyPath && !file.path.startsWith("04-Learning/") && !file.path.startsWith("05-Personal/")) {
      continue;
    }
    const content = await app.vault.cachedRead(file);
    const cache = app.metadataCache.getFileCache(file);
    const fmStatus = cache?.frontmatter?.status != null ? String(cache.frontmatter.status) : void 0;
    candidates.push(
      ...extractOpenTasksFromMarkdown({
        path: file.path,
        name: file.basename,
        content,
        frontmatterStatus: fmStatus
      })
    );
  }
  return selectAndSortOpenTasks(candidates, {
    includeBacklog: true,
    limit: 0,
    latestDailyPath
  });
}
async function completeTaskAction(params) {
  const app = params?.app || (typeof window !== "undefined" ? window.app : globalThis.app);
  const NoticeCtor = typeof window !== "undefined" ? window.Notice : globalThis.Notice;
  const quickAddApi = params?.quickAddApi;
  if (!app) {
    console.error("\u274C complete-task-action must be run from Obsidian QuickAdd.");
    process.exitCode = 1;
    return;
  }
  const tasks = await collectCompletableTasks(app);
  if (tasks.length === 0) {
    if (NoticeCtor)
      new NoticeCtor("\u2139\uFE0F No open tasks found across active boards or daily notes.");
    return;
  }
  let selected = null;
  if (quickAddApi && typeof quickAddApi.suggester === "function") {
    const labels = tasks.map((task) => {
      const p = task.priorityRank < 4 ? ` [P${task.priorityRank}]` : "";
      return `[${BUCKET_TAGS[task.bucket]}]${p} ${task.text} (${task.name})`;
    });
    selected = await quickAddApi.suggester(labels, tasks) ?? null;
    if (!selected)
      return;
  } else {
    selected = tasks[0];
  }
  const target = app.vault.getAbstractFileByPath(selected.path);
  if (!isTFile(target)) {
    if (NoticeCtor)
      new NoticeCtor(`\u274C Task file not found: ${selected.path}`);
    return;
  }
  const todayIso = getLocalIsoDate();
  let updated = false;
  await app.vault.process(target, (raw) => {
    const next = toggleTaskLineInMarkdown(raw, selected.line, todayIso);
    if (next === null)
      return raw;
    updated = true;
    return next;
  });
  if (NoticeCtor) {
    if (updated) {
      new NoticeCtor(`\u2705 Completed: ${selected.text}`);
    } else {
      new NoticeCtor(`\u26A0\uFE0F Could not mark task completed on line ${selected.line} of ${selected.name}.`);
    }
  }
}
module.exports = Object.assign(completeTaskAction, { collectCompletableTasks });
