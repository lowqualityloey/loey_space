// #47: daily task carry-forward must preserve hierarchy and in-progress work.
//
// The carry block in 99-Templates/Daily.md matched only `- [ ]`. Two losses
// followed: an in-progress `[/]` task vanished from every dashboard overnight,
// and `replace(/^\s*-.../)` stripped indentation, so nested acceptance criteria
// arrived as independent top-level commitments. Completed children were dropped
// too, so a partly-done parent looked untouched.
//
// This test extracts the real Templater block from the template and executes it
// against synthetic notes, so it tracks the template instead of duplicating it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const TEMPLATE = "99-Templates/Daily.md";

/** Pull the Templater code block that builds the Tasks list out of the Daily template. */
function carryBlock() {
  const src = readFileSync(TEMPLATE, "utf8");
  const start = src.indexOf("<%*");
  assert.notStrictEqual(start, -1, "Daily template must contain a Templater block");
  const bodyStart = src.indexOf("\n", start) + 1;
  const end = src.indexOf("%>", bodyStart);
  assert.notStrictEqual(end, -1, "Templater block must be terminated");
  // Slice to the start of the terminator line: it is written `-%>`, and cutting
  // at the `%>` would leave a dangling `-` before the appended return.
  const terminatorLine = src.lastIndexOf("\n", end) + 1;
  return src.slice(bodyStart, terminatorLine);
}

const PREV_DATE = "2026-10-03";
const TODAY = "2026-10-04";

/** Run the template's carry block against a synthetic previous note. */
async function runCarry(prevContent) {
  const files = new Map();
  files.set(`01-Daily/2026-10/${PREV_DATE}.md`, { path: `01-Daily/2026-10/${PREV_DATE}.md`, name: `${PREV_DATE}.md` });

  const block = carryBlock();
  // The block uses top-level await, so it needs an async function body.
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const factory = new AsyncFunction("app", "tp", "window", "tR", block + "\nreturn tR;");

  const tR = "";
  const app = {
    vault: {
      getMarkdownFiles: () => [...files.values()],
      read: async (f) => files.get(f.path).content ?? prevContent,
      modify: async (f, c) => { files.get(f.path).content = c; }
    }
  };
  const tp = {
    file: { title: TODAY },
    date: { now: () => TODAY }
  };
  const win = {
    moment: (input, fmt) => {
      const iso = typeof input === "string" ? input : String(input);
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(iso);
      return {
        isValid: () => valid,
        format: (f) => (f === "YYYY-MM-DD" ? iso : iso)
      };
    }
  };

  const out = await factory(app, tp, win, tR);
  return {
    carried: out.split("\n").filter(l => l.trim().length),
    prevAfter: files.get(`01-Daily/2026-10/${PREV_DATE}.md`).content
  };
}

const HIERARCHY_NOTE = `---
type: daily
---

### ✅ Tasks
- [ ] Ship the release
    - [x] write the changelog
    - [ ] tag the version
- [ ] Untouched top-level task

### 🔁 Habits
- [ ] water
- [ ] move
`;

test("carry-forward: nested criteria keep their hierarchy and completed context", async () => {
  const { carried } = await runCarry(HIERARCHY_NOTE);

  assert.ok(carried.some(l => /^\s*- \[ \] Ship the release$/.test(l)),
    "the parent task carries forward");
  assert.ok(carried.some(l => /^\s+- \[x\] write the changelog$/.test(l)),
    "a completed child is retained as context, not dropped");
  assert.ok(carried.some(l => /^\s+- \[ \] tag the version$/.test(l)),
    "the unchecked child keeps its indentation, so it is not a new top-level task");
});

test("carry-forward: an in-progress task survives the night", async () => {
  const note = `---
type: daily
---

### ✅ Tasks
- [/] Half-finished refactor
- [ ] Not started
- [x] Already done
- [>] Already forwarded
`;
  const { carried } = await runCarry(note);

  assert.ok(carried.some(l => /Half-finished refactor/.test(l)),
    "an in-progress [/] task must carry forward");
  assert.ok(!carried.some(l => /Already done/.test(l)), "a completed task stays done");
  assert.ok(!carried.some(l => /Already forwarded/.test(l)), "an already-forwarded task is not re-carried");
});

test("carry-forward: habits and placeholders are excluded", async () => {
  const { carried } = await runCarry(HIERARCHY_NOTE);
  assert.ok(!carried.some(l => /water|move/.test(l)), "habits must never be carried as tasks");
});

test("carry-forward: the previous note marks every carried task as forwarded", async () => {
  const note = `---
type: daily
---

### ✅ Tasks
- [ ] One
- [/] Two
- [ ] Three
`;
  const { prevAfter } = await runCarry(note);

  const taskLines = prevAfter.split("\n").filter(l => /^\s*- \[[ /x>]\]/.test(l));
  assert.strictEqual(taskLines.length, 3, "no task is removed from the previous note");
  assert.ok(taskLines.every(l => /\[>\]/.test(l)),
    "unchecked AND in-progress tasks are both marked [>] so none stays open in two notes");
});
// A carried task must arrive on today's note still carrying its trailing block
// ID. The regex used to capture only the text, so a greedy `(\S.*)` swallowed
// the `^id` and it was never put back — which silently downgrades an identified
// task to title matching, the exact fallback the kanban identity work removes.
const ID_NOTE = `---
type: daily
---

### ✅ Tasks
- [ ] Ship the release ^WZTgHn
- [ ] Read the ADR ^K9mQ2p
- [ ] Plain task with no id

### 🔁 Habits
- [ ] water
`;

test("carry-forward: a task keeps its trailing ^id when carried to today", async () => {
  const { carried } = await runCarry(ID_NOTE);
  const join = carried.join("\n");

  assert.match(join, /Ship the release \^WZTgHn/, "an open task must keep its ^id verbatim");
  assert.match(join, /Read the ADR \^K9mQ2p/, "an open task with a different id must keep its own");

  // Identity must not be invented for a task that never had one, and must not
  // be duplicated onto the copy of the previous note either.
  assert.doesNotMatch(join, /Plain task with no id \^/, "no ^id may be minted for an id-less task");
  const ids = join.match(/\^[A-Za-z0-9-]+/g) ?? [];
  assert.deepEqual(
    ids.sort(),
    ["^K9mQ2p", "^WZTgHn"],
    `each ^id must appear exactly once, got ${JSON.stringify(ids.sort())}`
  );
});

test("carry-forward: a block ID moves to the live copy and leaves the forwarded line", async () => {
  const note = `---
type: daily
---

### ✅ Tasks
- [/] Ship the release ^WZTgHn
- [ ] Plain task
`;
  const { carried, prevAfter } = await runCarry(note);
  const today = carried.join("\n");

  assert.match(today, /- \[ \] Ship the release \^WZTgHn$/m,
    "the live copy is the one that keeps the block ID");
  assert.match(prevAfter, /- \[>\] Ship the release$/m,
    "the previous note records the task as forwarded without the ID");
  assert.doesNotMatch(prevAfter, /\^WZTgHn/,
    "the forwarded line must not keep a second copy of the ID");
  assert.match(prevAfter, /- \[>\] Plain task$/m,
    "an id-less task is still forwarded normally");

  const occurrences = (today + "\n" + prevAfter).match(/\^WZTgHn/g) ?? [];
  assert.deepEqual(occurrences, ["^WZTgHn"],
    `the block ID must appear exactly once across both notes, got ${JSON.stringify(occurrences)}`);
});

test("carry-forward: a fenced example is neither carried nor marked forwarded", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "- [ ] Real before",
    "```markdown",
    "- [ ] Example inside fence",
    "```",
    "- [ ] Real after",
    "",
  ].join("\n");
  const { carried, prevAfter } = await runCarry(note);
  const join = carried.join("\n");

  assert.match(join, /Real before/, "a real task before the fence still carries");
  assert.match(join, /Real after/, "a real task after the fence still carries");
  assert.doesNotMatch(join, /Example inside fence/, "a fenced example is never carried");
  assert.match(prevAfter, /- \[ \] Example inside fence/, "the fenced example keeps its original checkbox");
  assert.match(prevAfter, /- \[>\] Real before/, "a carried task before the fence is marked forwarded");
  assert.match(prevAfter, /- \[>\] Real after/, "a carried task after the fence is marked forwarded");
});

test("carry-forward: tilde, nested and four-backtick fences are all skipped", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "- [ ] Outer before",
    "````markdown",
    "- [ ] Four fence example",
    "```markdown",
    "- [ ] Nested three fence example",
    "```",
    "````",
    "~~~text",
    "- [ ] Tilde example",
    "~~~",
    "- [ ] Outer after",
    "",
  ].join("\n");
  const { carried, prevAfter } = await runCarry(note);
  const join = carried.join("\n");

  assert.match(join, /Outer before/);
  assert.match(join, /Outer after/);
  for (const example of ["Four fence example", "Nested three fence example", "Tilde example"]) {
    assert.doesNotMatch(join, new RegExp(example), `${example} must not be carried`);
    assert.match(prevAfter, new RegExp(`- \\[ \\] ${example}`), `${example} must keep its checkbox`);
  }
});

test("carry-forward: a heading inside a fence cannot end the task section", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "- [ ] Before fence",
    "```",
    "### 🔁 Habits",
    "- [ ] Not a task",
    "```",
    "- [ ] After fence",
    "",
  ].join("\n");
  const { carried } = await runCarry(note);
  const join = carried.join("\n");

  assert.match(join, /Before fence/);
  assert.match(join, /After fence/, "a heading inside a fence must not stop the section scan");
  assert.doesNotMatch(join, /Not a task/);
});

test("carry-forward: no carried tasks emits prose, not a synthetic checkbox", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "_Nothing open._",
    "",
  ].join("\n");
  const { carried } = await runCarry(note);
  const join = carried.join("\n");

  assert.ok(!carried.some((line) => /^\s*-\s*\[/.test(line)), "no blank task checkbox may be emitted");
  assert.match(join, /_No tasks carried forward\._/, "the placeholder is prose");
});

test("carry-forward: a second run over the forwarded note changes nothing", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "- [ ] One",
    "- [/] Two",
    "",
  ].join("\n");
  const first = await runCarry(note);
  const second = await runCarry(first.prevAfter);

  assert.ok(!second.carried.some((line) => /^\s*-\s*\[( |\/|>)\]/.test(line)),
    "an already-forwarded note has nothing left to carry, got " + JSON.stringify(second.carried));
});

test("carry-forward: a fenced Tasks heading outside the section cannot open it", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### 🔁 Habits",
    "```markdown",
    "### ✅ Tasks",
    "- [ ] Fenced fake",
    "```",
    "- [ ] After fence",
    "",
  ].join("\n");
  const { carried } = await runCarry(note);
  const join = carried.join("\n");

  assert.doesNotMatch(join, /Fenced fake/);
  assert.doesNotMatch(join, /After fence/, "a heading inside a fence must not start the Tasks section");
});

test("carry-forward: an unclosed fence does not leak into the forwarding pass", async () => {
  const note = [
    "---",
    "type: daily",
    "---",
    "",
    "### ✅ Tasks",
    "- [ ] Before an unclosed fence",
    "```markdown",
    "- [ ] Inside the unclosed fence",
    "",
  ].join("\n");
  const { carried, prevAfter } = await runCarry(note);

  assert.match(carried.join("\n"), /Before an unclosed fence/);
  assert.match(prevAfter, /- \[>\] Before an unclosed fence/, "the forwarding pass must scan from the start");
  assert.match(prevAfter, /- \[ \] Inside the unclosed fence/, "the fenced task keeps its checkbox");
});
