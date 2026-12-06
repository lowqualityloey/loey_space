import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatClock12h,
  parsePriorityRank,
  extractOpenTasksFromMarkdown,
  selectAndSortOpenTasks,
  toggleTaskLineInMarkdown,
  normalizeHabitKey,
  extractHabitsFromMarkdown,
  syncHabitsSectionInMarkdown,
  mergeDailyHabitsIntoCompletions,
} from '../src/lib/homepulse-enhancer.ts';

test('BEHAVIOR-homepulse-001: formatClock12h renders 12-hour clock with AM/PM', () => {
  assert.equal(formatClock12h(new Date(2026, 11, 6, 0, 5, 9)), '12:05:09 AM');
  assert.equal(formatClock12h(new Date(2026, 11, 6, 9, 30, 0)), '9:30:00 AM');
  assert.equal(formatClock12h(new Date(2026, 11, 6, 12, 59, 48)), '12:59:48 PM');
  assert.equal(formatClock12h(new Date(2026, 11, 6, 13, 2, 7)), '1:02:07 PM');
  assert.equal(formatClock12h(new Date(2026, 11, 6, 23, 59, 59)), '11:59:59 PM');
});

test('BEHAVIOR-homepulse-001: parsePriorityRank supports p0-p3 and critical/high/medium/low', () => {
  assert.equal(parsePriorityRank('Ship API #priority/p0'), 0);
  assert.equal(parsePriorityRank('Ship API #priority/critical'), 0);
  assert.equal(parsePriorityRank('Auth guard #priority/p1'), 1);
  assert.equal(parsePriorityRank('Auth guard #priority/high'), 1);
  assert.equal(parsePriorityRank('Refactor #priority/p2'), 2);
  assert.equal(parsePriorityRank('Refactor #priority/medium'), 2);
  assert.equal(parsePriorityRank('Polish #priority/p3'), 3);
  assert.equal(parsePriorityRank('Polish #priority/low'), 3);
  assert.equal(parsePriorityRank('No priority tag'), 4);
});

test('BEHAVIOR-homepulse-001: extracts tasks excluding headings, habits, subtasks, code blocks, and Tasks Kanban', () => {
  const boardContent = [
    '---',
    'status: active',
    '---',
    '## Backlog',
    '- [ ] Low backlog item #priority/p3',
    '- [ ] High backlog item #priority/p0',
    '',
    '## To Do',
    '- [ ] #### 🎯 In Progress from Projects [[2026-10-25]]',
    '- [ ] Medium todo item #priority/p2',
    '  - [ ] Nested subtask should be ignored',
    '- [ ] Critical todo item #priority/p0',
    '',
    '## In Progress',
    '- [/] Active WIP task #priority/p2',
    '  - [ ] Subtask under WIP should be ignored',
    '- [/] Urgent WIP task #priority/p0',
    '',
    '## Done',
    '- [x] Already finished task #priority/p0 ✅ 2026-12-05',
  ].join('\n');

  const dailyContent = [
    '### ✅ Tasks',
    '- [ ] Daily p1 task #priority/p1',
    '```markdown',
    '- [ ] Task inside code fence should be ignored',
    '```',
    '## 🔁 Habits',
    '- [ ] water',
    '- [ ] move',
  ].join('\n');

  const boardTasks = extractOpenTasksFromMarkdown({
    path: '02-Projects/shelf/shelf Kanban.md',
    name: 'shelf Kanban',
    content: boardContent,
    frontmatterStatus: 'active',
  });

  const aggregateTasks = extractOpenTasksFromMarkdown({
    path: '01-Daily/Tasks Kanban.md',
    name: 'Tasks Kanban',
    content: '- [ ] Corrupted aggregate mirror item #priority/p0',
    frontmatterStatus: 'active',
  });

  const projectHubTasks = extractOpenTasksFromMarkdown({
    path: '02-Projects/shelf/shelf.md',
    name: 'shelf',
    content: '- [ ] Acceptance criterion in project hub #priority/p0',
    frontmatterStatus: 'in-progress',
  });

  const planningBoardTasks = extractOpenTasksFromMarkdown({
    path: '02-Projects/roadie/roadie Kanban.md',
    name: 'roadie Kanban',
    content: '## To Do\n- [ ] Planning project task #priority/p0',
    frontmatterStatus: 'planning',
  });

  const dailyTasks = extractOpenTasksFromMarkdown({
    path: '01-Daily/2026-12/2026-12-06.md',
    name: '2026-12-06',
    content: dailyContent,
  });

  const oldDailyTasks = extractOpenTasksFromMarkdown({
    path: '01-Daily/2026-12/2026-12-01.md',
    name: '2026-12-01',
    content: '### ✅ Tasks\n- [ ] Stale old daily task #priority/p0',
  });

  assert.equal(aggregateTasks.length, 0, 'Tasks Kanban.md must be excluded');
  assert.equal(projectHubTasks.length, 0, 'Project hub criteria must be excluded');
  assert.equal(planningBoardTasks.length, 0, 'Planning project boards must be excluded');

  const sorted = selectAndSortOpenTasks(
    [...boardTasks, ...dailyTasks, ...oldDailyTasks],
    { includeBacklog: true, limit: 20, latestDailyPath: '01-Daily/2026-12/2026-12-06.md' }
  );

  assert.deepEqual(
    sorted.map((t) => [t.bucket, t.priorityRank, t.text]),
    [
      ['in_progress', 0, 'Urgent WIP task #priority/p0'],
      ['in_progress', 2, 'Active WIP task #priority/p2'],
      ['todo', 0, 'Critical todo item #priority/p0'],
      ['todo', 1, 'Daily p1 task #priority/p1'],
      ['todo', 2, 'Medium todo item #priority/p2'],
      ['backlog', 0, 'High backlog item #priority/p0'],
      ['backlog', 3, 'Low backlog item #priority/p3'],
    ]
  );

  const withoutBacklog = selectAndSortOpenTasks(
    [...boardTasks, ...dailyTasks],
    { includeBacklog: false, limit: 20, latestDailyPath: '01-Daily/2026-12/2026-12-06.md' }
  );
  assert.equal(withoutBacklog.some((t) => t.bucket === 'backlog'), false);
});

test('BEHAVIOR-homepulse-001: deduplicates mirrored task keeping In Progress over To Do', () => {
  const daily = extractOpenTasksFromMarkdown({
    path: '01-Daily/2026-12/2026-12-06.md',
    name: '2026-12-06',
    content: '### ✅ Tasks\n- [ ] Build book details view #priority/p2 [[shelf Kanban]]',
  });
  const board = extractOpenTasksFromMarkdown({
    path: '02-Projects/shelf/shelf Kanban.md',
    name: 'shelf Kanban',
    content: '## In Progress\n- [/] Build book details view #priority/p2',
    frontmatterStatus: 'active',
  });

  const sorted = selectAndSortOpenTasks([...daily, ...board], {
    includeBacklog: true,
    latestDailyPath: '01-Daily/2026-12/2026-12-06.md',
  });
  assert.equal(sorted.length, 1);
  assert.equal(sorted[0].bucket, 'in_progress');
  assert.equal(sorted[0].path, '02-Projects/shelf/shelf Kanban.md');
});

test('BEHAVIOR-homepulse-001: toggleTaskLineInMarkdown marks [ ] or [/] as [x] with completion date', () => {
  const md = ['## In Progress', '- [/] Build view #priority/p2', '- [ ] Next item'].join('\n');
  const updated = toggleTaskLineInMarkdown(md, 2, '2026-12-06');
  assert.equal(updated, ['## In Progress', '- [x] Build view #priority/p2 ✅ 2026-12-06', '- [ ] Next item'].join('\n'));
  assert.equal(toggleTaskLineInMarkdown(md, 1, '2026-12-06'), null);
});

test('BEHAVIOR-homepulse-004: extractHabitsFromMarkdown and syncHabitsSectionInMarkdown scope strictly to Habits heading', () => {
  const daily = [
    '---',
    'type: daily',
    '---',
    '### ✅ Tasks',
    '- [ ] water',
    '',
    '### 🔁 Habits',
    '> _Daily rituals._',
    '- [ ] water',
    '- [ ] prioritised',
    '- [x] move',
    '- [ ] *read*',
    '',
    '## 📝 Daily Log',
    '- [ ] disconnect',
  ].join('\n');

  assert.equal(normalizeHabitKey(' *Prioritised* '), 'prioritised');
  assert.deepEqual(extractHabitsFromMarkdown(daily), {
    water: false,
    prioritised: false,
    move: true,
    read: false,
  });

  const synced = syncHabitsSectionInMarkdown(daily, {
    water: true,
    prioritised: true,
    move: false,
    read: true,
    disconnect: true,
  });
  assert.ok(synced !== null);
  assert.equal(
    synced,
    [
      '---',
      'type: daily',
      '---',
      '### ✅ Tasks',
      '- [ ] water',
      '',
      '### 🔁 Habits',
      '> _Daily rituals._',
      '- [x] water',
      '- [x] prioritised',
      '- [ ] move',
      '- [x] *read*',
      '',
      '## 📝 Daily Log',
      '- [ ] disconnect',
    ].join('\n')
  );

  // Idempotent when already matching
  assert.equal(
    syncHabitsSectionInMarkdown(synced, {
      water: true,
      prioritised: true,
      move: false,
      read: true,
    }),
    null
  );
});

test('BEHAVIOR-homepulse-004: mergeDailyHabitsIntoCompletions updates todayIso without disturbing history', () => {
  const { nextCompletions, changed } = mergeDailyHabitsIntoCompletions({
    habits: ['prioritised', 'water', 'move', 'read', 'tidy', 'disconnect'],
    completions: {
      'prioritised|2026-12-05': true,
      'move|2026-12-06': true,
    },
    dailyStates: {
      prioritised: true,
      water: true,
      move: false,
    },
    todayIso: '2026-12-06',
  });
  assert.equal(changed, true);
  assert.deepEqual(nextCompletions, {
    'prioritised|2026-12-05': true,
    'prioritised|2026-12-06': true,
    'water|2026-12-06': true,
  });

  const repeat = mergeDailyHabitsIntoCompletions({
    habits: ['prioritised', 'water', 'move'],
    completions: nextCompletions,
    dailyStates: { prioritised: true, water: true, move: false },
    todayIso: '2026-12-06',
  });
  assert.equal(repeat.changed, false);
});
