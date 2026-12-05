import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

function makeApp(board) {
  let modified = "";
  const notices = [];
  const file = { extension: "md", path: "02-Projects/demo/demo Kanban.md", basename: "demo Kanban" };
  const app = {
    workspace: { getActiveFile: () => file },
    metadataCache: {
      getFileCache: () => ({ frontmatter: { github_owner: "acme", github_repo: "demo" } }),
    },
    vault: {
      read: async () => board,
      modify: async (_file, content) => { modified = content; },
    },
  };
  return { app, notices, getModified: () => modified };
}

async function runAction(t, board, options = {}) {
  const gh = makeGh(t, options);
  const { app, notices, getModified } = makeApp(board);
  const oldNotice = globalThis.Notice;
  globalThis.Notice = class {
    constructor(message) { notices.push(message); }
  };
  t.after(() => { globalThis.Notice = oldNotice; });

  await startTaskAction({
    app,
    quickAddApi: {
      suggester: async (_display, choices) => choices[0],
    },
  });

  return { gh, notices, modified: getModified() };
}

const BOARD = [
  "## To Do",
  "",
  "- [ ] Build parser #priority/p1",
  "",
  "## In Progress",
  "",
].join("\n");

test("structured P1 on a clean title sends the compatible label and keeps the card suffix", async (t) => {
  const { gh, modified } = await runAction(t, BOARD, { labels: ["priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create, "the issue must be created");
  assert.equal(create[create.indexOf("--title") + 1], "Build parser");
  assert.ok(create.includes("--label"), create.join(" "));
  assert.equal(create[create.indexOf("--label") + 1], "priority: high");
  assert.match(modified, /Build parser #priority\/p1$/m);
});

test("an exact Pn repository label wins over the fallback", async (t) => {
  const { gh } = await runAction(t, BOARD, { labels: ["P1", "priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.equal(create[create.indexOf("--label") + 1], "P1");
});

test("a repository with no priority labels gets no label and still creates the issue", async (t) => {
  const { gh, modified } = await runAction(t, BOARD, { labels: [] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.match(modified, /Build parser #priority\/p1$/m);
});

test("a label lookup failure never blocks issue creation", async (t) => {
  const { gh, modified } = await runAction(t, BOARD, { failLabels: true });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.match(modified, /Build parser #priority\/p1$/m);
});

test("a card with no priority sends no label and renders no suffix", async (t) => {
  const board = ["## To Do", "", "- [ ] Plain task", "", "## In Progress", ""].join("\n");
  const { gh, modified } = await runAction(t, board, { labels: ["priority: high"] });

  const create = gh.calls().find((args) => args[0] === "issue" && args[1] === "create");
  assert.ok(create);
  assert.equal(create[create.indexOf("--title") + 1], "Plain task");
  assert.ok(!create.includes("--label"), create.join(" "));
  assert.doesNotMatch(modified, /#priority\//);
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
