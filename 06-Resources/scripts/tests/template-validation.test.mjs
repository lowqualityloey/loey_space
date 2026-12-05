import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TEMPLATES_DIR = path.resolve(process.cwd(), "99-Templates");

test("template validation: all 19 templates have valid YAML frontmatter and types", () => {
  assert.ok(fs.existsSync(TEMPLATES_DIR), "99-Templates directory must exist");
  const files = fs.readdirSync(TEMPLATES_DIR).filter(f => f.endsWith(".md"));
  assert.ok(files.length >= 19, "Must contain at least 19 template files");

  for (const file of files) {
    const fullPath = path.join(TEMPLATES_DIR, file);
    const content = fs.readFileSync(fullPath, "utf8");

    assert.ok(content.startsWith("---"), `${file} must start with YAML frontmatter delimiter (---)`);
    const endMatch = content.slice(3).indexOf("---");
    assert.ok(endMatch !== -1, `${file} must have closing YAML frontmatter delimiter (---)`);

    const fm = content.slice(3, endMatch + 3);
    const typeMatch = fm.match(/type:\s*([a-zA-Z0-9_-]+)/);
    assert.ok(typeMatch, `${file} must declare a non-empty type field in frontmatter`);
  }
});

// Issue #51: the exit status of the validator is the artifact under test, so these
// cases spawn the committed bundle as a real child process instead of importing it.
// The validator resolves 99-Templates from process.cwd() first, which is what lets a
// throwaway fixture directory drive the run.
const VALIDATOR_BUNDLE = fileURLToPath(new URL("../validate-templates.js", import.meta.url));

function fixtureTemplate(frontmatterLines) {
  return `---\n${frontmatterLines}\n---\n\n# Fixture\n\n<% tp.date.now("YYYY-MM-DD") %>\n`;
}

const COMPLETE_CONCEPT = [
  "created: 2026-01-01",
  "updated: 2026-01-01",
  "type: concept",
  "status: active",
  "area: general",
  "tags:",
  "  - type/concept",
  "  - area/general",
  "  - status/active",
].join("\n");

function runValidator(files, { args = [], repo = false } = {}) {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "validate-templates-"));
  // A bare filename keeps the original template-fixture meaning; a path places the
  // note where the case needs it. The validator only treats the fixture as its root
  // when 99-Templates is present under the process cwd.
  const fixturePath = (name) => (name.includes("/") ? name : `99-Templates/${name}`);
  try {
    for (const [name, content] of Object.entries(files)) {
      const relativePath = fixturePath(name);
      const fullPath = path.join(fixtureRoot, relativePath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, "utf8");
    }
    // The validator anchors its root on a 99-Templates directory under the cwd. A case
    // that exercises another folder still needs that anchor, or it would silently scan
    // the real vault instead of the fixture.
    if (!Object.keys(files).some((name) => fixturePath(name).startsWith("99-Templates/"))) {
      const anchor = path.join(fixtureRoot, "99-Templates");
      fs.mkdirSync(anchor, { recursive: true });
      fs.writeFileSync(path.join(anchor, "FixtureTemplate.md"), fixtureTemplate(COMPLETE_CONCEPT), "utf8");
    }
    if (repo) {
      // The ignored-note pass only narrows the walk when git ignore rules are readable.
      fs.writeFileSync(path.join(fixtureRoot, ".gitignore"), "01-Daily/\n", "utf8");
      const init = spawnSync("git", ["init", "-q"], { cwd: fixtureRoot, encoding: "utf8" });
      assert.equal(init.status, 0, `git init must succeed: ${init.stderr}`);
      const tracked = Object.keys(files).map(fixturePath).filter((name) => !name.startsWith("01-Daily/"));
      const add = spawnSync("git", ["add", "--", ...tracked, ".gitignore"], {
        cwd: fixtureRoot,
        encoding: "utf8",
      });
      assert.equal(add.status, 0, `git add must succeed: ${add.stderr}`);
    }
    return spawnSync(process.execPath, [VALIDATOR_BUNDLE, ...args], {
      cwd: fixtureRoot,
      encoding: "utf8",
    });
  } finally {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
  }
}

test("validator exits nonzero when a required property is absent", () => {
  const missingStatusArea = COMPLETE_CONCEPT.split("\n")
    .filter(line => !line.startsWith("status:") && !line.startsWith("area:"))
    .join("\n");

  const result = runValidator({ "MissingProperty.md": fixtureTemplate(missingStatusArea) });

  assert.equal(
    result.status,
    1,
    `Absent required property must fail validation.\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`
  );
});

test("validator exits nonzero when a required property is present but blank", () => {
  const blankCreated = COMPLETE_CONCEPT.replace("created: 2026-01-01", "created:");

  const result = runValidator({ "BlankProperty.md": fixtureTemplate(blankCreated) });

  assert.equal(
    result.status,
    1,
    `Blank required property must fail validation.\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`
  );
});

test("validator exits nonzero for a type that is not in the schema registry", () => {
  const unknownType = COMPLETE_CONCEPT.replace("type: concept", "type: total-nonsense");

  const result = runValidator({ "UnknownType.md": fixtureTemplate(unknownType) });

  assert.equal(
    result.status,
    1,
    `Unregistered type must fail validation.\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`
  );
  assert.ok(
    !result.stdout.includes("total-nonsense"),
    `Diagnostics must name the file and field only, never the offending value.\n--- stdout ---\n${result.stdout}`
  );
});

test("validator exits zero for a template that satisfies its type's required properties", () => {
  const result = runValidator({ "ValidConcept.md": fixtureTemplate(COMPLETE_CONCEPT) });

  assert.equal(
    result.status,
    0,
    `Complete template must pass validation.\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`
  );
});

// AC-6: daily vitals are typed metadata, not free text. Diagnostics follow #51 and name
// the field only, so a bad value never leaks into CI output.
function dailyFixture(vitals = {}) {
  const lines = [
    "created: 2026-12-05",
    "updated: 2026-12-05",
    "type: daily",
    "area: personal",
    "tags:",
    "  - type/daily",
    "  - area/personal",
  ];
  for (const [key, value] of Object.entries(vitals)) lines.push(`${key}: ${value}`);
  return `---\n${lines.join("\n")}\n---\n\n# Fixture\n`;
}

function invalidFieldLine(result, field) {
  return result.stdout
    .split("\n")
    .find((line) => line.startsWith("❌") && line.includes(`invalid property: ${field}`));
}

test("validator rejects a numeric mood and never echoes the value", () => {
  const result = runValidator({
    "01-Daily/2026-12/NumericMood.md": dailyFixture({ mood: 7 }),
  });

  assert.equal(result.status, 1, `A numeric mood must fail.\n${result.stdout}`);
  const line = invalidFieldLine(result, "mood");
  assert.ok(line, `The diagnostic must name mood.\n${result.stdout}`);
  assert.ok(!line.includes("7"), `The diagnostic must not echo the value.\n${line}`);
});

test("validator rejects energy outside the integer 1-5 range", () => {
  for (const energy of ["0", "6", "3.5", "high"]) {
    const result = runValidator({
      "Notes/BadEnergy.md": dailyFixture({ energy }),
    });

    assert.equal(result.status, 1, `energy ${energy} must fail.\n${result.stdout}`);
    const line = invalidFieldLine(result, "energy");
    assert.ok(line, `The diagnostic must name energy.\n${result.stdout}`);
    assert.ok(!line.includes(energy), `The diagnostic must not echo ${energy}.\n${line}`);
  }
});

test("validator rejects nonnumeric and out-of-range sleep_hours", () => {
  for (const sleepHours of ["abc", "-1", "25", "Infinity"]) {
    const result = runValidator({
      "01-Daily/BadSleep.md": dailyFixture({ sleep_hours: sleepHours }),
    });

    assert.equal(result.status, 1, `sleep_hours ${sleepHours} must fail.\n${result.stdout}`);
    const line = invalidFieldLine(result, "sleep_hours");
    assert.ok(line, `The diagnostic must name sleep_hours.\n${result.stdout}`);
    assert.ok(!line.includes(sleepHours), `The diagnostic must not echo ${sleepHours}.\n${line}`);
  }
});

test("validator accepts valid and blank daily vitals", () => {
  const valid = runValidator({
    "01-Daily/2026-12/Valid.md": dailyFixture({ mood: "focused", energy: 3, sleep_hours: 7.5 }),
  });
  assert.equal(valid.status, 0, `Valid vitals must pass.\n${valid.stdout}`);

  const blank = runValidator({
    "01-Daily/2026-12/Blank.md": dailyFixture({ mood: "", energy: "", sleep_hours: "" }),
  });
  assert.equal(blank.status, 0, `Blank vitals must remain legal.\n${blank.stdout}`);
});

test("vitals rules apply to daily notes only", () => {
  const result = runValidator({
    "08-Concepts/Concept.md": fixtureTemplate(COMPLETE_CONCEPT.replace("area: general", "area: general\nmood: 7")),
  });

  assert.equal(result.status, 0, `A non-daily note is outside the vitals contract.\n${result.stdout}`);
});

test("legacy numeric mood in an ignored daily note fails the owner-local pass", () => {
  const dashboard = [
    "created: 2026-01-01",
    "updated: 2026-01-01",
    "type: dashboard",
    "status: active",
    "area: general",
    "tags:",
    "  - type/dashboard",
    "  - area/general",
    "  - status/active",
  ].join("\n");
  const result = runValidator(
    {
      "Home.md": `---\n${dashboard}\n---\n\n# Home\n`,
      "99-Templates/ValidConcept.md": fixtureTemplate(COMPLETE_CONCEPT),
      "01-Daily/2026-12/Legacy.md": dailyFixture({ mood: 7 }),
    },
    { args: ["--include-ignored"], repo: true }
  );

  assert.equal(result.status, 1, `An ignored numeric mood must fail the local pass.\n${result.stdout}`);
  assert.ok(invalidFieldLine(result, "mood"), `The local pass must name mood.\n${result.stdout}`);
  assert.match(result.stdout, /Local coverage: inspected 1 ignored note\(s\)/);
});
