---
created: 2026-10-12
updated: 2026-12-06
type: guide
status: active
area: resources
tags:
  - type/guide
  - area/resources
  - status/active
  - topic/setup
---

# Onboarding

How to get from a fresh clone to a working vault. Most of the time is spent in Obsidian's settings screens, not in a terminal.

## Three rules

1. **The system is public; your journal is not.** Scripts, templates, plugins and documentation ship with the repository. Your notes do not: `01-Daily/`, `02-Projects/`, `05-Personal/` and the rest are git-ignored, and so are the private records below.
2. **You own your records.** `memory.md`, `handoff.md` and `00-Private/SOUL.md` live on your machine. The repository ships empty templates for them, never content.
3. **Credentials go in `.env`.** Never in a Markdown file, not even a private one. `.env` is git-ignored, and `.env.example` lists the variable names.

## What you need

- **Obsidian.** Everything below except the command in step 2 works without anything else installed. The scripts are committed as built bundles, so there is no build step to run.
- **Node.js 18 or newer** — only if you want `npm run init:vault`. You can equally copy the four files by hand from `06-Resources/scaffold/`; the command exists to make sure the copies get the right destinations, not to do anything you could not do yourself.

## First run

1. **Clone, open, and trust.** Clone the repository, then in Obsidian choose **Open folder as vault** and select the clone. Obsidian does not trust a vault it has not seen before: it asks **"Do you trust the author of this vault?"**. Choose **Trust author and enable plugins** — **Restricted Mode** keeps every community plugin off, so none of the workflows below run. The decision is remembered per machine; step 3 shows where to change it.
2. **Create your records.**
   ```bash
   npm run init:vault -- --dry-run   # show the plan
   npm run init:vault                # create what is missing
   ```
   It creates only files that do not exist, so run it as often as you like; it will never overwrite something you have written. If you would rather not use Node, create the same four records by hand: copy `memory.template.md`, `handoff.template.md` and `profile.template.md` from `06-Resources/scaffold/` to `memory.md`, `handoff.md` and `00-Private/SOUL.md` at the vault root, and write `00-Inbox/quick-capture-dump.md` yourself. There is no template for the dump — the initializer generates it — so give it a frontmatter block (`type: capture`, `status: active`, `area: inbox`) and the `## ✅ Triaged` heading the triage sweep files captures below.
3. **Enable community plugins.** In **Settings → Community plugins**, turn community plugins on, confirm **Auto-update plugins is OFF** (three plugins here are local builds), and make sure the ten plugins the workflows need are enabled: **QuickAdd**, **Templater**, **Dataview**, **Calendar**, **Kanban**, **Kanban Status Sync**, **HomePulse**, **HomePulse Loey Enhancer**, **Activity History** and **Custom Attachment Location**. The clone enables more than that; [Setup & Configuration](Setup%20&%20Configuration.md) names the required ten separately from the optional rest, so reconcile against its table rather than against whichever list you read first. The first time the vault opens, **HomePulse also runs a short 4-step setup wizard** (homepage name, project folder `02-Projects`, areas folder `06-Resources/Areas`, widgets) before the dashboard exists. Complete all four steps: the wizard has **Back**, **Next** and **Finish**, no Skip, and closing it early leaves HomePulse uninitialized, so it reopens.
4. **Configure Templater.** In **Settings → Templater**, set **Template folder location** to `99-Templates`, turn **Trigger Templater on new file creation** on, leave **User script folder** empty, and leave **Enable system commands** off.
5. **Register the QuickAdd actions.** In **Settings → QuickAdd → Manage Macros**, create a macro for each script below, then add each one as a choice under **Add Choice → Macro**:
   - **Quick Capture** → `06-Resources/scripts/quick-capture-action.js`
   - **Triage Sweep** → `06-Resources/scripts/triage-sweep.js`
   - **Weekly Review** → `06-Resources/scripts/weekly-ai-summary.js`
   - **AI Enrich Note** → `06-Resources/scripts/ai-enrich-action.js`
   - **Complete Open Task** → `06-Resources/scripts/complete-task-action.js`
   - **Backup Vault Snapshot** → `06-Resources/scripts/backup-vault-action.js`
   - **Create Daily Note** (optional) → a template choice pointing at `99-Templates/Daily`. The core **Daily notes: Open today's daily note** command covers this.

   [Setup & Configuration](Setup%20&%20Configuration.md) gives the choice IDs that the tracked hotkeys expect. The hotkeys are bound to IDs, not names, so an action recreated under a different ID leaves its documented shortcut dead.
6. **Add an API key (optional).** AI features need a Gemini key. `cp .env.example .env`, then put the key in `.env`. Everything except those features works without it.
7. **Open today's note.** `Ctrl/Cmd + P` → **Daily notes: Open today's daily note**. The dashboard is **HomePulse: Open Dashboard View**.

### `.obsidian/app.json` will look modified

As soon as Obsidian saves a setting for the first time, it rewrites `.obsidian/app.json`. Obsidian writes JSON without a trailing newline while the repository tracks the file with one, so Git shows a whitespace-only change — the same five values, `}` where the tracked file has `}\n`. That is normal:

- Do **not** git-ignore the file or strip its defaults; `attachmentFolderPath`, `newFileFolderPath`, `alwaysUpdateLinks`, `promptDelete` and `tabSize` are the settings the setup contract verifies.
- Only that newline changed? Restore the tracked form with `git checkout -- .obsidian/app.json`.
- A real setting changed? Keep it and commit it on its own, not mixed in with the newline noise.

## What step 2 created

| File | What it is | Visibility |
| :--- | :--- | :--- |
| `memory.md` | Durable facts: who you are, preferences, repositories you work in | Private, git-ignored |
| `handoff.md` | What is in flight and the next move. `Home.md` links two of its headings | Private, git-ignored |
| `00-Private/SOUL.md` | Optional assistant voice and boundaries | Private, git-ignored |
| `00-Inbox/quick-capture-dump.md` | Where quick captures land before triage. Generated rather than copied from a template | Private, git-ignored |

They are starting points with placeholder text. Rewrite them; deleting a section that does not apply to you is expected.

The templates themselves are published in `06-Resources/scaffold/`. Treat them as the system, not as notes: never put real private content in them.

## Optional: activate the git hooks

Git hooks are **inactive in a fresh clone** and stay inactive until you point Git at them:

```bash
git config --local core.hooksPath .githooks
```

That enables three hooks with different jobs:

- **`pre-commit` — blocking.** It refuses a commit that stages a secret-shaped string, a forbidden path (`.env`, `.secrets/`, `00-Private/`), or a declared private record. It fails closed: if its scan library is missing it refuses the commit rather than reporting a partial pass. `git commit --no-verify` overrides it deliberately.
- **`pre-push` — blocking.** It runs `npm run test:timezone` before any non-deletion push, so a host-date regression fails locally instead of in CI. On Windows it runs inside WSL because the lane needs kernel `flock`; `git push --no-verify` overrides it deliberately.
- **`post-commit` — non-blocking, and opt-in per commit.** It records a milestone in today's daily note and in `handoff.md`, but only for a commit that asks for it. Every other commit logs nothing.

The pre-commit checks also run in CI, and the date-sensitive suites run there under UTC, so skipping this step does not leave the repository unprotected — it only moves the feedback later.

### Opting a commit in

A commit is logged when its message carries this trailer, on its own line:

```bash
git commit -m "$(cat <<'EOF'
feat(hooks): make the logger portable

HeyLoey-Milestone: Make the post-commit logger portable and opt-in
EOF
)"
```

The trailer's text becomes the entry, so write it as the sentence you would want to read in the log tomorrow. An empty trailer is not an opt-in, and nothing is inferred from the subject line.

Everything else about the hooks — executable permissions, the timeout and other settings, the pre-push lane, coordination between concurrent runs, duplicate handling, and what to do about a half-written entry — is in the [Git Hooks Guide](Git%20Hooks%20Guide.md).

## Working with an assistant

[`AGENTS.md`](../../AGENTS.md) is the canonical description of how an assistant should operate in this vault: the routine commands, the logging policy, and the folder rules. Claude and Codex/OpenCode read thin adapters ([`CLAUDE.md`](../../CLAUDE.md), [`CODEX.md`](../../CODEX.md)) that point at it. Any other assistant can be pointed at `AGENTS.md` directly.

If an assistant reports that `memory.md` or `handoff.md` is missing, that is the expected state before step 2 — run the command above rather than letting it improvise.

## Checks automation cannot make

The automated checks stop at the edge of the app. They can open files, assert command IDs and exercise plugin APIs, but they cannot press a key, click a Settings toggle, or read a rendered widget in a headless environment. Treat these as **unverified by automation** and confirm them by hand once, in a disposable clone:

- [ ] **Keyboard** — `Ctrl/Cmd + P` opens the command palette; `Ctrl/Cmd + Shift + A` runs *AI Enrich Note*; the quick-capture shortcut appends a line to `00-Inbox/quick-capture-dump.md`.
- [ ] **Settings** — enabling community plugins sticks after a restart; **Templater → Trigger on new file creation** is on; the QuickAdd choices exist under the exact names and IDs in [Setup & Configuration](Setup%20&%20Configuration.md).
- [ ] **Rendered widgets** — the HomePulse dashboard opens with habits and Today's Focus; Dataview queries in the MOCs return rows; dragging a project Kanban card updates its `[/]` marker in today's note.
- [ ] **First-open flow** — a fresh clone shows the trust prompt, then the HomePulse 4-step wizard, and creating today's note leaves no `<% %>` markers behind.

## Verifying a clone

For maintainers checking that onboarding still works end to end:

```bash
npm ci
npm run init:vault
npm run init:vault          # second run must be a no-op
npm test                    # includes the clean-clone and hook suites
```

The clean-clone suite builds its fixture from the working tree, so run it before committing; the published artifact is verified by cloning the repository and repeating the two `init:vault` runs. The hook suite drives real commits in disposable repositories, so it never touches the vault you are standing in.
