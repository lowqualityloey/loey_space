---
created: <% tp.date.now("YYYY-MM-DD", 0, tp.file.title, "YYYY-MM-DD") %>
updated: <% tp.date.now("YYYY-MM-DD") %>
type: daily
area: personal
mood: 
energy: 
sleep_hours: 
tags:
  - type/daily
  - area/personal
---
# <% tp.date.now("dddd, MMMM D, YYYY", 0, tp.file.title, "YYYY-MM-DD") %>

> [!INFO] 💡 Daily Properties Reference
> | Property | Allowed Options / Range | Example |
> | :--- | :--- | :--- |
> | **mood** | calm, good, okay, tired, stressed, low, focused, grateful, energized, productive, peaceful, overwhelmed, anxious, creative, restless, exhausted, unmotivated, reflective | `mood: good` |
> | **energy** | Scale 1 (lowest) to 5 (highest) | `energy: 4` |
> | **sleep_hours** | Hours slept (e.g. 7 or 6.5) | `sleep_hours: 7.5` |

> [!QUOTE] 💡 Daily Spark
> 

### 🎯 Today's Focus
> _What's the 1-3 things I want to accomplish today?_


### ✅ Tasks
>*Things I need or want to get done today.*
<%*
let titleDate = window.moment(tp.file.title.substring(0, 10), "YYYY-MM-DD");
if (!titleDate.isValid()) {
  titleDate = window.moment(tp.date.now("YYYY-MM-DD"), "YYYY-MM-DD");
}
const currentDateStr = titleDate.format("YYYY-MM-DD");

// Find all daily files in 01-Daily/ except _Daily MOC and active file
const dailyFiles = app.vault.getMarkdownFiles()
  .filter(f => f.path.startsWith("01-Daily/") && !f.name.startsWith("_") && f.name !== tp.file.title + ".md");

// Match most recent previous daily note (date < currentDateStr)
let prevFile = null;
let latestPrevDate = "";

for (const file of dailyFiles) {
  const match = file.name.match(/^(\d{4}-\d{2}-\d{2})/);
  const fileDate = match ? match[1] : null;
  if (fileDate && fileDate < currentDateStr && fileDate > latestPrevDate) {
    latestPrevDate = fileDate;
    prevFile = file;
  }
}

let carried = [];
let lastCarriedIndent = "";

// Fenced code is documentation, not task state. Track one fence at a time so a
// task-shaped line inside a fence is neither carried today nor marked forwarded
// yesterday. The opening marker may be indented by at most three spaces; a
// backtick fence whose info string contains a backtick is not an opening fence
// (CommonMark), and only a matching marker at least as long closes the fence.
let fenceChar = "";
let fenceLength = 0;
function fenceMarker(line) {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  if (match[1][0] === "`" && match[2].includes("`")) return null;
  return { char: match[1][0], length: match[1].length, rest: match[2] };
}
function trackFence(line) {
  const marker = fenceMarker(line);
  if (!marker) return fenceChar !== "";
  if (fenceChar === "") {
    fenceChar = marker.char;
    fenceLength = marker.length;
    return true;
  }
  if (marker.char === fenceChar && marker.length >= fenceLength && marker.rest.trim() === "") {
    fenceChar = "";
    fenceLength = 0;
  }
  return true;
}

if (prevFile) {
  const content = await app.vault.read(prevFile);
  const lines = content.split("\n");
  let inTargetSection = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Opening, closing and fenced body lines are never headings or tasks.
    if (trackFence(line)) continue;

    // Accepts ## or ### headings — the Tasks heading is "### ✅ Tasks", so an
    // h2-only pattern silently carried nothing forward.
    if (/^#{2,3}\s+.*(Tomorrow Setup|Tasks)/i.test(line)) {
      inTargetSection = true;
      continue;
    } else if (/^#{2,3}\s+/.test(line)) {
      inTargetSection = false;
    }

    // A task carries forward when it is unchecked ("[ ]") or actively in progress
    // ("[/]"). Matching "[ ]" on its own deleted in-progress work from every
    // dashboard overnight. Indentation is preserved so nested acceptance criteria
    // stay attached to their parent instead of arriving as independent
    // commitments, and a completed child beneath a carried parent is kept as
    // "[x]" so a partly-done task still shows what it already finished.
    // The trailing ^id (blockId) is an explicit optional capture: a carried
    // line keeps its exact ^id verbatim via itemText below, and the group
    // being optional keeps every id-less line matching exactly as before.
    const task = line.match(/^(\s*)-\s*\[([ /x])\]\s+(\S.*?)(?:\s+(?<blockId>\^[A-Za-z0-9-]+))?\s*$/);
    if (!inTargetSection || !task) continue;

    const indent = task[1];
    const state = task[2];
    const itemText = (task[3] + (task.groups && task.groups.blockId ? ` ${task.groups.blockId}` : "")).trim();
    if (!itemText || itemText === "[ ]" || itemText === "...") continue;

    if (state === " " || state === "/") {
      const carriedLine = `${indent}- [ ] ${itemText}`;
      if (!carried.includes(carriedLine)) carried.push(carriedLine);
      lastCarriedIndent = indent;
    } else if (indent.length > lastCarriedIndent.length) {
      carried.push(`${indent}- [x] ${itemText}`);
    }
  }

  // Mark the carried tasks in the previous note as forwarded ([>]) so the same
  // task is never open in two notes at once. Without this, every carry-over
  // duplicates the task in the Open Tasks widget, _Tasks MOC and the analytics.
  // The old note still records that the work moved on instead of vanishing.
  // In-progress ("[/]") tasks are marked too: now that they carry forward,
  // leaving one unchecked behind would make it a duplicate commitment.
  if (carried.length > 0) {
    const updatedLines = [];
    let inForwardSection = false;
    let didForward = false;
    // The carry pass may have ended inside an unclosed fence. The forwarding
    // pass is an independent scan, so it always starts outside a fence.
    fenceChar = "";
    fenceLength = 0;

    for (const line of lines) {
      if (trackFence(line)) {
        updatedLines.push(line);
        continue;
      }

      if (/^#{2,3}\s+.*(Tomorrow Setup|Tasks)/i.test(line)) {
        inForwardSection = true;
        updatedLines.push(line);
        continue;
      } else if (/^#{2,3}\s+/.test(line)) {
        inForwardSection = false;
      }

      // Only real tasks are forwarded; the empty "- [ ]" placeholder is left alone.
      // A block ID belongs to the live copy: the copy above keeps it, and the
      // forwarded record drops it so the ID resolves in exactly one note. This
      // also means a second carry cannot re-adopt the old note's line.
      if (inForwardSection && /^\s*-\s*\[([ /])\]\s+\S/.test(line)) {
        const forwarded = line
          .replace(/^(\s*-\s*)\[([ /])\]/, "$1[>]")
          .replace(/\s+\^[A-Za-z0-9-]+\s*$/, "");
        updatedLines.push(forwarded);
        didForward = true;
        continue;
      }

      updatedLines.push(line);
    }

    if (didForward) await app.vault.modify(prevFile, updatedLines.join("\n"));
  }
}

if (carried.length > 0) {
  tR += carried.join("\n") + "\n";
} else {
  tR += "_No tasks carried forward._\n";
}
-%>

#### 🎯 In Progress from Projects
> _Live from your project boards._

```dataviewjs
// Shows project cards that are in progress (on today's note only), plus any completed on this note's
// date so a task you tick stays visible as done. Tasks are pushed unmodified so
// their checkboxes still write back to the Kanban card.
const noteDate = String(dv.current() && dv.current().file ? dv.current().file.name : "").slice(0, 10);
const todayStr = window.moment ? window.moment().format("YYYY-MM-DD") : new Date().toISOString().slice(0, 10);
const isToday = noteDate === todayStr;
const tasks = [];

for (const page of dv.pages('"02-Projects"')) {
  if (!page.file.tasks) continue;
  for (const t of page.file.tasks) {
    if (!t.text || !t.text.trim()) continue;

    const section = (t.header && t.header.subpath) ? t.header.subpath.toLowerCase() : "";
    if (section.includes("backlog") || section.includes("archive")) continue;
    if (t.parent !== undefined && t.parent !== null) continue;

    const inProgress = isToday && t.status === "/";
    const hasSubtaskFinishedToday = Boolean(
      noteDate &&
      t.children &&
      t.children.some(c => c.text && c.text.includes("✅ " + noteDate))
    );
    const finishedToday = ((t.completed || t.status === "x") && noteDate && t.text.includes("✅ " + noteDate)) || hasSubtaskFinishedToday;

    if (inProgress || finishedToday) tasks.push(t);
  }
}

// Class hook for the CSS snippet that renders [/] as an empty checkbox here.
dv.container.addClass("project-task-mirror");

if (tasks.length > 0) dv.taskList(tasks, false);
else dv.paragraph("No project tasks in progress.");
```

---
### 🔁 Habits
> _Daily rituals I'm building. Track consistency, not perfection._
- [ ] water
- [ ] prioritised
- [ ] move
- [ ] read
- [ ] tidy
- [ ] disconnect

## 📝 Daily Log
> _A running timestamp of what happened today._

### 🧍 Personal Log
- 

### 🤖 Agent Milestones

> [!NOTE]- 🤖 Show entries (0)
> | Time | Scope | Milestone |
> | :--- | :--- | :--- |

### 🐙 GitHub Activity

---

## 🌇 End of the Day...

### Wins
> *Something positive from today, even if small.*
- 

### Blockers
> _What got in my way? Distractions, low energy, unclear priorities, external delays?_
- 

### Reflection
> _What did I learn? What could I have done better? What surprised me today?_
- 

### 💡 Ideas & Fleeting Notes
> _Spark: What random idea popped into my head today?_
- 

---

## 🤖 AI Daily Summary

### 📖 Daily Debrief
> _What did I do today? The day's story and key outcomes._

- 

### 🧠 Chief of Staff Takeaway
> _What's the high-signal lesson, pattern, or blind spot from today?_

- 

### 🎯 Tomorrow's Move
> _Based on today, what's the smartest priority to tackle first?_

- 


---
##### 🔗 Connected Notes
- [[ ]]