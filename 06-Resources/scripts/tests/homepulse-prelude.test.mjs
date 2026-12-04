// HomePulse state guard: the plugin is vendored output with a recorded provenance.
// 1.1.4 ships plugin-state-only (no note bridge). This guards the exact recorded
// bytes and the tri-state check contract: recorded-absent and bridged-valid pass,
// every partial or drifted state fails and names the mismatch.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const BUNDLE = ".obsidian/plugins/homepulse/main.js";
const PRELUDE = ".obsidian/plugins/homepulse/prelude.js";
const MANIFEST = ".obsidian/plugins/homepulse/manifest.json";
const PROVENANCE = ".obsidian/plugins/homepulse/provenance.json";
const SCRIPT = "06-Resources/scripts/apply-homepulse-prelude.mjs";

const PRELUDE_MARKERS = [
  "getLocalDateStr",
  "syncHabitsToFiles",
  "ensureVaultHomePulseState",
  "syncVaultHabitsToHomePulse",
  "readTodayFocusFromNote",
  "saveTodayFocusToNote",
];

const REQUIRED_CALL_SITES = [
  ["syncHabitsToFiles", 2],
  ["readTodayFocusFromNote", 2],
  ["saveTodayFocusToNote", 3],
];

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function occurrences(source, symbol) {
  return source.split(symbol).length - 1;
}

// Clone the minimum tree the CLI resolves so provenance, manifest and bundle
// variants can be exercised without touching the live plugin.
function syntheticRepo({ bundle = source, manifest = readFileSync(MANIFEST, "utf8"), provenance: state = provenance } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "homepulse-state-"));
  const scripts = path.join(root, "06-Resources", "scripts");
  const plugin = path.join(root, ".obsidian", "plugins", "homepulse");
  mkdirSync(scripts, { recursive: true });
  mkdirSync(plugin, { recursive: true });
  copyFileSync(SCRIPT, path.join(scripts, "apply-homepulse-prelude.mjs"));
  writeFileSync(path.join(plugin, "main.js"), bundle);
  writeFileSync(path.join(plugin, "manifest.json"), manifest);
  copyFileSync(PRELUDE, path.join(plugin, "prelude.js"));
  if (state !== null) {
    writeFileSync(
      path.join(plugin, "provenance.json"),
      typeof state === "string" ? state : `${JSON.stringify(state, null, 2)}\n`
    );
  }
  return { root, script: path.join(scripts, "apply-homepulse-prelude.mjs") };
}

function runSynthetic(options) {
  const { root, script } = syntheticRepo(options);
  try {
    return spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const source = readFileSync(BUNDLE, "utf8");
const prelude = readFileSync(PRELUDE, "utf8");
const provenance = JSON.parse(readFileSync(PROVENANCE, "utf8"));

test("homepulse provenance records the installed 1.1.4 plugin-state-only release", () => {
  assert.equal(provenance.upstreamVersion, "1.1.4");
  assert.equal(provenance.bridge, "absent");
  assert.equal(provenance.recordedAt, "2026-12-05");
  assert.match(provenance.source, /^upstream release, no local bridge$/);
});

test("homepulse bundle matches the exact recorded bytes", () => {
  assert.equal(sha256(source), provenance.bundleSha256);
  assert.equal(
    provenance.bundleSha256,
    "3f92f61491e2279fbb599ba2a22b66c94591180e17dd42f2b1259fe00c2d6cac"
  );
});

test("homepulse owned prelude source matches the exact recorded bytes", () => {
  assert.equal(sha256(prelude), provenance.preludeSha256);
  assert.equal(
    provenance.preludeSha256,
    "1b13db285298fd630c5d73bc6dc977bdedc114413ef0a1e579a2e4a26249e9fa"
  );
});

test("homepulse manifest version matches provenance", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  assert.equal(manifest.id, "homepulse");
  assert.equal(manifest.version, provenance.upstreamVersion);
});

test("recorded-absent state has zero bridge markers and zero call sites", () => {
  for (const marker of PRELUDE_MARKERS) {
    assert.equal(
      occurrences(source, marker),
      0,
      `recorded-absent bundle must not contain prelude marker "${marker}"`
    );
  }
  for (const [symbol] of REQUIRED_CALL_SITES) {
    assert.equal(
      occurrences(source, symbol),
      0,
      `recorded-absent bundle must not call bridge symbol "${symbol}"`
    );
  }
});

test("--check passes the recorded-absent state and states plugin-state-only", () => {
  const result = spawnSync(process.execPath, [SCRIPT, "--check"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /plugin-state-only/i);
  assert.match(result.stdout, /daily notes are authoritative/i);
});

test("--check fails a drifted bundle and names the hash mismatch", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "homepulse-drift-"));
  try {
    const drifted = path.join(dir, "main.js");
    writeFileSync(drifted, `${source}\n// syncHabitsToFiles\n`);
    const result = spawnSync(process.execPath, [SCRIPT, "--bundle", drifted, "--check"], {
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /bundle SHA-256/i);
    assert.match(result.stderr, /does not match provenance\.bundleSha256/i);
    assert.match(result.stderr, /prelude marker "syncHabitsToFiles"/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("injection still refuses a core with no bridge call sites", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "homepulse-seam-"));
  try {
    const seamless = path.join(dir, "main.js");
    writeFileSync(seamless, source);
    const result = spawnSync(process.execPath, [SCRIPT, "--bundle", seamless], {
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /lost the integration seam/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--check passes a fully bridged recorded state", () => {
  const bridged = `${source}\n// ${[
    "getLocalDateStr",
    "syncHabitsToFiles",
    "syncHabitsToFiles",
    "ensureVaultHomePulseState",
    "syncVaultHabitsToHomePulse",
    "readTodayFocusFromNote",
    "readTodayFocusFromNote",
    "saveTodayFocusToNote",
    "saveTodayFocusToNote",
    "saveTodayFocusToNote",
  ].join(" ")}\n`;
  const result = runSynthetic({
    bundle: bridged,
    provenance: { ...provenance, bridge: "present" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /bridged-valid/i);
});

test("--check fails a manifest version mismatch and names it", () => {
  const result = runSynthetic({
    provenance: { ...provenance, upstreamVersion: "1.1.3" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /manifest version 1\.1\.4 does not match provenance\.upstreamVersion 1\.1\.3/i);
});

test("--check fails a missing provenance file", () => {
  const result = runSynthetic({ provenance: null });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /provenance\.json is missing/i);
});

test("--check fails malformed provenance JSON", () => {
  const result = runSynthetic({ provenance: "{" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /provenance\.json is not valid JSON/i);
});

test("homepulse bundle still parses", () => {
  execFileSync(process.execPath, ["--check", BUNDLE], { stdio: "pipe" });
});
