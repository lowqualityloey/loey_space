---
created: 2026-10-08
updated: 2026-10-21
type: guide
area: resources
status: active
tags:
  - type/guide
  - area/resources
  - status/active
  - topic/obsidian
  - topic/quickadd
---

# Setup & Configuration Contract

What a fresh clone gets **from the repository**, what it must be given **in the app**, and how to prove the difference was closed. Written for [#118](https://github.com/lowqualityloey/loey_space/issues/118).

> [!IMPORTANT]
> Runtime plugin state (`.obsidian/plugins/*/data.json`) is **git-ignored on purpose**. That is the privacy boundary, not an oversight — but it also means a clone cannot ship the named actions by itself. This file is the missing half: the exact definitions, so setup is a checklist rather than an archaeology exercise.

> [!TIP]
> Starting from nothing? [Onboarding](Onboarding.md) walks the first run in order, including the private records this contract assumes already exist. Come back here for the QuickAdd definitions and the choice IDs.

---

## 1. What the repository already provides (verified in CI)

These are tracked, so they work in a fresh clone before any in-app step:

| Setting | File | Value |
| :--- | :--- | :--- |
| Daily note folder | `.obsidian/daily-notes.json` | `01-Daily` |
| Daily note format | `.obsidian/daily-notes.json` | `YYYY-MM/YYYY-MM-DD` (the monthly path) |
| Daily note template | `.obsidian/daily-notes.json` | `99-Templates/Daily` |
| Template folder | `.obsidian/templates.json` | `99-Templates` |
| Attachment root (fallback) | `.obsidian/app.json` | `99-Attachments` |
| New-note default (generic capture) | `.obsidian/app.json` | `00-Inbox` |

`06-Resources/scripts/tests/setup-contract.test.mjs` asserts every row above, so this table cannot rot silently.

### 1.1 Obsidian rewrites `app.json` on first save

On first open, Obsidian rewrites `.obsidian/app.json` whenever it saves a setting. Obsidian writes JSON without a trailing newline, while the repository tracks the file with one, so Git reports a whitespace-only change: the same five values, but `}` where the tracked file has `}\n`.

Nothing is broken, and the file must stay tracked:

- Do **not** git-ignore it and do **not** remove its defaults. `attachmentFolderPath`, `newFileFolderPath`, `alwaysUpdateLinks`, `promptDelete` and `tabSize` are required settings the setup contract above verifies.
- If Git reports only that newline, restore the tracked form with `git checkout -- .obsidian/app.json`.
- If a real setting changed, keep it and commit it deliberately, separate from the whitespace noise.

### 1.2 Capture & attachment placement policy (one authority each)

**Capture.** Generic note creation (the core *New note* command, `Ctrl/Cmd + N`) lands in `00-Inbox`. Raw, unprocessed material stays there and out of `08-Concepts`, and because `00-Inbox/*` is git-ignored it also stays private until it is deliberately promoted. Nothing generic is ever created straight into `08-Concepts`.

A concept is created **deliberately**, through the concept workflow: either the **Concept** template (`99-Templates/Concept.md`, rendered by Templater) or the distill action (`06-Resources/scripts/distill-concept-action.js`). Both set `type: concept` and file the note under `08-Concepts/` — that is the only door into the evergreen folder.

**Attachment placement authority.** The **Custom Attachment Location** plugin (`obsidian-custom-attachment-location`) is the single authority for where a new attachment lands. It is the only component that can express the vault's declared monthly `YYYY-MM/` subfolder architecture, so it owns the pattern. Runtime plugin state (`.obsidian/plugins/*/data.json`) is git-ignored on purpose, so enter these sanitized values by hand:

```json
{
  "plugin": "obsidian-custom-attachment-location",
  "attachmentFolderPath": "99-Attachments/${date:{momentJsFormat:'YYYY-MM'}}",
  "attachmentRenameMode": "Only pasted images"
}
```

Obsidian's core setting (`.obsidian/app.json`, tracked) keeps `attachmentFolderPath` at the same root — `99-Attachments` — so an attachment never lands outside the media root even when the plugin is disabled. The core setting is a **root, never a second pattern**: the plugin's pattern must always start with the core value, which is what ties the two into one policy.

**Drawing / Markdown exceptions.** With the optional Excalidraw plugin enabled, Excalidraw drawings are Markdown notes (`.excalidraw.md`), and every Markdown file is a note, not binary media. They are excluded from attachment collection (the plugin's path exclusions) so they stay beside their peers instead of being pulled into `99-Attachments`. Their hygiene is note hygiene — frontmatter, wikilinks, and the normal review cycle — not the unused-attachment sweep that applies to binary media.

**Optional migration.** If you move existing files to match this policy, back the vault up first, use link-preserving moves (Obsidian's own file move, or `git mv` on a clean tree), and re-resolve every link afterwards. Applying these documented defaults never moves existing attachments on its own.

**Guides, resources and code snippets stay distinct.** Long operational guides (`06-Resources/Guides/`) and reference material (`06-Resources/`) are notes; reusable code lives in `03-Dev/` (`type: snippet`). Do not bulk-move private records (`memory.md`, `handoff.md`, `01-Daily/`, `07-Reviews/`) as part of a placement change.

## 2. What must be configured once, in the app (~5 minutes)

### 2.1 Trust the vault first (Restricted Mode)

A fresh clone has never been opened before, so Obsidian does not trust it. On first open it asks **"Do you trust the author of this vault?"** and offers **Trust author and enable plugins** or **Browse vault in Restricted Mode**. Restricted Mode does not load or run *any* community plugin — the vault opens, but HomePulse, QuickAdd, Templater, Dataview and the rest stay off, so every workflow this file describes silently does nothing.

Choose **Trust author and enable plugins**. The decision is stored per-machine by the app, not in the repository, so it is asked once per clone. If Restricted Mode was chosen by mistake, turn it off in **Settings → Community plugins → Restricted mode**. [Onboarding](Onboarding.md) places this step at first open.

### 2.2 Plugins: required versus optional

`.obsidian/community-plugins.json` is tracked and enables **32** plugins in a fresh clone, while the guides name only the handful the documented workflows depend on. Both are true, and the gap is the point — reconcile them against this table rather than against whichever list you read first.

| | Plugins | Why |
| :--- | :--- | :--- |
| **Required (10)** | QuickAdd (`quickadd`), Templater (`templater-obsidian`), Dataview (`dataview`), Calendar (`calendar`), Kanban (`obsidian-kanban`), Kanban Status Sync (`kanban-status-sync`), HomePulse (`homepulse`), HomePulse Loey Enhancer (`homepulse-loey-enhancer`), Activity History (`obsidian-activity-history`), Custom Attachment Location (`obsidian-custom-attachment-location`) | Each one carries a documented workflow: capture/triage and the AI actions (QuickAdd), template rendering (Templater), MOC queries (Dataview), the daily-note calendar (Calendar), project boards (Kanban + Kanban Status Sync), the dashboard and 12h clock/Open Tasks sorting (HomePulse + HomePulse Loey Enhancer), activity history (Activity History), and single-authority attachment placement (§1.2). |
| **Optional (22)** | Iconize (`obsidian-icon-folder`), Omnisearch (`omnisearch`), Commander (`cmdr`), Tag Wrangler (`tag-wrangler`), Linter (`obsidian-linter`), Ninja Cursor (`ninja-cursor`), File Explorer++ (`file-explorer-plus`), File Color (`obsidian-file-color`), Code Styler (`code-styler`), Colored Tags (`colored-tags`), Folder notes (`folder-notes`), Advanced Tables (`table-editor-obsidian`), Style Settings (`obsidian-style-settings`), Colored Tags Wrangler (`colored-tags-wrangler`), Tasks (`obsidian-tasks-plugin`), Excalidraw (`obsidian-excalidraw-plugin`), Pseudo Mica (`pseudo-mica`), MLIR Syntax Highlight (`mlir-syntax-highlight`), Code Space (`code-space`), Mehrmaid (`mehrmaid`), Terminal (`terminal`), Minimal Theme Settings (`obsidian-minimal-settings`) | Optional features outside the core workflow. Several add real functionality — Excalidraw (drawings), Tasks (task queries), Terminal (shell), Omnisearch (full-text search) — that you can enable or disable without affecting the required set. They ship enabled so a clone looks the way the vault is meant to look. |

**Do not auto-update the local builds** — `homepulse`, `homepulse-loey-enhancer`, and `kanban-status-sync` — from the store. **Auto-update plugins: OFF** is the supported setting (`Plugin Ownership.md`).

**On removing plugins.** Turning a plugin off is safe and reversible. Deleting one from `community-plugins.json` is a configuration change with dependencies, so it is deliberately **not** part of this documentation fix: Custom Attachment Location is the optional-looking entry that is actually required (it owns attachment placement, §1.2), and a future removal must first check every workflow that names the plugin. No removals are proposed here.

### 2.3 HomePulse's setup wizard (first run only)

Runtime plugin state (`.obsidian/plugins/*/data.json`) is git-ignored, so HomePulse starts uninitialized and opens its own **4-step setup wizard** the first time the workspace is ready — before the dashboard exists. This is expected, not an error. The wizard's only buttons are **Back**, **Next** and **Finish** — there is no Skip — so **complete all four steps**:

1. **Welcome!** — the homepage name (`My Homepage` by default).
2. **Project folder** — a vault-relative folder whose `Project_*` notes count as active. Leave this field blank if you have none.
3. **Areas folder** — a vault-relative folder whose notes carry `value/*` tags, used to link Areas to the Tech Tree. Leave this field blank if you do not use it; leaving it blank does **not** turn the Tech Tree off — the **Tech Tree** widget toggle in step 4 does.
4. **Choose widgets** — toggle **Tasks**, **Projects**, **Habits** and **Tech Tree**.

Closing the wizard before **Finish** leaves initialization incomplete (`data.json` is not marked initialized), so it reopens on the next launch. Every value can be changed later in **Settings → HomePulse**, and finishing shows **"Homepage setup complete!"**. The wizard appears once per vault because it writes `data.json`, which is never published.

### 2.4 QuickAdd — the five required actions

Create each as a **Macro** choice (**Settings → QuickAdd → Manage Macros → new macro → Add User Script**), then add it under **Add Choice → Macro**. Use these exact names, because the docs, `AGENTS.md` and the hotkeys reference them.

| # | Choice name | Type | Script or template | Settings that matter | Choice ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Create Daily Note** | Template | `99-Templates/Daily` — or the core command instead | Prefer the core **Daily notes: Open today's daily note**; it already applies the tracked monthly path | — |
| 2 | **Quick Capture** | Macro → User Script | `06-Resources/scripts/quick-capture-action.js` | Appends a timestamped line; no prompt required | `e4f0a1b2-ffff-4000-8000-000000000101` |
| 3 | **Triage Sweep** | Macro → User Script | `06-Resources/scripts/triage-sweep.js` | Requires **today's** daily note to exist; sweeps then logs, never silently deletes | `e4f0a1b2-ffff-4000-8000-000000000102` |
| 4 | **Weekly Review** | Macro → User Script | `06-Resources/scripts/weekly-ai-summary.js` | Requires `GEMINI_API_KEY` in `.env` and internet access; halts with notice if key is missing or request fails (weekly summary has no offline fallback) | `e4f0a1b2-ffff-4000-8000-000000000103` |
| 5 | **AI Enrich Note** | Macro → User Script | `06-Resources/scripts/ai-enrich-action.js` | Explicitly invoked only; provides flat offline summary for daily notes if offline | `e4f0a1b2-ffff-4000-8000-000000000100` |

> [!IMPORTANT]
> Choice #5's ID is **load-bearing**: `.obsidian/hotkeys.json` is tracked and already binds `Mod+Shift+A` to `quickadd:choice:e4f0a1b2-ffff-4000-8000-000000000100`. QuickAdd matches a hotkey by choice ID, not by name, so recreating that choice under a different ID leaves the documented `Ctrl/Cmd + Shift + A` shortcut dangling — which is exactly the state a fresh clone is in today. Keep the ID above, or update the hotkey to match the ID you actually created.

### 2.5 Templater

**Settings → Templater**:

| Setting | Value | Why |
| :--- | :--- | :--- |
| Template folder location | `99-Templates` | Same folder as the core `templates.json`; templates use `<% tp.date.now(…) %>` |
| Trigger Templater on new file creation | **On** | The daily template resolves `tp.date.now()` markers at creation |
| Enable folder templates | **Off** unless you add one | Folder templates are personal layout preferences |
| User script folder | Empty | This vault's logic lives in `06-Resources/scripts/`, not in a Templater script folder |
| Enable system commands | **Off** | No template in this vault needs shell access; leaving it off keeps a vault file from ever executing a command |

**Required vs optional:** §1 is required (already provided). §2.4 rows 2–5 and the first four Templater rows are required for the advertised workflow. Row 1 is optional — the core daily-note command covers it. §2.2 lists the plugins; everything not in its *Required* row is optional, whether it adds functionality (Excalidraw, Tasks, Terminal, Omnisearch) or only layouts, colours and folder-note mappings.

## 3. Verification

Repeatable checks, all runnable any time:

1. `npm test` — includes `setup-contract.test.mjs`, which asserts §1's values, that the generic-capture default is `00-Inbox` and the Concept template is the explicit concept door, that the single attachment authority's pattern sits under the tracked core root with the `YYYY-MM` form, that the drawing/Markdown exceptions and link-preserving migration are documented, that every script named above exists, that the tracked hotkey's choice ID is the one this file declares, and that no runtime `data.json` is tracked.
2. **Command palette (`Ctrl/Cmd + P`)** — after §2.1, these five appear by name: *Create Daily Note*, *Quick Capture*, *Triage Sweep*, *Weekly Review*, *AI Enrich Note*.
3. **Daily path** — `Ctrl/Cmd + P` → *Daily notes: Open today's daily note* creates `01-Daily/YYYY-MM/YYYY-MM-DD.md` with the template's frontmatter rendered (no unrendered `<% %>` markers left).
4. **Hotkey** — `Ctrl/Cmd + Shift + A` runs the AI action on the active note (needs `GEMINI_API_KEY`; without one it reports a quota/key notice rather than failing silently).
5. **Capture → triage loop** — append a line to `00-Inbox/quick-capture-dump.md`, tag it `#do`, run *Triage Sweep* on a day whose daily note exists, and confirm the line lands in the note and the dump entry is logged as swept.
6. **Placement policy (disposable vault)** — create a generic scratch note and confirm it opens in `00-Inbox`; create a concept from the Concept template and confirm it lands in `08-Concepts/`; paste an image and — with the optional Excalidraw plugin enabled — draw an Excalidraw sketch, then confirm the image lands under `99-Attachments/YYYY-MM/` while the drawing stays a note. Existing attachments must be untouched by merely applying the defaults.

Steps 2–5 need the app. In a headless run they are **unverified, not passed**: automation can assert the tracked values and command IDs behind them, but it cannot press a key, click a Settings toggle, or read a rendered widget. The manual checklist in [Onboarding](Onboarding.md) covers the keyboard, Settings and widget checks a person should make once.

## 4. If you add your own choices

Choose any IDs you like, but if you bind a hotkey, bind it to the ID QuickAdd generated — and if you *change* the AI action's ID, update `.obsidian/hotkeys.json` in the same commit so the tracked shortcut keeps resolving.

## 5. External AI Agent & Model Context Protocol (MCP) Setup

External coding assistants operating outside the vault access `loey_space` via the Model Context Protocol (MCP) server, which advertises itself as `loey-space-safe`. It exposes nine tools: four read-only note tools (`list_allowed_directories`, `list_directory`, `read_text_file`, `get_file_info`) and five `heyloey_*` tools (`heyloey_brief`, `heyloey_context`, `heyloey_done`, `heyloey_learn`, `heyloey_lock_state`). Only `heyloey_done` and `heyloey_learn` can write, and both delegate to the canonical CLI under a kernel `flock`.

The MCP server entry point is installed at:
```bash
/home/heyloey/.local/bin/loey-space-mcp
```
(Or directly via Node: `LOEY_VAULT_ROOT=/mnt/c/Users/jonel/Documents/loey_space node /home/heyloey/personal/loey-space-mcp/src/safe-mcp.mjs`)

The vault root is supplied **only** through `LOEY_VAULT_ROOT`. The launcher refuses every argument — `--vault` exits 2 with `this external-agent interface accepts no extra roots or flags` — and the server never parses `argv`, so a `--vault` flag handed to `node` is silently ignored and startup fails with `Vault root must be explicitly configured via options.vault or LOEY_VAULT_ROOT`.

### Client Configurations

#### Google Antigravity (`~/.gemini/antigravity/mcp/loey-space/`)
Tool definitions are loaded automatically from individual schema files in `~/.gemini/antigravity/mcp/loey-space/*.json`.

#### Claude Desktop / Claude Code (`~/.config/Claude/claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "loey-space": {
      "command": "/home/heyloey/.local/bin/loey-space-mcp",
      "args": [],
      "env": {
        "LOEY_VAULT_ROOT": "/mnt/c/Users/jonel/Documents/loey_space"
      }
    }
  }
}
```

#### OpenCode (`~/.config/opencode/opencode.json` or `~/.omo/omo.jsonc`)
OpenCode spells the environment block `environment` and takes the command as an array:
```json
{
  "mcp": {
    "loey-space": {
      "type": "local",
      "command": ["/home/heyloey/.local/bin/loey-space-mcp"],
      "environment": {
        "LOEY_VAULT_ROOT": "/mnt/c/Users/jonel/Documents/loey_space"
      },
      "enabled": true
    }
  }
}
```

#### DeepSeek Harness Web (`~/.dsh/profiles/<profile>/cordis.patch.yml`)
DSH has no `custom_servers` or `tool_whitelist` key. A server is one `@deepseek-ai/dsh-mcp-client` plugin entry, and the MCP Servers settings panel writes it for you:
```yaml
- insert:
    - id: mcp-loey_space
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: loey_space
        transport: stdio
        command: '/home/heyloey/.local/bin/loey-space-mcp'
        cwd: '/home/heyloey'
        env:
          LOEY_VAULT_ROOT: '/mnt/c/Users/jonel/Documents/loey_space'
        toolCallTimeoutMs: 45000
```
The `serverName` is what produces the `mcp__loey_space__*` tool prefix.

## Related

- [Documentation Index](Documentation%20Index.md) — reader-goal navigation across all guides
- [Git Hooks Guide](Git%20Hooks%20Guide.md) — which repository hooks to activate, and what they do
- [Maintenance & Troubleshooting](Maintenance%20&%20Troubleshooting.md) — common error symptoms, fixes, and CLI command reference
- [Plugin Ownership](Plugin%20Ownership.md) — `homepulse` / `kanban-status-sync` provenance and the update procedure
- [Vault Security Policy](Vault%20Security%20Policy.md) — why runtime state and `.env` stay private
- [Tagging & Properties](Tagging%20&%20Properties.md) — the frontmatter contract these templates write
- [Second Brain Guide](Second%20Brain%20Guide.md) — the workflows these five actions drive
