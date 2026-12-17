import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "out",
  "var",
  "coverage",
  "legacy",
  ".scratch",
]);

const STRAY_TEST_RE = /\.(test|spec)\.[^.]+$/i;
const SCRATCH_PREFIX_RE = /^(debug-|tmp-)/i;
const BACKUP_SUFFIX_RE = /\.bak$/i;

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

function scanDirectory(rootDir, currentDir, violations, stats) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    const relPath = toPosix(path.relative(rootDir, absPath));

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      scanDirectory(rootDir, absPath, violations, stats);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    stats.filesScanned += 1;

    if (STRAY_TEST_RE.test(entry.name) && !relPath.startsWith("tests/")) {
      violations.push({
        path: relPath,
        rule: "no-stray-tests-outside-tests-dir",
        fix: "Move or merge assertions into an existing canonical test file under tests/*.test.ts.",
      });
    }

    if (SCRATCH_PREFIX_RE.test(entry.name) || BACKUP_SUFFIX_RE.test(entry.name)) {
      violations.push({
        path: relPath,
        rule: "no-debug-tmp-or-bak-files",
        fix: "Delete this file. Use .scratch/ for temporary work and remove it before finishing.",
      });
    }
  }
}

function main() {
  const rootDir = process.cwd();
  const violations = [];
  const stats = { filesScanned: 0 };

  scanDirectory(rootDir, rootDir, violations, stats);

  if (violations.length > 0) {
    console.error(
      `[check:hygiene] Found ${violations.length} repository hygiene violation(s):`
    );
    for (const v of violations) {
      console.error(`  - ${v.path} [${v.rule}]\n    Fix: ${v.fix}`);
    }
    process.exit(1);
  }

  console.log(
    `[check:hygiene] OK (${stats.filesScanned} tracked/active files scanned, 0 violations).`
  );
}

main();
