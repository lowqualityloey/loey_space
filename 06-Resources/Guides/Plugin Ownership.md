---
created: 2026-10-04
updated: 2026-10-08
type: resource
area: resources
status: active
tags:
  - type/resource
  - area/resources
  - status/active
  - topic/obsidian
  - topic/plugins
---

# Plugin Ownership & Provenance

Which bundled plugin code this vault owns, which comes from upstream, and how to re-apply local changes after a plugin update. Written for [#36](https://github.com/lowqualityloey/loey_space/issues/36); enforced by a drift guard in the test suite.

> [!IMPORTANT]
> Read this before updating any bundled plugin. Updating from a store or upstream repo replaces files wholesale and will silently drop local changes unless you re-apply them here.

---

## 1. Provenance

| Plugin | Source of truth | Local build possible | Ownership |
| :--- | :--- | :--- | :--- |
| `homepulse` | Upstream release, vendored; no local build (see §2) | No | Provenance-checked bundle — see §3 |

**Recorded version (2026-12-05):** the vendored bundle is **`1.1.4`, plugin-state-only**. Upstream 1.1.4 removed the note writeback, so the bundle contains zero prelude markers and zero bridge call sites. Daily notes are authoritative for habit and focus state; plugin state is not reconciled with them. `.obsidian/plugins/homepulse/provenance.json` pins the bundle and prelude hashes, and `npm run check-homepulse` fails on any partial or drifted state instead of reporting the approved state as a broken bridge. The 2026-10-08 `1.0.2` plus-prelude state is superseded; the 1.0.6 store update was rejected because it removed the seam, and the 1.1.4 release does not restore it. Do not inject the prelude into 1.1.4 — it would be dead code.
| `kanban-status-sync` | This repository | Yes, plain JS, no build step | Fully local |
| `homepulse-loey-enhancer` | This repository (`06-Resources/scripts/src/plugins/homepulse-loey-enhancer.ts`) | Yes, bundled via `npm run build` | Fully local companion (12h AM/PM clock + Open Tasks sorting) |
| All other `.obsidian/plugins/*` | Upstream plugin stores | No | None — vendor as-is |

`homepulse` is derived from [jukkau/HomePulse](https://github.com/jukkau/HomePulse); its manifest declares `author: Yuki`. Treat the upstream project — not this vault — as the maintainer of record for the plugin itself.

---

## 2. Vendored output and upstream source

The bundle's first line reads `THIS FILE IS GENERATED FROM src/main.ts. DO NOT EDIT main.js DIRECTLY.`, and no source exists in the plugin folder. The upstream repository [jukkau/HomePulse](https://github.com/jukkau/HomePulse) publishes TypeScript source, but this vault still vendors the built release rather than rebuilding it. Discovery on 2026-10-03 found:

| Check | Result |
| :--- | :--- |
| Source files in the plugin folder (`.ts`, `src/`, bundler config) | None — only `main.js`, `manifest.json`, `styles.css`, plus ignored `data.json` |
| HomePulse source under the owner's home directory (searched to depth 6, excluding `node_modules`) | Not found |
| Declared build config (`tsconfig`, `rollup`, `esbuild`) in the plugin folder | None |
| Prior guidance in `CONTRIBUTING.md` | "ships as a built, minified `main.js` with no source in this repo … open an issue instead of a PR" |

**Owner decision (2026-10-03):** proceed on the **vendor path** — the readable prelude is the locally owned seam. No upstream source was reconstructed or invented, and no upstream PR was filed.

**Consequence:** local changes to `homepulse` are made against generated output. As of 1.1.4 there is no local bridge; the recorded provenance, not an injected prelude, defines the trusted state. Any future local seam must be kept minimal, isolated to the reviewed prelude, and covered by a test so a bundle update cannot drop it unnoticed.

---

## 3. The locally owned prelude

`.obsidian/plugins/homepulse/prelude.js` holds the reviewed source of both owned blocks. It is **not present** in the recorded 1.1.4 bundle; it is injected only when provenance records a present bridge with real call sites:

| Symbol | Purpose | Vault patch (when bridged) |
| :--- | :--- | :--- |
| `getLocalDateStr()` | Local `YYYY-MM-DD` date key | — |
| `syncHabitsToFiles()` | Mirrors a habit toggle into the **dated** daily note | [#37](https://github.com/lowqualityloey/loey_space/issues/37) — must never write the template |
| `readTodayFocusFromNote()` / `saveTodayFocusToNote()` | "Today's Focus" widget ↔ daily note bridge | — |

**Rule:** dated observations go in the dated note. `99-Templates/Daily.md` holds *defaults* only and must always stay unchecked, so a new day starts clean.

The minified core after the prelude is upstream-generated and must not be hand-edited.

**Canonical source:** `.obsidian/plugins/homepulse/prelude.js` holds both owned blocks (habit sync at the top, the `Today's Focus` bridge below) as readable source. It is the only reviewed copy of the bridge. Do not inject it merely to make a guard green: the tri-state check requires a provenance record with `bridge: "present"` and real call sites in the core first.

---

## 4. After a plugin update

1. Run `npm run check-homepulse` (also exercised by `npm test`). It is tri-state: recorded-absent and bridged-valid pass; any partial or drifted state exits 1 and names the mismatch.
2. Run `npm run patch-homepulse` **only** when provenance records `bridge: "present"` and the core actually calls the bridge. It verifies those call sites before writing anything:
   - **call sites intact →** it injects `.obsidian/plugins/homepulse/prelude.js` right after `"use strict";`, checks the result with `node --check`, and rolls the file back if the result does not parse.
   - **call sites gone →** it exits 1 and injects nothing. The seam changed; adding the prelude would produce a green guard over a dead bridge.
3. Re-run `npm test` and `npm run check-homepulse` until green, then regenerate `provenance.json` (version, bundle and prelude hashes, bridge mode, date, source) and record the tested version in §1 — including when the outcome is *not* adopting the update.

**Rule:** a future bridge requires a new provenance record (`bridge: "present"`), real call sites in the minified core, and an explicit review. Prelude text alone is not a bridge; the presence of the prelude must never be enough to turn the check green.

### Why the call-site gate exists (#117)

The 1.0.6 store update deleted the prelude and all three call sites (`syncHabitsToFiles`, `readTodayFocusFromNote`, `saveTodayFocusToNote` → 0 occurrences each). The original guard only asserted the markers, so re-injecting the prelude text would have restored those markers, turned the suite green, and left habit and focus sync broken — a false green produced by the very check meant to catch the loss. The guard now asserts the core still references each symbol at the counts measured on the known-good build (2 / 2 / 3) **only when provenance records a present bridge**; in the recorded-absent state it asserts zero markers and zero call sites.

> [!WARNING]
> The guard still detects a *lost* or *unwired* prelude, not a *changed* one. If an update ships a prelude with the same symbol names but different behaviour, or calls it from a different path, review `syncHabitsToFiles` and the focus bridge against §3 by hand before trusting the widgets. In the recorded-absent state there is no bridge at all; do not read a green check as note writeback.

---

## Related

* [CONTRIBUTING](CONTRIBUTING.md)
* [Vault Security Policy](Vault%20Security%20Policy.md)
* [`06-Resources/scripts/tests/homepulse-prelude.test.mjs`](../scripts/tests/homepulse-prelude.test.mjs)