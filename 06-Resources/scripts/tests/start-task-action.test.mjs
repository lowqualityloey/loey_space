import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import startTaskAction from "../src/start-task-action.ts";
import { formatCardWithIssue, selectPriorityLabel } from "../src/lib/github.ts";

const ISSUE_URL = "https://github.com/acme/demo/issues/42";

function makeGh(t, { labels = [], failLabels = false, issueUrl = ISSUE_URL } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "start-task-gh-"));
  const record = path.join(dir, "calls.jsonl");
  const script = path.join(dir, "gh");
  const body = [
    `#!${process.execPath}`,
    'const fs = require("fs");',
    'const args = process.argv.slice(2);',
    `fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify(args) + "\\n");`,
    'if (args[0] === "label" && args[1] === "list") {',
    failLabels ? '  process.stderr.write("label list failed\\n"); process.exit(1);' : `  process.stdout.write(JSON.stringify(${JSON.stringify(labels.map((name) => ({ name })))})); process.exit(0);`,
    "}",
    'if (args[0] === "issue" && args[1] === "create") {',
    `  process.stdout.write(${JSON.stringify(issueUrl + "\\n")}); process.exit(0);`,
    "}",
    "process.exit(1);",
    "",
  ].join("\n");
  fs.writeFileSync(script, body);
  fs.chmodSync(script, 0o755);

  const oldPath = process.env.PATH;
  process.env.PATH = `${dir}:${oldPath || ""}`;
  t.after(() => {
    process.env.PATH = oldPath;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  return {
    calls() {
      if (!fs.existsSync(record)) return [];
      return fs.readFileSync(record, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    },
  };
}

function makeApp(board, { latestBoard = null, processThrows = false, callTwice = false } = {}) {
  let modified = "";
  let processed = "";
  let modifyCalls = 0;
  let processCalls = 0;
  const notices = [];
  const file = { extension: "md", path: "02-Projects/demo/demo Kanban.md", basename: "demo Kanban" };
  const app = {
    workspace: { getActiveFile: () => file },
    metadataCache: {
      getFileCache: () => ({ frontmatter: { github_owner: "acme", github_repo: "demo" } }),
    },
    vault: {
      read: async () => board,
      modify: async (_file, content) => {
        modifyCalls++;
        modified = content;
      },
      process: async (_file, callback) => {
        processCalls++;
        if (processThrows) throw new Error("vault process failed");
        const current = latestBoard ?? board;
        const first = callback(current);
        const result = callTwice ? callback(first) : first;
        processed = result;
        return result;
      },
    },
  };
  return {
    app,
    notices,
    getModified: () => modified,
    getProcessed: () => processed,
    getModifyCalls: () => modifyCalls,
    getProcessCalls: () => processCalls,
  };
}

async function runAction(t, board, options = {}) {
  const { appOptions = {}, ...ghOptions } = options;
  const gh = makeGh(t, ghOptions);
  const fake = makeApp(board, appOptions);
  const oldNotice = globalThis.Notice;
  globalThis.Notice = class {
    constructor(message) { fake.notices.push(message); }
  };
  t.after(() => { globalThis.Notice = oldNotice; });

  await startTaskAction({
    app: fake.app,
    quickAddApi: {
      suggester: async (_display, choices) => choices[0],
    },
  });

  return {
    gh,
    notices: fake.notices,
    processed: fake.getProcessed(),
    modified: fake.getModified(),
    modifyCalls: fake.getModifyCalls(),
    processCalls: fake.getProcessCalls(),
  };
}

const BOARD = [
  "## To Do",
  "",
  "- [ ] Build parser #priority/p1",
  "",
  "## In Progress",
  "",
].join("\n");

const BOARD_WITH_CONCURRENT_EDIT = [
  "## To Do",
  "",
  "- [ ] Build parser #priority/p1",
  "",
  "## In Progress",
  "",
  "- [ ] Concurrent card #priority/p2",
  "",
].join("\n");

test("structured P1 on a clean title sends the compatible label and keeps the card suffix", async (t) => {
  const { gh, processed, modifyCalls, processCalls } = await runAction(t, BOARD, { labels: ["priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create, "the issue must be created");
  assert.equal(create[create.indexOf("--title") + 1], "Build parser");
  assert.ok(create.includes("--label"), create.join(" "));
  assert.equal(create[create.indexOf("--label") + 1], "priority: high");
  assert.match(processed, /Build parser #priority\/p1$/m);
  assert.equal(processCalls, 1, "the board write must use vault.process");
  assert.equal(modifyCalls, 0, "the stale modify path must not be used");
});

test("an exact Pn repository label wins over the fallback", async (t) => {
  const { gh } = await runAction(t, BOARD, { labels: ["P1", "priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.equal(create[create.indexOf("--label") + 1], "P1");
});

test("a repository with no priority labels gets no label and still creates the issue", async (t) => {
  const { gh, processed } = await runAction(t, BOARD, { labels: [] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.match(processed, /Build parser #priority\/p1$/m);
});

test("a label lookup failure never blocks issue creation", async (t) => {
  const { gh, processed } = await runAction(t, BOARD, { failLabels: true });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.match(processed, /Build parser #priority\/p1$/m);
});

test("a card with no priority sends no label and renders no suffix", async (t) => {
  const board = ["## To Do", "", "- [ ] Plain task", "", "## In Progress", ""].join("\n");
  const { gh, processed } = await runAction(t, board, { labels: ["priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.equal(create[create.indexOf("--title") + 1], "Plain task");
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.doesNotMatch(processed, /#priority\//);
});

test("a concurrent edit made while gh runs survives the move", async (t) => {
  const { processed, modifyCalls, processCalls } = await runAction(t, BOARD, {
    appOptions: { latestBoard: BOARD_WITH_CONCURRENT_EDIT },
  });

  assert.equal(processCalls, 1);
  assert.equal(modifyCalls, 0);
  assert.match(processed, /Concurrent card #priority\/p2/);
  assert.match(processed, /Build parser #priority\/p1$/m);
});

test("a missing target leaves the latest board unchanged and names the issue", async (t) => {
  const latest = ["## To Do", "", "- [ ] Other task", "", "## In Progress", ""].join("\n");
  const { processed, notices, modifyCalls, processCalls } = await runAction(t, BOARD, {
    appOptions: { latestBoard: latest },
  });

  assert.equal(processCalls, 1);
  assert.equal(modifyCalls, 0);
  assert.equal(processed, latest);
  assert.ok(notices.some((message) => message.includes("#42") && /not found|unchanged/i.test(message)), notices.join("\n"));
});

test("a throwing process writes nothing and names the issue", async (t) => {
  const { processed, notices, modifyCalls } = await runAction(t, BOARD, {
    appOptions: { processThrows: true },
  });

  assert.equal(processed, "");
  assert.equal(modifyCalls, 0);
  assert.ok(notices.some((message) => message.includes("#42") && /not found|unchanged|failed/i.test(message)), notices.join("\n"));
});

test("a retried process callback still leaves one moved card", async (t) => {
  const { processed, notices } = await runAction(t, BOARD, {
    appOptions: { callTwice: true },
  });

  const movedCards = processed.split("\n").filter((line) => line.includes("Build parser #priority/p1"));
  assert.equal(movedCards.length, 1, processed);
  assert.ok(!processed.includes("- [ ] Build parser"), processed);
  assert.ok(notices.some((message) => /Moved card/.test(message)), notices.join("\n"));
});

test("selectPriorityLabel prefers an exact Pn label and maps the shelf fallbacks", () => {
  assert.equal(selectPriorityLabel(["P1", "priority: high"], "P1"), "P1");
  assert.equal(selectPriorityLabel(["priority: high"], "P0"), "priority: high");
  assert.equal(selectPriorityLabel(["priority: high"], "P1"), "priority: high");
  assert.equal(selectPriorityLabel(["priority: medium"], "P2"), "priority: medium");
  assert.equal(selectPriorityLabel(["priority: low"], "P3"), "priority: low");
  assert.equal(selectPriorityLabel(["bug"], "P1"), null);
  assert.equal(selectPriorityLabel([], "P1"), null);
});

test("formatCardWithIssue is idempotent for an already-suffixed title", () => {
  assert.equal(
    formatCardWithIssue(42, ISSUE_URL, "Build parser #priority/p1", "P1"),
    "- [/] [#42](https://github.com/acme/demo/issues/42) Build parser #priority/p1"
  );
});

test("the CLI refuses to write when the target card disappears during issue creation", (t) => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "start-task-cli-"));
  const vault = path.join(root, "vault");
  const project = path.join(vault, "02-Projects", "demo");
  const bin = path.join(root, "bin");
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });

  const boardPath = path.join(project, "demo Kanban.md");
  const initial = [
    "---",
    "github_owner: acme",
    "github_repo: demo",
    "---",
    "",
    "## To Do",
    "",
    "- [ ] Build parser #priority/p1",
    "",
    "## In Progress",
    "",
  ].join("\n");
  const withoutCard = [
    "---",
    "github_owner: acme",
    "github_repo: demo",
    "---",
    "",
    "## To Do",
    "",
    "## In Progress",
    "",
  ].join("\n");
  fs.writeFileSync(boardPath, initial);

  const ghPath = path.join(bin, "gh");
  const ghBody = [
    "#!" + process.execPath,
    'const fs = require("fs");',
    "fs.writeFileSync(" + JSON.stringify(boardPath) + ", " + JSON.stringify(withoutCard) + ");",
    "process.stdout.write(" + JSON.stringify(ISSUE_URL + "\n") + ");",
    "",
  ].join("\n");
  fs.writeFileSync(ghPath, ghBody);
  fs.chmodSync(ghPath, 0o755);

  const env = { ...process.env };
  delete env.LOEY_SPACE_DIR;
  delete env.LOEY_VAULT_ROOT;
  env.PATH = bin + path.delimiter + (process.env.PATH || "");

  const result = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, "node_modules", "tsx", "dist", "cli.mjs"),
      path.join(repoRoot, "06-Resources", "scripts", "src", "start-task-action.ts"),
      "demo",
      "Build parser",
    ],
    { cwd: vault, env, encoding: "utf8", timeout: 30000 }
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /board was left unchanged/);
  assert.equal(fs.readFileSync(boardPath, "utf8"), withoutCard);
});
