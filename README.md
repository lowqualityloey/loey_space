<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="loey_space — Plain-Markdown Obsidian second brain with HomePulse telemetry, Kanban-to-daily task sync, and flock-safe AI agent memory">
</p>

<p align="center">
  <img src="./assets/readme/homepulse-dashboard.jpg" width="100%" alt="Live Obsidian HomePulse dashboard in loey_space showing 12-hour AM/PM clock, Knowledge Profile metrics, six daily habits, Pomodoro timer, Execution Pulse, Tech Tree areas, priority-sorted Open Tasks, System QuickAdd actions, and vault graph view">
</p>

`loey_space` is a personal knowledge and execution system built inside [Obsidian](https://obsidian.md). Daily notes, project Kanban boards, habit logs, engineering runbooks, and quick captures are plain Markdown files—readable offline on your own machine with no proprietary database.

> [!NOTE]
> Everything except the optional Gemini synthesis commands works completely offline without an API key.

## Why `loey_space`

- **Live command dashboard without lock-in.** HomePulse surfaces active tasks, recent files, six daily habits, Pomodoro focus, and a Tech Tree backed by tracked area hubs (`06-Resources/Areas/`). A local companion plugin (`homepulse-loey-enhancer`) adds a 12-hour AM/PM clock and priority-sorted `In Progress → To Do → Backlog` Open Tasks without modifying vendored upstream code.
- **Projects and daily notes stay in sync.** Moving a card across lanes on a project Kanban board updates its checkbox marker via `kanban-status-sync`, mirrors active work into today's daily note, and rolls unfinished tasks forward the next morning without double-counting.
- **One capture dump, one triage sweep.** Fleeting thoughts land in `00-Inbox/quick-capture-dump.md` from desktop or mobile, get tagged with destination tokens (`#do`, `#dev`, `#concept`, `#learn`, `#project`), and file into the right folders in one batch.
- **Deterministic multi-agent memory.** External AI coding agents connect through the `heyloey` CLI or `loey-space` MCP server instead of editing Markdown directly. Writes serialize on Linux `flock` so concurrent sessions cannot clobber daily notes or `handoff.md`.
- **Optional Gemini synthesis.** With a local `GEMINI_API_KEY`, scripts draft end-of-day summaries, enrich notes, distill evergreen concepts, and generate weekly reviews.

## How it works

<p align="center">
  <img src="./assets/readme/system-flow.svg" width="100%" alt="Four-stage loey_space workflow: Capture via QuickAdd and Inbox, Organize via Kanban and PARA+, Automate via heyloey CLI and MCP with flock locking, and Surface via HomePulse and optional Gemini AI">
</p>

### Vault architecture (PARA+)

Every numbered folder has a tracked `_*.md` Map of Content (MOC) dashboard while your personal notes stay git-ignored:

| Folder | Role | Git status |
| :--- | :--- | :--- |
| `00-Inbox/` | Rapid captures (`quick-capture-dump.md`) awaiting triage | Ignored (`_Inbox MOC.md`, `_Triage MOC.md` tracked) |
| `00-Private/` | Owner-only persona (`SOUL.md`) and private context | Ignored (declared private) |
| `01-Daily/` | Daily notes (`YYYY-MM/YYYY-MM-DD.md`), habits, logs, `Tasks Kanban.md` | Ignored (`_Daily MOC.md`, `_Tasks MOC.md` tracked) |
| `02-Projects/` | Active project hubs, specs, and per-project Kanban boards | Ignored (`_Projects MOC.md` tracked) |
| `03-Dev/` | Engineering runbooks, snippets, and debugging patterns (`heyloey learn`) | Ignored (`_Dev MOC.md` tracked) |
| `04-Learning/` | Study notes, courses, and books (30-day review cycle) | Ignored (`_Learning MOC.md` tracked) |
| `05-Personal/` | Life administration, health, and personal goals | Ignored (`_Personal MOC.md` tracked) |
| `06-Resources/` | Tracked `Areas/` (Tech Tree hubs), `Guides/`, `scripts/`, `scaffold/`, clipper presets | Tracked |
| `07-Reviews/` | Weekly/monthly retrospectives and `Habit Analytics Dashboard.md` | Ignored (MOC & Habit Dashboard tracked) |
| `08-Concepts/` | Atomic evergreen concepts and mental models (90-day review cycle) | Ignored (`_Concepts MOC.md` tracked) |
| `99-Attachments/` | Monthly media subfolders (`YYYY-MM/`) | Ignored (`_Attachments MOC.md` tracked) |
| `99-Templates/` | Canonical Templater blueprints for notes and boards | Tracked |

### Public system vs. private journal

| Ships with the repository | Stays on your machine only |
| :--- | :--- |
| Scripts, templates, local plugins, CSS snippets, guides, and `.githooks/` guards | Notes under `00-Inbox/` through `08-Concepts/` and `99-Attachments/` |
| Empty starter templates in `06-Resources/scaffold/` | `memory.md`, `handoff.md`, `00-Private/` |
| `.env.example` (variable names only) | `.env`, `.secrets/`, and per-plugin `data.json` state |

> [!IMPORTANT]
> Never store real API keys or tokens in any Markdown note—even a private one. Keep credentials in `.env` (git-ignored) and review [Vault Security Policy](06-Resources/Guides/Vault%20Security%20Policy.md).

## Getting started

```bash
git clone https://github.com/lowqualityloey/loey_space.git
cd loey_space
npm run init:vault
```

Then finish setup inside Obsidian:

1. **Open and trust the vault.** In Obsidian select **Open folder as vault** → pick the clone → choose **Trust author and enable plugins** (Restricted Mode disables all community plugins).
2. **Keep local plugin builds pinned.** In **Settings → Community plugins**, set **Auto-update plugins: OFF** (`homepulse`, `homepulse-loey-enhancer`, and `kanban-status-sync` are local builds) and confirm the 10 required plugins in [Setup & Configuration](06-Resources/Guides/Setup%20&%20Configuration.md) are enabled.
3. **Complete the HomePulse wizard.** On first launch, finish all four steps (projects folder `02-Projects`, areas folder `06-Resources/Areas`).
4. **Wire Templater and QuickAdd.** Configure the exact macro names and choice IDs in [Setup & Configuration](06-Resources/Guides/Setup%20&%20Configuration.md) so tracked hotkeys and HomePulse System buttons stay bound.
5. **Optional AI key.** Copy `.env.example` to `.env` and add a `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/app/apikey).
6. **Create today's note.** Press `Ctrl/Cmd + P` → **Daily notes: Open today's daily note**, then open **HomePulse: Open Dashboard View**.

No Node.js? Copy the starter templates manually from `06-Resources/scaffold/`—[Onboarding](06-Resources/Guides/Onboarding.md) walks through every step.

### Activate Git hooks (optional)

```bash
git config --local core.hooksPath .githooks
```

- `pre-commit` (blocking): refuses staged secrets or declared private records.
- `pre-push` (blocking): runs `npm run test:timezone` under `TZ=UTC` to catch host-clock regressions before CI.
- `post-commit` (opt-in, fail-open): logs a milestone to today's daily note and `handoff.md` only when a commit message carries a `HeyLoey-Milestone: <summary>` trailer.

See [Git Hooks Guide](06-Resources/Guides/Git%20Hooks%20Guide.md) for coordination, timeouts, and recovery.

### Working with AI coding agents

External coding sessions act as **Field Engineers** and use the `heyloey` CLI (or `loey-space` MCP server) rather than editing vault Markdown directly:

| Command | Purpose |
| :--- | :--- |
| `heyloey brief` | Fast orientation pulse (~400 tokens) with active tasks, habits, and alerts |
| `heyloey context "<query>"` | Route a query to relevant project hubs and `03-Dev/` runbooks |
| `heyloey done "<summary>"` | Atomically log a milestone to today's daily note and `handoff.md` (`flock`-serialized) |
| `heyloey learn "<Title>" "<Pattern>"` | Index a reusable fix or engineering runbook in `03-Dev/` |

Inside the vault itself, the personal assistant operates as **Vault Curator & Chief of Staff** for daily reviews, inbox sweeps, and concept distillation ([Hey Loey Guide](06-Resources/Guides/Hey%20Loey%20Guide.md)).

> [!TIP]
> Running verification locally? Use `npm run typecheck`, `npm test`, `npm run test:timezone`, `npm run validate-templates`, `npm run audit-links -- --strict`, and `npm run hygiene -- --strict`. On Windows with WSL, install `node_modules/` per platform (`npm ci`)—never share native `esbuild` binaries across OS boundaries.

## Documentation

| Goal | Guides |
| :--- | :--- |
| **Setup & onboarding** | [Onboarding](06-Resources/Guides/Onboarding.md) · [Setup & Configuration](06-Resources/Guides/Setup%20&%20Configuration.md) · [Mobile Workflow Guide](06-Resources/Guides/Mobile%20Workflow%20Guide.md) |
| **Daily workflow** | [Second Brain Guide](06-Resources/Guides/Second%20Brain%20Guide.md) · [QuickAdd Inbox Optimization Guide](06-Resources/Guides/QuickAdd%20Inbox%20Optimization%20Guide.md) |
| **Agents & automation** | [Hey Loey Guide](06-Resources/Guides/Hey%20Loey%20Guide.md) · [Chief of Staff Protocols](06-Resources/Guides/Chief%20of%20Staff%20Protocols.md) · [Git Hooks Guide](06-Resources/Guides/Git%20Hooks%20Guide.md) · [GitHub Milestone Reconciliation](06-Resources/Guides/GitHub%20Milestone%20Reconciliation.md) · [Weekly AI Summary Guide](06-Resources/Guides/Weekly%20AI%20Summary%20Guide.md) |
| **Maintenance & ownership** | [Maintenance & Troubleshooting](06-Resources/Guides/Maintenance%20&%20Troubleshooting.md) · [Tagging & Properties](06-Resources/Guides/Tagging%20&%20Properties.md) · [Plugin Ownership](06-Resources/Guides/Plugin%20Ownership.md) |
| **Security & index** | [Vault Security Policy](06-Resources/Guides/Vault%20Security%20Policy.md) · [Documentation Index](06-Resources/Guides/Documentation%20Index.md) |
