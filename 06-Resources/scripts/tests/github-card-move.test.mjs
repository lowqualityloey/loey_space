import test from "node:test";
import assert from "node:assert/strict";
import {
  extractLocalKanbanTasks,
  moveCardToInProgress,
  parseIssueBadge,
  stripIssueBadge,
} from "../src/lib/github.ts";

const UPDATED = "- [/] [#7](https://example.invalid/7) Build";

function section(content, fromHeading, toHeading) {
  const lines = content.split("\n");
  const start = lines.indexOf(fromHeading);
  const end = toHeading ? lines.indexOf(toHeading) : lines.length;
  assert.ok(start >= 0, `missing heading ${fromHeading}`);
  assert.ok(end > start, `missing heading ${toHeading}`);
  return lines.slice(start, end).join("\n");
}

test("moveCardToInProgress matches an exact normalized title, not a substring", () => {
  const board = [
    "## To Do",
    "",
    "- [ ] Build parser",
    "- [ ] [#3](https://example.invalid/3) Build #priority/p0",
    "",
    "## In Progress",
    "",
    "- [/] Existing card",
    "",
  ].join("\n");

  const result = moveCardToInProgress(board, "Build", UPDATED, "## To Do");

  assert.equal(result.moved, true);
  const todo = section(result.content, "## To Do", "## In Progress");
  assert.ok(todo.includes("- [ ] Build parser"), "the longer title must stay put");
  assert.ok(!todo.includes("[#3]"), "the exact card must leave the lane");
  assert.ok(section(result.content, "## In Progress").includes(UPDATED));
});

test("moveCardToInProgress carries indented and blockquote children byte-for-byte", () => {
  const board = [
    "## To Do",
    "",
    "- [ ] Build parser",
    "  - [ ] parse tokens",
    "> keep this note",
    "- [ ] Next card",
    "",
    "## In Progress",
    "",
    "- [/] Existing card",
    "",
  ].join("\n");

  const result = moveCardToInProgress(board, "Build parser", UPDATED, "## To Do");

  assert.equal(result.moved, true);
  const lines = result.content.split("\n");
  const cardIndex = lines.indexOf(UPDATED);
  assert.ok(cardIndex > 0, "the updated card must be present");
  assert.equal(lines[cardIndex + 1], "  - [ ] parse tokens");
  assert.equal(lines[cardIndex + 2], "> keep this note");

  const todo = section(result.content, "## To Do", "## In Progress");
  assert.ok(!todo.includes("parse tokens"));
  assert.ok(todo.includes("- [ ] Next card"), "the next task is not a child");
});

test("moveCardToInProgress leaves the board byte-identical when the card is missing", () => {
  const board = [
    "## To Do",
    "",
    "- [ ] Build parser",
    "",
    "## In Progress",
    "",
    "- [/] Existing card",
    "",
  ].join("\n");

  const result = moveCardToInProgress(board, "Missing card", UPDATED, "## To Do");

  assert.equal(result.moved, false);
  assert.equal(result.content, board);
});

test("moveCardToInProgress does not move a same-titled card from another lane", () => {
  const board = [
    "## Backlog",
    "",
    "- [ ] Build",
    "",
    "## To Do",
    "",
    "- [ ] Build",
    "",
    "## In Progress",
    "",
    "- [/] Existing card",
    "",
  ].join("\n");

  const result = moveCardToInProgress(board, "Build", UPDATED, "## To Do");

  assert.equal(result.moved, true);
  const backlog = section(result.content, "## Backlog", "## To Do");
  const todo = section(result.content, "## To Do", "## In Progress");
  assert.ok(backlog.includes("- [ ] Build"), "the Backlog card must stay");
  assert.ok(!todo.includes("- [ ] Build"), "the selected To Do card must move");
  assert.ok(section(result.content, "## In Progress").includes(UPDATED));
});

test("moveCardToInProgress appends an In Progress lane when none exists", () => {
  const board = ["## To Do", "", "- [ ] Build parser", "  - [ ] parse tokens", ""].join("\n");

  const result = moveCardToInProgress(board, "Build parser", UPDATED, "## To Do");

  assert.equal(result.moved, true);
  assert.match(result.content, /## In Progress\n\n- \[\/\] \[#7\]\(https:\/\/example\.invalid\/7\) Build\n {2}- \[ \] parse tokens/);
  assert.ok(!section(result.content, "## To Do", "## In Progress").includes("Build parser"));
});

// ---------------------------------------------------------------------------------------------
// P2/P3 correctness M2 - only a leading issue badge is identity; #N in a title is content.
// ---------------------------------------------------------------------------------------------

const ISSUE_URL = "https://github.com/acme/demo/issues/42";

test("parseIssueBadge recognizes only a leading linked, bracketed or bare badge", () => {
  const cases = [
    ["[#42](https://github.com/acme/demo/issues/42) Fix the parser", 42, ISSUE_URL],
    ["[#42] Fix the parser", 42, null],
    ["#42 Fix the parser", 42, null],
    ["  #42", 42, null],
    ["[#42](https://github.com/acme/demo/issues/42)", 42, ISSUE_URL],
    ["Fix #42", null, null],
    ["Ship the #42 parser", null, null],
    ["C# 9 upgrade", null, null],
    ["Ship the parser", null, null],
    ["#42Fix", null, null],
    ["#42 (https://example.com/not-an-issue)", 42, null],
    ["[#42] see (https://example.com/not-an-issue)", 42, null],
    ["Fix #42 (https://github.com/acme/demo/issues/42)", null, null],
  ];
  for (const [text, issueNumber, issueUrl] of cases) {
    const parsed = parseIssueBadge(text);
    assert.equal(parsed.issueNumber, issueNumber, `issue number for ${text}`);
    assert.equal(parsed.issueUrl, issueUrl, `issue URL for ${text}`);
  }
});

test("stripIssueBadge removes only the leading badge and one following space", () => {
  const cases = [
    ["[#42](https://github.com/acme/demo/issues/42) Fix the parser", "Fix the parser"],
    ["[#42](https://github.com/acme/demo/issues/42)  Fix the parser", "Fix the parser"],
    ["[#42] Fix #42", "Fix #42"],
    ["#42 Fix", "Fix"],
    ["Fix #42", "Fix #42"],
    ["C# 9 upgrade", "C# 9 upgrade"],
    ["[#42](https://github.com/acme/demo/issues/42)", ""],
    ["#42", ""],
  ];
  for (const [text, expected] of cases) {
    assert.equal(stripIssueBadge(text), expected, `stripped title for ${text}`);
  }
});

test("extraction keeps a mid-title #N and takes identity only from the leading badge", () => {
  const board = [
    "## To Do",
    "",
    "- [ ] Fix #42",
    "- [ ] [#7](https://github.com/acme/demo/issues/7) Build #42",
    "",
  ].join("\n");
  const { tasks } = extractLocalKanbanTasks(board);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].title, "Fix #42");
  assert.equal(tasks[0].issueNumber, null);
  assert.equal(tasks[1].title, "Build #42");
  assert.equal(tasks[1].issueNumber, 7);
  assert.equal(tasks[1].issueUrl, "https://github.com/acme/demo/issues/7");
});
