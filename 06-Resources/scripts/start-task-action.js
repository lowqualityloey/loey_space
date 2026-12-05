var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// 06-Resources/scripts/src/start-task-action.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var import_child_process = require("child_process");

// 06-Resources/scripts/src/lib/github.ts
function normalizeLaneName(rawName) {
  const clean = rawName.replace(/^#+\s*/, "").replace(/^[✅❌➕📅⏳🛫🔁⏫🔼🔽⏬🆔⛔📦🔄📋🎯💡💻🚀✨⚠️]\s*/, "").trim().toLowerCase();
  if (clean.includes("backlog") || clean.includes("icebox"))
    return "backlog";
  if (clean.includes("to do") || clean.includes("todo") || clean.includes("to-do") || clean.includes("ready"))
    return "to do";
  if (clean.includes("in progress") || clean.includes("doing") || clean.includes("in-progress"))
    return "in progress";
  if (clean.includes("review") || clean.includes("test") || clean.includes("qa"))
    return "review / test";
  if (clean.includes("done") || clean.includes("completed") || clean.includes("archive"))
    return "done";
  return clean;
}
function parsePriorityTag(text) {
  const match = text.match(/#priority\/(p[0-3]|high|medium|low)/i);
  if (!match) {
    return { cleanText: text.trim(), priority: null };
  }
  const rawPriority = match[1].toLowerCase();
  let normalized = "P2";
  if (rawPriority === "p0" || rawPriority === "high")
    normalized = "P0";
  else if (rawPriority === "p1")
    normalized = "P1";
  else if (rawPriority === "p2" || rawPriority === "medium")
    normalized = "P2";
  else if (rawPriority === "p3" || rawPriority === "low")
    normalized = "P3";
  const cleanText = text.replace(/#priority\/(?:p[0-3]|high|medium|low)/gi, "").replace(/\s{2,}/g, " ").trim();
  return { cleanText, priority: normalized };
}
var LEADING_ISSUE_BADGE = /^[ \t]*(?:\[#(\d+)\]\((https?:\/\/[^\s)]+)\)|\[#(\d+)\]|#(\d+))(?=\s|$)/;
function parseIssueBadge(text) {
  const match = LEADING_ISSUE_BADGE.exec(text);
  if (!match)
    return { issueNumber: null, issueUrl: null };
  const issueNumber = Number(match[1] ?? match[3] ?? match[4]);
  return { issueNumber, issueUrl: match[2] ?? null };
}
function stripIssueBadge(text) {
  const match = LEADING_ISSUE_BADGE.exec(text);
  if (!match)
    return text.trim();
  return text.slice(match[0].length).replace(/^[ \t]/, "").trim();
}
function extractLocalKanbanTasks(content) {
  const lines = content.split("\n");
  const tasks = [];
  const sections = [];
  let currentSection = "";
  let inFrontmatter = false;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (i === 0 && trimmed === "---") {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === "---")
        inFrontmatter = false;
      continue;
    }
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence)
      continue;
    if (trimmed.startsWith("## ")) {
      currentSection = trimmed;
      if (!sections.includes(trimmed)) {
        sections.push(trimmed);
      }
      continue;
    }
    const taskMatch = line.match(/^-\s*\[([ xX/>\-?*!])\]\s+(.*)$/);
    if (taskMatch && currentSection) {
      const checkbox = taskMatch[1];
      const rawText = taskMatch[2].trim();
      const dateMatch = rawText.match(/✅\s*(\d{4}-\d{2}-\d{2})/);
      const completionDate = dateMatch ? dateMatch[1] : null;
      const { cleanText, priority } = parsePriorityTag(rawText.replace(/✅\s*\d{4}-\d{2}-\d{2}/, "").trim());
      const { issueNumber, issueUrl } = parseIssueBadge(rawText);
      tasks.push({
        title: stripIssueBadge(cleanText),
        issueNumber,
        issueUrl,
        priority,
        section: currentSection,
        checkbox,
        completionDate
      });
    }
  }
  return { tasks, sections };
}
function createBranchSlug(issueNumber, title, prefix = "feat") {
  const clean = title.toLowerCase().replace(/#priority\/[^\s]+/gi, "").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 35).replace(/^-|-$/g, "");
  return `${prefix}/issue-${issueNumber}-${clean || "task"}`;
}
function formatCardWithIssue(issueNumber, issueUrl, title, priority) {
  const prioritySuffix = priority ? ` #priority/${priority.toLowerCase()}` : "";
  const cleanTitle = title.replace(/#priority\/[^\s]+/gi, "").trim();
  return `- [/] [#${issueNumber}](${issueUrl}) ${cleanTitle}${prioritySuffix}`;
}
function selectPriorityLabel(labels, priority) {
  const normalized = priority.trim().toUpperCase();
  if (!/^P[0-3]$/.test(normalized))
    return null;
  if (labels.includes(normalized))
    return normalized;
  const fallback = normalized === "P0" || normalized === "P1" ? "priority: high" : normalized === "P2" ? "priority: medium" : "priority: low";
  return labels.includes(fallback) ? fallback : null;
}
function normalizeCardTitle(raw) {
  const withoutCompletion = raw.replace(/✅\s*\d{4}-\d{2}-\d{2}/g, "").trim();
  const { cleanText } = parsePriorityTag(withoutCompletion);
  return stripIssueBadge(cleanText).replace(/\s+/g, " ").trim().toLowerCase();
}
function isCardLine(line) {
  return /^-\s*\[[ xX/>\-?*!]\]\s+/.test(line);
}
function isCardChildLine(line) {
  return line.trim() !== "" && (/^[ \t]{2,}/.test(line) || /^\s*>\s?/.test(line));
}
function moveCardToInProgress(content, targetTaskTitle, updatedCardText, targetSection) {
  const lines = content.split("\n");
  const targetTitle = normalizeCardTitle(targetTaskTitle);
  const targetLane = targetSection ? normalizeLaneName(targetSection) : "";
  let currentSection = "";
  let matchIndex = -1;
  let childEnd = -1;
  const childLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s+/.test(line)) {
      currentSection = line;
    }
    if (!isCardLine(line)) {
      continue;
    }
    if (targetLane && normalizeLaneName(currentSection) !== targetLane) {
      continue;
    }
    const taskMatch = line.match(/^-\s*\[[ xX/>\-?*!]\]\s+(.*)$/);
    if (!taskMatch || normalizeCardTitle(taskMatch[1]) !== targetTitle) {
      continue;
    }
    matchIndex = i;
    childEnd = i + 1;
    while (childEnd < lines.length && isCardChildLine(lines[childEnd])) {
      childLines.push(lines[childEnd]);
      childEnd++;
    }
    break;
  }
  if (matchIndex === -1) {
    return { content, moved: false };
  }
  const remaining = lines.slice(0, matchIndex).concat(lines.slice(childEnd));
  const inProgressIdx = remaining.findIndex(
    (line) => /^##\s+/.test(line) && normalizeLaneName(line) === "in progress"
  );
  if (inProgressIdx !== -1) {
    remaining.splice(inProgressIdx + 1, 0, "", updatedCardText, ...childLines);
    return { content: remaining.join("\n"), moved: true };
  }
  const suffix = [
    "",
    "## In Progress",
    "",
    updatedCardText,
    ...childLines,
    ""
  ].join("\n");
  return { content: remaining.join("\n") + suffix, moved: true };
}

// 06-Resources/scripts/src/start-task-action.ts
function isTFile(file) {
  return Boolean(file && typeof file === "object" && "extension" in file && "path" in file);
}
function resolveVaultPath() {
  const fromCwd = process.cwd();
  if (fs.existsSync(path.join(fromCwd, "02-Projects")) || fs.existsSync(path.join(fromCwd, "06-Resources"))) {
    return fromCwd;
  }
  let current = __dirname;
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(current, "02-Projects")) || fs.existsSync(path.join(current, "06-Resources"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current)
      break;
    current = parent;
  }
  return process.cwd();
}
function readRepoLabels(owner, repo) {
  try {
    const output = (0, import_child_process.execFileSync)(
      "gh",
      ["label", "list", "--repo", `${owner}/${repo}`, "--json", "name"],
      { encoding: "utf8", timeout: 5e3 }
    );
    const parsed = JSON.parse(output);
    if (!Array.isArray(parsed))
      return [];
    return parsed.map((entry) => typeof entry === "string" ? entry : entry?.name).filter((name) => typeof name === "string" && name.length > 0);
  } catch {
    return [];
  }
}
async function startTaskAction(params) {
  const app = params?.app || (typeof window !== "undefined" ? window.app : globalThis.app);
  const Notice = typeof window !== "undefined" ? window.Notice : globalThis.Notice;
  const quickAddApi = params?.quickAddApi;
  if (!app) {
    runCli();
    return;
  }
  const activeFile = app.workspace.getActiveFile();
  if (!activeFile || !isTFile(activeFile)) {
    if (Notice)
      new Notice("\u26A0\uFE0F Please open a Kanban note (e.g. shelf Kanban.md)!");
    return;
  }
  const cache = app.metadataCache.getFileCache(activeFile);
  const fm = cache?.frontmatter;
  const owner = fm?.github_owner || "lowqualityloey";
  const repo = fm?.github_repo || activeFile.basename.replace(/Kanban/i, "").trim().toLowerCase().replace(/\s+/g, "-");
  const projectNumber = fm?.github_project_number ? Number(fm.github_project_number) : null;
  const content = await app.vault.read(activeFile);
  const { tasks } = extractLocalKanbanTasks(content);
  const openTasks = selectEligibleStartTasks(tasks);
  if (openTasks.length === 0) {
    if (Notice)
      new Notice('\u26A0\uFE0F No unlinked tasks found in "To Do" or "Backlog" lanes!');
    return;
  }
  let selectedTask = null;
  if (quickAddApi && typeof quickAddApi.suggester === "function") {
    const displayOptions = openTasks.map((t) => {
      const p = t.priority ? ` [${t.priority}]` : "";
      return `${t.section.replace(/^#+\s*/, "")}: ${t.title}${p}`;
    });
    const choice = await quickAddApi.suggester(displayOptions, displayOptions);
    if (!choice)
      return;
    const idx = displayOptions.indexOf(choice);
    selectedTask = openTasks[idx];
  } else {
    selectedTask = openTasks[0];
  }
  if (!selectedTask)
    return;
  if (Notice)
    new Notice(`\u{1F680} Creating GitHub Issue in ${owner}/${repo}...`, 4e3);
  const { cleanText, priority: parsedPriority } = parsePriorityTag(selectedTask.title);
  const priority = selectedTask.priority || parsedPriority;
  const repoLabels = priority ? readRepoLabels(owner, repo) : [];
  const issueLabel = priority ? selectPriorityLabel(repoLabels, priority) : null;
  let issueUrl = "";
  let issueNumber = 0;
  try {
    const createArgs = [
      "issue",
      "create",
      "--repo",
      `${owner}/${repo}`,
      "--title",
      cleanText,
      "--body",
      `Created from Obsidian Kanban note [[${activeFile.basename}]].`
    ];
    if (issueLabel) {
      createArgs.push("--label", issueLabel);
    }
    issueUrl = (0, import_child_process.execFileSync)("gh", createArgs, { encoding: "utf8", timeout: 15e3 }).trim();
    const match = issueUrl.match(/\/issues\/(\d+)/);
    if (match) {
      issueNumber = parseInt(match[1], 10);
    }
  } catch (err) {
    console.error("Failed to create GitHub issue:", err);
    if (Notice)
      new Notice(`\u274C GitHub issue creation failed: ${err?.message || err}`, 6e3);
    return;
  }
  if (!issueNumber) {
    if (Notice)
      new Notice(`\u274C Could not determine issue number from ${issueUrl}`, 6e3);
    return;
  }
  const branchName = createBranchSlug(issueNumber, cleanText);
  const updatedCard = formatCardWithIssue(issueNumber, issueUrl, cleanText, priority);
  let moved = false;
  try {
    await app.vault.process(activeFile, (current) => {
      const result = moveCardToInProgress(current, cleanText, updatedCard, selectedTask.section);
      moved = moved || result.moved;
      return result.content;
    });
  } catch (err) {
    console.error("Failed to update the Kanban board safely:", err);
    if (Notice) {
      new Notice(
        `\u26A0\uFE0F Issue #${issueNumber} was created, but the board could not be updated safely; the board was left unchanged.`,
        8e3
      );
    }
    return;
  }
  if (!moved) {
    if (Notice) {
      new Notice(
        `\u26A0\uFE0F Issue #${issueNumber} was created, but the card "${cleanText}" was not found; the board was left unchanged.`,
        8e3
      );
    }
    return;
  }
  if (Notice) {
    new Notice(
      `\u{1F389} Issue #${issueNumber} created!
\u{1F4CC} Moved card to "In Progress".
\u{1F33F} Branch: ${branchName}`,
      8e3
    );
  }
}
function isEligibleStartLane(section) {
  const lane = normalizeLaneName(section);
  return lane === "to do" || lane === "backlog";
}
function selectEligibleStartTasks(tasks) {
  return tasks.filter((t) => isEligibleStartLane(t.section) && t.issueNumber == null);
}
function resolveCliStartCandidate(tasks, query) {
  const q = query.trim().toLowerCase();
  if (!q)
    return { status: "not-found" };
  const matches = tasks.filter((t) => t.title.toLowerCase().includes(q));
  if (matches.length === 0)
    return { status: "not-found" };
  const eligible = matches.find((t) => isEligibleStartLane(t.section) && t.issueNumber == null);
  if (eligible)
    return { status: "eligible", task: eligible };
  const linked = matches.find((t) => t.issueNumber != null);
  if (linked)
    return { status: "already-linked", task: linked };
  return { status: "not-open", task: matches[0] };
}
function runCli() {
  const vaultRoot = resolveVaultPath();
  const args = process.argv.slice(2);
  console.log("\u{1F680} Start Task & Generate GitHub Issue (CLI Mode)...");
  console.log(`\u{1F4C2} Vault Root: ${vaultRoot}
`);
  const projectName = args[0];
  const taskQuery = args[1];
  if (!projectName || !taskQuery) {
    console.log('Usage: node start-task-action.js <project-name> "<task-title>"');
    console.log('Example: node start-task-action.js shelf "Build TanStack Router layouts"');
    process.exit(1);
  }
  const possiblePaths = [
    `02-Projects/${projectName}/${projectName} Kanban.md`,
    `02-Projects/${projectName}/Kanban.md`
  ];
  let targetPath = "";
  for (const p of possiblePaths) {
    if (fs.existsSync(path.join(vaultRoot, p))) {
      targetPath = p;
      break;
    }
  }
  if (!targetPath) {
    console.error(`\u274C Could not find Kanban note for project "${projectName}".`);
    process.exit(1);
  }
  const fullPath = path.join(vaultRoot, targetPath);
  const content = fs.readFileSync(fullPath, "utf8");
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm = fmMatch ? fmMatch[1] : "";
  const ownerMatch = fm.match(/^github_owner:\s*(.*)$/m);
  const repoMatch = fm.match(/^github_repo:\s*(.*)$/m);
  const owner = ownerMatch ? ownerMatch[1].trim() : "lowqualityloey";
  const repo = repoMatch ? repoMatch[1].trim() : projectName.toLowerCase();
  const { tasks } = extractLocalKanbanTasks(content);
  const resolution = resolveCliStartCandidate(tasks, taskQuery);
  if (resolution.status === "not-found") {
    console.error(`\u274C Task matching "${taskQuery}" not found in ${targetPath}.`);
    process.exit(1);
  }
  if (resolution.status === "already-linked") {
    const existing = resolution.task;
    const { cleanText: cleanText2 } = parsePriorityTag(existing.title);
    console.log(`\u2139\uFE0F Task "${cleanText2}" is already linked to Issue #${existing.issueNumber} (Lane: ${existing.section}).`);
    return;
  }
  if (resolution.status === "not-open") {
    const nonOpen = resolution.task;
    const { cleanText: cleanText2 } = parsePriorityTag(nonOpen.title);
    console.error(`\u274C Task "${cleanText2}" is in lane "${nonOpen.section}" (must be in "To Do" or "Backlog").`);
    process.exit(1);
  }
  const matchedTask = resolution.task;
  const { cleanText, priority: parsedPriority } = parsePriorityTag(matchedTask.title);
  const priority = parsedPriority || matchedTask.priority;
  console.log(`\u{1F4CB} Found Task: "${cleanText}" (Lane: ${matchedTask.section})`);
  console.log(`\u{1F680} Creating GitHub Issue in ${owner}/${repo}...`);
  let issueUrl = "";
  let issueNumber = 0;
  try {
    const createArgs = [
      "issue",
      "create",
      "--repo",
      `${owner}/${repo}`,
      "--title",
      cleanText,
      "--body",
      `Created from Obsidian Kanban note [[${path.basename(targetPath)}]].`
    ];
    if (priority) {
      createArgs.push("--label", priority);
    }
    issueUrl = (0, import_child_process.execFileSync)("gh", createArgs, { encoding: "utf8", timeout: 15e3 }).trim();
    const match = issueUrl.match(/\/issues\/(\d+)/);
    if (match) {
      issueNumber = parseInt(match[1], 10);
    }
  } catch (err) {
    console.error("\u274C Failed to create GitHub issue:", err?.message || err);
    process.exit(1);
  }
  if (!issueNumber) {
    console.error(`\u274C Could not determine issue number from "${issueUrl}". Board left unchanged.`);
    process.exit(1);
  }
  const branchName = createBranchSlug(issueNumber, cleanText);
  const updatedCard = formatCardWithIssue(issueNumber, issueUrl, cleanText, priority);
  const latestContent = fs.readFileSync(fullPath, "utf8");
  const moveResult = moveCardToInProgress(latestContent, cleanText, updatedCard, matchedTask.section);
  if (!moveResult.moved) {
    console.error(`\u274C Issue #${issueNumber} was created, but the card "${cleanText}" was not found in ${targetPath}; the board was left unchanged.`);
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(fullPath, moveResult.content, "utf8");
  console.log(`
\u{1F389} Success!`);
  console.log(`  \u{1F517} Issue:  ${issueUrl}`);
  console.log(`  \u{1F4CC} Status: Moved to "In Progress" in ${targetPath}`);
  console.log(`  \u{1F33F} Branch: ${branchName}`);
  console.log(`
To start coding on this branch, run:
  git checkout -b ${branchName}`);
}
if (require.main === module) {
  runCli();
}
module.exports = Object.assign(startTaskAction, {
  createBranchSlug,
  formatCardWithIssue,
  moveCardToInProgress,
  isEligibleStartLane,
  selectEligibleStartTasks,
  resolveCliStartCandidate
});
