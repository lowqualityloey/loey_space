var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => {
  __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  return value;
};

// 06-Resources/scripts/src/plugins/homepulse-loey-enhancer.ts
var homepulse_loey_enhancer_exports = {};
__export(homepulse_loey_enhancer_exports, {
  default: () => HomePulseLoeyEnhancerPlugin
});
module.exports = __toCommonJS(homepulse_loey_enhancer_exports);
var import_obsidian = require("obsidian");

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
function formatClock12h(date) {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0)
    hours = 12;
  return `${hours}:${minutes}:${seconds} ${period}`;
}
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
var HABITS_HEADING_RE = /^#{1,6}\s+.*habits?\b/i;
function normalizeHabitKey(rawText) {
  return rawText.trim().replace(/^[*_`]+|[*_`]+$/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}
function scanHabitsSection(content, onHabitLine) {
  const lines = content.split(/\r?\n/);
  let inFrontmatter = false;
  let fence = null;
  let inHabitsSection = false;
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
    const headingMatch = /^\s{0,3}(#{1,6}\s+.+?)\s*$/.exec(line);
    if (headingMatch) {
      inHabitsSection = HABITS_HEADING_RE.test(headingMatch[1]);
      continue;
    }
    if (inHabitsSection && /^---\s*$/.test(line)) {
      inHabitsSection = false;
      continue;
    }
    if (!inHabitsSection)
      continue;
    const taskMatch = /^([ \t]*[-*+]\s+\[)([ xX])(\][ \t]+(.+))$/.exec(line);
    if (!taskMatch)
      continue;
    const key = normalizeHabitKey(taskMatch[4]);
    if (key === "")
      continue;
    onHabitLine({
      lineIndex: i,
      prefix: taskMatch[1],
      checked: taskMatch[2].toLowerCase() === "x",
      suffix: taskMatch[3],
      key
    });
  }
}
function extractHabitsFromMarkdown(content) {
  const result = {};
  scanHabitsSection(content, ({ key, checked }) => {
    result[key] = checked;
  });
  return result;
}
function syncHabitsSectionInMarkdown(content, habitStates) {
  const normalizedTarget = /* @__PURE__ */ new Map();
  for (const [k, v] of Object.entries(habitStates)) {
    const key = normalizeHabitKey(k);
    if (key !== "")
      normalizedTarget.set(key, Boolean(v));
  }
  if (normalizedTarget.size === 0)
    return null;
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  let changed = false;
  scanHabitsSection(content, ({ lineIndex, prefix, checked, suffix, key }) => {
    const target = normalizedTarget.get(key);
    if (target === void 0 || target === checked)
      return;
    lines[lineIndex] = `${prefix}${target ? "x" : " "}${suffix}`;
    changed = true;
  });
  return changed ? lines.join(eol) : null;
}
function mergeDailyHabitsIntoCompletions(params) {
  const { habits, completions, dailyStates, todayIso } = params;
  const nextCompletions = { ...completions };
  let changed = false;
  for (const habit of habits) {
    const key = normalizeHabitKey(habit);
    if (key === "" || !Object.prototype.hasOwnProperty.call(dailyStates, key))
      continue;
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

// 06-Resources/scripts/src/plugins/homepulse-loey-enhancer.ts
var DEFAULT_SETTINGS = {
  enable12HourClock: true,
  enhanceOpenTasks: true,
  showBacklog: true,
  maxOpenTasks: 30,
  syncHabitsWithDailyNote: true
};
var BUCKET_LABELS = {
  in_progress: "IN PROGRESS",
  todo: "TO DO",
  backlog: "BACKLOG"
};
var PRIORITY_LABELS = {
  0: "P0",
  1: "P1",
  2: "P2",
  3: "P3"
};
function getLocalIsoDate(date = /* @__PURE__ */ new Date()) {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
var HomePulseLoeyEnhancerPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "settings", { ...DEFAULT_SETTINGS });
    __publicField(this, "bodyObserver", null);
    __publicField(this, "clockObservers", /* @__PURE__ */ new WeakSet());
    __publicField(this, "clockIntervalId", null);
    __publicField(this, "refreshTimerId", null);
    __publicField(this, "isRenderingTasks", false);
    __publicField(this, "selfDailyHabitWriteUntil", 0);
  }
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new HomePulseLoeyEnhancerSettingTab(this.app, this));
    this.registerEvent(
      this.app.workspace.on("layout-change", () => this.scheduleEnhancement())
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.scheduleEnhancement())
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        this.scheduleEnhancement(200);
        if (this.settings.syncHabitsWithDailyNote && file instanceof import_obsidian.TFile && Date.now() > this.selfDailyHabitWriteUntil && file.path === this.getTodayDailyNotePath()) {
          void this.syncDailyNoteHabitsToHomePulse(file);
        }
      })
    );
    this.registerEvent(this.app.vault.on("create", () => this.scheduleEnhancement(200)));
    this.registerEvent(this.app.vault.on("delete", () => this.scheduleEnhancement(200)));
    this.registerEvent(this.app.vault.on("rename", () => this.scheduleEnhancement(200)));
    this.registerDomEvent(document, "click", (ev) => {
      if (!this.settings.syncHabitsWithDailyNote)
        return;
      const target = ev.target;
      if (!target?.closest?.(".yh-view .yh-habit-today-check"))
        return;
      window.setTimeout(() => {
        void this.syncHomePulseHabitsToDailyNote();
      }, 80);
    });
    this.bodyObserver = new MutationObserver((mutations) => {
      if (this.isRenderingTasks)
        return;
      for (const m of mutations) {
        if (m.type === "childList") {
          for (const node of Array.from(m.addedNodes)) {
            if (node instanceof HTMLElement && (node.classList.contains("yh-view") || node.classList.contains("yh-widget-tasks") || node.classList.contains("yh-clock-block") || node.querySelector(".yh-view, .yh-widget-tasks, .yh-time"))) {
              this.scheduleEnhancement(50);
              return;
            }
          }
        }
      }
    });
    this.bodyObserver.observe(document.body, { childList: true, subtree: true });
    this.clockIntervalId = window.setInterval(() => {
      if (this.settings.enable12HourClock) {
        this.applyClock12h();
      }
    }, 1e3);
    this.app.workspace.onLayoutReady(() => {
      this.scheduleEnhancement(100);
      if (this.settings.syncHabitsWithDailyNote) {
        window.setTimeout(() => {
          void this.syncDailyNoteHabitsToHomePulse();
        }, 400);
      }
    });
  }
  onunload() {
    if (this.bodyObserver) {
      this.bodyObserver.disconnect();
      this.bodyObserver = null;
    }
    if (this.clockIntervalId !== null) {
      window.clearInterval(this.clockIntervalId);
      this.clockIntervalId = null;
    }
    if (this.refreshTimerId !== null) {
      window.clearTimeout(this.refreshTimerId);
      this.refreshTimerId = null;
    }
  }
  async loadSettings() {
    const saved = await this.loadData();
    this.settings = { ...DEFAULT_SETTINGS, ...saved || {} };
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.scheduleEnhancement(20);
  }
  getTodayDailyNotePath(todayIso = getLocalIsoDate()) {
    return `01-Daily/${todayIso.slice(0, 7)}/${todayIso}.md`;
  }
  getHomePulsePlugin() {
    const plugins = this.app.plugins?.plugins;
    return plugins?.homepulse ?? null;
  }
  readHabitStatesFromHomePulseOrDom(todayIso) {
    const states = {};
    const hp = this.getHomePulsePlugin();
    const widgets = hp?.data?.widgets;
    if (widgets) {
      for (const [id, widget] of Object.entries(widgets)) {
        if (!id.startsWith("habits") || !widget?.state)
          continue;
        const list = Array.isArray(widget.state.habits) ? widget.state.habits : [];
        const completions = widget.state.completions ?? {};
        for (const h of list) {
          states[h] = Boolean(completions[`${h}|${todayIso}`]);
        }
      }
    }
    if (Object.keys(states).length > 0)
      return states;
    document.querySelectorAll(".yh-view .yh-habit-today-check").forEach((btn) => {
      const label = btn.getAttribute("aria-label")?.trim();
      if (label) {
        states[label] = btn.getAttribute("aria-pressed") === "true";
      }
    });
    return states;
  }
  async syncHomePulseHabitsToDailyNote() {
    const todayIso = getLocalIsoDate();
    const dailyPath = this.getTodayDailyNotePath(todayIso);
    const abstract = this.app.vault.getAbstractFileByPath(dailyPath);
    if (!(abstract instanceof import_obsidian.TFile))
      return;
    const habitStates = this.readHabitStatesFromHomePulseOrDom(todayIso);
    if (Object.keys(habitStates).length === 0)
      return;
    this.selfDailyHabitWriteUntil = Date.now() + 1500;
    try {
      await this.app.vault.process(abstract, (raw) => {
        const updated = syncHabitsSectionInMarkdown(raw, habitStates);
        return updated ?? raw;
      });
    } catch (err) {
      new import_obsidian.Notice(`Habit sync to daily note failed: ${err.message}`);
    }
  }
  async syncDailyNoteHabitsToHomePulse(fileOverride) {
    const todayIso = getLocalIsoDate();
    const dailyFile = fileOverride ?? this.app.vault.getAbstractFileByPath(this.getTodayDailyNotePath(todayIso));
    if (!(dailyFile instanceof import_obsidian.TFile))
      return;
    const hp = this.getHomePulsePlugin();
    if (!hp?.data?.widgets || typeof hp.saveData !== "function")
      return;
    const content = await this.app.vault.read(dailyFile);
    const dailyStates = extractHabitsFromMarkdown(content);
    if (Object.keys(dailyStates).length === 0)
      return;
    let anyChanged = false;
    for (const [id, widget] of Object.entries(hp.data.widgets)) {
      if (!id.startsWith("habits") || !widget?.state || !Array.isArray(widget.state.habits)) {
        continue;
      }
      const { nextCompletions, changed } = mergeDailyHabitsIntoCompletions({
        habits: widget.state.habits,
        completions: widget.state.completions ?? {},
        dailyStates,
        todayIso
      });
      if (changed) {
        widget.state.completions = nextCompletions;
        anyChanged = true;
      }
    }
    if (anyChanged) {
      await hp.saveData(hp.data);
      hp.scheduleRefresh?.();
    }
  }
  scheduleEnhancement(delayMs = 80) {
    if (this.refreshTimerId !== null) {
      window.clearTimeout(this.refreshTimerId);
    }
    this.refreshTimerId = window.setTimeout(() => {
      this.refreshTimerId = null;
      if (this.settings.enable12HourClock) {
        this.applyClock12h();
      }
      if (this.settings.enhanceOpenTasks) {
        void this.enhanceOpenTasksWidgets();
      }
    }, delayMs);
  }
  applyClock12h() {
    const clockNodes = document.querySelectorAll(".yh-view .yh-clock-block .yh-time");
    const formatted = formatClock12h(/* @__PURE__ */ new Date());
    clockNodes.forEach((el) => {
      if (el.textContent !== formatted) {
        el.textContent = formatted;
      }
      if (!this.clockObservers.has(el)) {
        this.clockObservers.add(el);
        const obs = new MutationObserver(() => {
          if (!this.settings.enable12HourClock)
            return;
          const next = formatClock12h(/* @__PURE__ */ new Date());
          if (el.textContent !== next) {
            el.textContent = next;
          }
        });
        obs.observe(el, { childList: true, characterData: true, subtree: true });
      }
    });
  }
  async collectVaultTasks() {
    const files = this.app.vault.getMarkdownFiles();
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
      const content = await this.app.vault.cachedRead(file);
      const cache = this.app.metadataCache.getFileCache(file);
      const fmStatus = cache?.frontmatter?.status != null ? String(cache.frontmatter.status) : void 0;
      const extracted = extractOpenTasksFromMarkdown({
        path: file.path,
        name: file.basename,
        content,
        frontmatterStatus: fmStatus
      });
      candidates.push(...extracted);
    }
    return selectAndSortOpenTasks(candidates, {
      includeBacklog: this.settings.showBacklog,
      limit: this.settings.maxOpenTasks,
      latestDailyPath
    });
  }
  async enhanceOpenTasksWidgets() {
    const widgetBodies = document.querySelectorAll(
      ".yh-view .yh-widget-tasks .yh-card-body"
    );
    if (widgetBodies.length === 0)
      return;
    const tasks = await this.collectVaultTasks();
    this.isRenderingTasks = true;
    try {
      widgetBodies.forEach((body) => {
        body.empty();
        body.setAttribute("data-loey-enhanced", "true");
        if (tasks.length === 0) {
          const empty = body.createDiv({ cls: "yh-empty" });
          empty.createDiv({
            cls: "yh-empty-title",
            text: "No open tasks (In Progress / To Do)."
          });
          return;
        }
        const list = body.createDiv({ cls: "yh-task-list loey-enhanced-task-list" });
        for (const task of tasks) {
          const row = list.createDiv({ cls: `yh-task-row is-bucket-${task.bucket}` });
          const checkBtn = row.createEl("button", {
            cls: `yh-task-check ${task.status === "/" ? "is-in-progress" : ""}`,
            attr: {
              type: "button",
              "aria-label": "Mark task done",
              title: task.status === "/" ? "In Progress \u2014 click to complete" : "Mark done"
            }
          });
          const content = row.createDiv({ cls: "yh-task-content" });
          content.createDiv({ cls: "yh-task-text", text: task.text });
          const meta = content.createDiv({ cls: "loey-task-meta" });
          meta.createSpan({
            cls: `loey-task-bucket-badge is-${task.bucket}`,
            text: BUCKET_LABELS[task.bucket]
          });
          if (task.priorityRank < 4) {
            meta.createSpan({
              cls: `loey-task-priority-badge is-p${task.priorityRank}`,
              text: PRIORITY_LABELS[task.priorityRank]
            });
          }
          const fileBtn = meta.createEl("button", {
            cls: "yh-task-file",
            text: task.name,
            attr: { type: "button", title: `${task.path}:${task.line}` }
          });
          fileBtn.addEventListener("click", async (ev) => {
            ev.stopPropagation();
            const abstract = this.app.vault.getAbstractFileByPath(task.path);
            if (!(abstract instanceof import_obsidian.TFile)) {
              new import_obsidian.Notice(`Task file not found: ${task.path}`);
              return;
            }
            const leaf = this.app.workspace.getLeaf("tab");
            await leaf.openFile(abstract);
            const editor = leaf.view?.editor;
            if (editor) {
              const targetLine = Math.max(0, task.line - 1);
              if (targetLine < editor.lineCount()) {
                window.setTimeout(() => {
                  editor.setCursor({ line: targetLine, ch: 0 });
                  editor.scrollIntoView({ from: { line: targetLine, ch: 0 }, to: { line: targetLine, ch: 0 } }, true);
                }, 100);
              }
            }
          });
          checkBtn.addEventListener("click", async (ev) => {
            ev.stopPropagation();
            if (checkBtn.disabled)
              return;
            checkBtn.disabled = true;
            const abstract = this.app.vault.getAbstractFileByPath(task.path);
            if (!(abstract instanceof import_obsidian.TFile)) {
              new import_obsidian.Notice(`Task file not found: ${task.path}`);
              checkBtn.disabled = false;
              return;
            }
            try {
              let changed = false;
              await this.app.vault.process(abstract, (raw) => {
                const updated = toggleTaskLineInMarkdown(raw, task.line, getLocalIsoDate());
                if (updated === null)
                  return raw;
                changed = true;
                return updated;
              });
              if (changed) {
                new import_obsidian.Notice(`Completed: ${task.text}`);
                this.scheduleEnhancement(150);
              } else {
                checkBtn.disabled = false;
              }
            } catch (err) {
              new import_obsidian.Notice(`Failed to complete task: ${err.message}`);
              checkBtn.disabled = false;
            }
          });
        }
      });
    } finally {
      this.isRenderingTasks = false;
    }
  }
};
var HomePulseLoeyEnhancerSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    __publicField(this, "plugin");
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "HomePulse Loey Enhancer" });
    new import_obsidian.Setting(containerEl).setName("12-hour clock with AM/PM").setDesc("Format the HomePulse header clock as h:mm:ss AM/PM.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.enable12HourClock).onChange(async (value) => {
        this.plugin.settings.enable12HourClock = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Priority-sorted Open Tasks").setDesc("Sort Open Tasks as In Progress -> To Do -> Backlog, ranked by #priority/p0-p3.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.enhanceOpenTasks).onChange(async (value) => {
        this.plugin.settings.enhanceOpenTasks = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Include Backlog tasks").setDesc("Show Backlog items below In Progress and To Do.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.showBacklog).onChange(async (value) => {
        this.plugin.settings.showBacklog = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Max Open Tasks displayed").setDesc("Maximum number of tasks to render (0 = unlimited).").addText(
      (text) => text.setValue(String(this.plugin.settings.maxOpenTasks)).onChange(async (value) => {
        const parsed = Number.parseInt(value, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          this.plugin.settings.maxOpenTasks = parsed;
          await this.plugin.saveSettings();
        }
      })
    );
    new import_obsidian.Setting(containerEl).setName("Two-way Habits <-> Daily Note sync").setDesc("Sync HomePulse habit ticks with today\u2019s dated daily note (### \u{1F501} Habits).").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.syncHabitsWithDailyNote).onChange(async (value) => {
        this.plugin.settings.syncHabitsWithDailyNote = value;
        await this.plugin.saveSettings();
      })
    );
  }
};
