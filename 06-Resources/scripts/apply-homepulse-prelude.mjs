// Applies the vault's owned HomePulse prelude to a (possibly updated) plugin bundle.
//
// #117 taught the lesson this script encodes. The 1.0.6 store update replaced the bundle
// wholesale, and the drift guard went red only because the prelude *text* vanished. Had we
// re-injected the prelude straight away, the guard would have gone green while the
// integration stayed dead: the updated core contains **zero** call sites for
// `syncHabitsToFiles` / `readTodayFocusFromNote` / `saveTodayFocusToNote`, so the injected
// functions would never run. Presence is not integration.
//
// So the order of operations is: prove the target core still calls the bridge, and only
// then inject. If it does not, this exits 1 and names the finding instead of producing a
// green suite over a broken widget.
//
// HomePulse 1.1.4 is recorded in provenance.json as plugin-state-only: upstream removed the
// note writeback, so the truthful state is "no bridge". `--check` is a tri-state contract:
// recorded-absent and bridged-valid pass; every partial, drifted, version-mismatched or
// malformed state fails and names the mismatch. It is a state check, not an invitation to inject.
//
// Usage:
//   node 06-Resources/scripts/apply-homepulse-prelude.mjs [--bundle <path>] [--check]
//
//   exit 0  recorded-absent, bridged-valid, prelude already present, or injected
//   exit 1  partial/drifted state, or the target bundle lost the call sites — do not inject
//   exit 2  usage error / missing required files for injection
//
// Documented procedure: 06-Resources/Guides/Plugin Ownership.md §4.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PLUGIN_DIR = path.join(REPO_ROOT, ".obsidian", "plugins", "homepulse");
const PRELUDE = path.join(PLUGIN_DIR, "prelude.js");
const MANIFEST = path.join(PLUGIN_DIR, "manifest.json");
const PROVENANCE = path.join(PLUGIN_DIR, "provenance.json");

// Each bridge symbol must appear at least once beyond its definition, i.e. the core calls
// it. Measured on the last known-good revision (1.0.2): habit 2, focus-read 2, focus-save 3.
const REQUIRED_CALL_SITES = [
  { symbol: "syncHabitsToFiles", minimum: 2, purpose: "habit toggle → dated daily note" },
  { symbol: "readTodayFocusFromNote", minimum: 2, purpose: "focus widget reads the note" },
  { symbol: "saveTodayFocusToNote", minimum: 3, purpose: "focus widget writes the note" },
];

const PRELUDE_MARKERS = [
  "getLocalDateStr",
  "syncHabitsToFiles",
  "ensureVaultHomePulseState",
  "syncVaultHabitsToHomePulse",
  "readTodayFocusFromNote",
  "saveTodayFocusToNote",
];

function usage(message) {
  if (message) console.error(`apply-homepulse-prelude: ${message}`);
  console.error("usage: node 06-Resources/scripts/apply-homepulse-prelude.mjs [--bundle <path>] [--check]");
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function occurrences(source, symbol) {
  return source.split(symbol).length - 1;
}

const args = process.argv.slice(2);
let bundlePath = path.join(PLUGIN_DIR, "main.js");
let checkOnly = false;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--bundle") {
    bundlePath = path.resolve(args[++i] ?? "");
  } else if (args[i] === "--check") {
    checkOnly = true;
  } else {
    usage(`unknown argument: ${args[i]}`);
    process.exit(2);
  }
}

const label = path.relative(REPO_ROOT, bundlePath) || bundlePath;

function checkState() {
  const problems = [];
  const fail = (problem) => problems.push(`  • ${problem}`);

  let bundle = null;
  if (!existsSync(bundlePath)) {
    fail(`bundle not found: ${label}`);
  } else {
    bundle = readFileSync(bundlePath, "utf8");
  }

  let manifest = null;
  if (!existsSync(MANIFEST)) {
    fail("homepulse manifest.json is missing");
  } else {
    try {
      manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
    } catch (error) {
      fail(`manifest.json is not valid JSON: ${error.message}`);
    }
  }

  let provenance = null;
  if (!existsSync(PROVENANCE)) {
    fail(
      `provenance.json is missing: ${path.relative(REPO_ROOT, PROVENANCE)} (a recorded plugin state is required)`
    );
  } else {
    try {
      provenance = JSON.parse(readFileSync(PROVENANCE, "utf8"));
    } catch (error) {
      fail(`provenance.json is not valid JSON: ${error.message}`);
    }
  }

  const preludeExists = existsSync(PRELUDE);
  if (!preludeExists) {
    fail(`owned prelude source is missing: ${path.relative(REPO_ROOT, PRELUDE)}`);
  }

  if (provenance) {
    if (provenance.bridge !== "absent" && provenance.bridge !== "present") {
      fail(`provenance.bridge must be "absent" or "present", found ${JSON.stringify(provenance.bridge)}`);
    }
    if (manifest && manifest.version && provenance.upstreamVersion) {
      if (manifest.version !== provenance.upstreamVersion) {
        fail(
          `manifest version ${manifest.version} does not match provenance.upstreamVersion ${provenance.upstreamVersion}`
        );
      }
    }
    if (typeof provenance.bundleSha256 !== "string" || !/^[0-9a-f]{64}$/i.test(provenance.bundleSha256)) {
      fail("provenance.bundleSha256 is missing or not a SHA-256 hex digest");
    }
    if (typeof provenance.preludeSha256 !== "string" || !/^[0-9a-f]{64}$/i.test(provenance.preludeSha256)) {
      fail("provenance.preludeSha256 is missing or not a SHA-256 hex digest");
    }

    if (provenance.bridge === "absent") {
      if (bundle && typeof provenance.bundleSha256 === "string") {
        const actual = sha256(bundle);
        if (actual !== provenance.bundleSha256) {
          fail(
            `bundle SHA-256 ${actual} does not match provenance.bundleSha256 ${provenance.bundleSha256} (${label})`
          );
        }
      }
      if (preludeExists && typeof provenance.preludeSha256 === "string") {
        const actual = sha256(readFileSync(PRELUDE, "utf8"));
        if (actual !== provenance.preludeSha256) {
          fail(
            `prelude SHA-256 ${actual} does not match provenance.preludeSha256 ${provenance.preludeSha256}`
          );
        }
      }
      if (bundle) {
        for (const marker of PRELUDE_MARKERS) {
          const count = occurrences(bundle, marker);
          if (count !== 0) {
            fail(`prelude marker "${marker}" appears ${count} time(s); recorded-absent expects 0`);
          }
        }
        for (const { symbol } of REQUIRED_CALL_SITES) {
          const count = occurrences(bundle, symbol);
          if (count !== 0) {
            fail(`bridge symbol "${symbol}" appears ${count} time(s); recorded-absent expects 0`);
          }
        }
      }
      if (problems.length === 0) {
        console.log(
          `✓ HomePulse ${manifest.version} is recorded plugin-state-only: no prelude bridge and no call sites. Daily notes are authoritative for habit and focus state; plugin state is not reconciled with them.`
        );
        return 0;
      }
    } else if (provenance.bridge === "present") {
      if (preludeExists) {
        for (const marker of PRELUDE_MARKERS) {
          if (bundle && occurrences(bundle, marker) === 0) {
            fail(`bridged-valid requires prelude marker "${marker}" in the bundle`);
          }
        }
        for (const { symbol, minimum, purpose } of REQUIRED_CALL_SITES) {
          const count = bundle ? occurrences(bundle, symbol) : 0;
          if (count < minimum) {
            fail(
              `bridged-valid requires "${symbol}" at least ${minimum} time(s), found ${count} (${purpose})`
            );
          }
        }
      }
      if (problems.length === 0) {
        console.log(
          `✓ HomePulse ${manifest.version} is bridged-valid: all six prelude markers exist and the three call-site minimums are met.`
        );
        return 0;
      }
    }
  }

  console.error("");
  console.error("✖ HomePulse state check failed — the shipped state is partial or drifted");
  console.error("");
  for (const problem of problems) console.error(problem);
  console.error("");
  console.error("  Fix the named mismatch before trusting habit or focus sync. A recorded");
  console.error("  plugin-state-only release must show zero bridge markers; a bridged state");
  console.error("  requires a present provenance mode and real call sites (never inject into");
  console.error("  a core whose seam is gone). See 06-Resources/Guides/Plugin Ownership.md §4.");
  console.error("");
  return 1;
}

if (checkOnly) {
  process.exit(checkState());
}

if (!existsSync(PRELUDE)) {
  usage(`owned prelude source is missing: ${path.relative(REPO_ROOT, PRELUDE)}`);
  process.exit(2);
}
if (!existsSync(bundlePath)) {
  usage(`bundle not found: ${bundlePath}`);
  process.exit(2);
}

const prelude = readFileSync(PRELUDE, "utf8");
const bundle = readFileSync(bundlePath, "utf8");

// Idempotent: an already-injected bundle is a no-op, not a second copy.
const alreadyInjected = PRELUDE_MARKERS.every((marker) => bundle.includes(marker));
if (alreadyInjected) {
  console.log(`✓ ${label} already carries the owned prelude — nothing to do.`);
  process.exit(0);
}

// The gate that #117 was missing: does the updated core actually call the bridge?
const absent = [];
for (const { symbol, minimum, purpose } of REQUIRED_CALL_SITES) {
  const occurrences = bundle.split(symbol).length - 1;
  if (occurrences < minimum) {
    absent.push(`  • ${symbol}: found ${occurrences}, expected at least ${minimum} (${purpose})`);
  }
}
if (absent.length > 0) {
  console.error("");
  console.error(`✖ ${label} lost the integration seam — refusing to inject the prelude`);
  console.error("");
  for (const line of absent) console.error(line);
  console.error("");
  console.error("  The updated core no longer calls the owned bridge, so the prelude would be");
  console.error("  dead code: the drift guard would pass while habit/focus sync stayed broken.");
  console.error("  This is the false green #117 exists to prevent.");
  console.error("");
  console.error("  Options:");
  console.error("    1. Keep the recorded plugin-state-only bundle (the current 1.1.4 state).");
  console.error("    2. Restore a core that actually calls the bridge, then record provenance");
  console.error("       bridge: present with real call sites before injecting.");
  console.error("    3. Record the update as blocked on upstream note writeback, then decide.");
  console.error("");
  process.exit(1);
}

// Inject immediately after `"use strict";` so the prelude stays the first readable block.
const anchor = bundle.indexOf('"use strict";');
if (anchor === -1) {
  usage(`${label} has no "use strict"; line to anchor the prelude to`);
  process.exit(2);
}
const insertAt = anchor + '"use strict";'.length;
const patched = `${bundle.slice(0, insertAt)}\n\n${prelude.trimEnd()}\n${bundle.slice(insertAt)}`;

writeFileSync(bundlePath, patched);
try {
  execFileSync(process.execPath, ["--check", bundlePath], { stdio: "pipe" });
} catch (error) {
  console.error(`✖ injected prelude does not parse; restoring the previous bundle`);
  writeFileSync(bundlePath, bundle);
  console.error(String(error.stderr ?? error));
  process.exit(1);
}

console.log(`✓ Injected the owned prelude into ${label} (call sites verified first); bundle parses.`);
