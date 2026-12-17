import path from "node:path";

const FILE_WRITE_TOOLS = new Set([
  "write_file",
  "edit_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
]);

const STRAY_TEST_RE = /\.(test|spec)\.[^.]+$/i;
const SCRATCH_PREFIX_RE = /^(debug-|tmp-)/i;
const BACKUP_SUFFIX_RE = /\.bak$/i;
const PROTECTED_MIDDLEWARE_PATHS = new Set([
  "middleware.ts",
  "middleware.js",
  "src/middleware.ts",
  "src/middleware.js",
]);
const MUTATION_VERBS = new Set([
  "touch",
  "cp",
  "mv",
  "rm",
  "truncate",
  "install",
  "chmod",
  "chown",
  "ln",
]);

function toPosix(filePath) {
  return filePath.split(path.sep).join("/").replace(/\\/g, "/");
}

function stripWrappingQuotes(token) {
  if (
    token.length >= 2 &&
    ((token.startsWith('"') && token.endsWith('"')) ||
      (token.startsWith("'") && token.endsWith("'")))
  ) {
    return token.slice(1, -1);
  }
  return token;
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

function checkTargetPath(rawTarget, baseCwd) {
  const cleaned = stripWrappingQuotes(String(rawTarget || "").trim());
  if (!cleaned) {
    return null;
  }

  const root = path.resolve(baseCwd || process.cwd());
  const resolved = path.isAbsolute(cleaned)
    ? path.resolve(cleaned)
    : path.resolve(root, cleaned);
  const rel = toPosix(path.relative(root, resolved));
  const normalizedRaw = toPosix(cleaned);
  const basename = path.posix.basename(toPosix(resolved));

  if ((basename === ".env" || basename.startsWith(".env.")) && basename !== ".env.example") {
    return `Blocked write to protected environment file '${cleaned}' (only '.env.example' may be edited by agents).`;
  }

  const inWorkspace = rel !== ".." && !rel.startsWith("../") && !path.isAbsolute(rel);
  const relLower = rel.toLowerCase();
  const rawLower = normalizedRaw.toLowerCase();

  if (
    (inWorkspace && (relLower === "legacy" || relLower.startsWith("legacy/"))) ||
    rawLower === "legacy" ||
    rawLower.startsWith("legacy/") ||
    rawLower.includes("/legacy/")
  ) {
    return `Blocked modification inside read-only archive '${cleaned}' (legacy/antigravity-gdocs/ is strictly read-only).`;
  }

  if (inWorkspace && PROTECTED_MIDDLEWARE_PATHS.has(rel)) {
    return `Blocked creation/edit of '${rel}' — Next.js 16 route protection in this repo uses 'src/proxy.ts' exclusively.`;
  }

  const inScratch = inWorkspace && (rel === ".scratch" || rel.startsWith(".scratch/"));
  if (inScratch) {
    return null;
  }

  if (inWorkspace && STRAY_TEST_RE.test(basename) && !rel.startsWith("tests/")) {
    return `Blocked stray test file '${rel}' outside 'tests/'. Extend an existing canonical test in 'tests/*.test.ts' instead.`;
  }

  if (inWorkspace && (SCRATCH_PREFIX_RE.test(basename) || BACKUP_SUFFIX_RE.test(basename))) {
    return `Blocked temporary/backup file '${rel}'. Use '.scratch/' for temporary files and remove them before finishing.`;
  }

  return null;
}

function tokenizeSegment(segment) {
  const tokens = [];
  const re = /"([^"\\]|\\.)*"|'([^'\\]|\\.)*'|[^\s]+/g;
  let match;
  while ((match = re.exec(segment)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

function inspectShellCommand(commandLine, baseCwd) {
  const cmd = String(commandLine || "");
  if (!cmd.trim()) {
    return null;
  }

  const redirectRe = /(?:^|[\s;|&])(?:\d*>>?|&>>?)\s*([^\s;&|<>]+)/g;
  let redirMatch;
  while ((redirMatch = redirectRe.exec(cmd)) !== null) {
    const target = stripWrappingQuotes(redirMatch[1]);
    if (!target || target === "/dev/null" || target.startsWith("&")) {
      continue;
    }
    const violation = checkTargetPath(target, baseCwd);
    if (violation) {
      return violation;
    }
  }

  const segments = cmd.split(/(?:&&|\|\||[;\n|])/);
  for (const segment of segments) {
    const tokens = tokenizeSegment(segment);
    if (tokens.length === 0) {
      continue;
    }

    let idx = 0;
    while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
      idx += 1;
    }
    if (idx < tokens.length && tokens[idx] === "env") {
      idx += 1;
      while (
        idx < tokens.length &&
        (tokens[idx].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx]))
      ) {
        idx += 1;
      }
    }
    if (idx >= tokens.length) {
      continue;
    }

    const verb = path.posix.basename(stripWrappingQuotes(tokens[idx]));
    const args = tokens.slice(idx + 1);

    if (verb === "tee") {
      for (const arg of args) {
        if (arg.startsWith("-")) continue;
        const violation = checkTargetPath(arg, baseCwd);
        if (violation) return violation;
      }
      continue;
    }

    const isInPlaceEditor =
      (verb === "sed" || verb === "perl") &&
      args.some((a) => a === "-i" || a.startsWith("-i") || a === "--in-place" || a.startsWith("--in-place="));

    if (MUTATION_VERBS.has(verb) || isInPlaceEditor) {
      for (const arg of args) {
        if (!arg || arg === "--" || arg.startsWith("-")) continue;
        const violation = checkTargetPath(arg, baseCwd);
        if (violation) return violation;
      }
    }
  }

  return null;
}

function outputDecision(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function main() {
  const rawInput = await readStdin();
  if (!rawInput.trim()) {
    outputDecision("deny", "PreToolUse guard received empty stdin payload.");
    return;
  }

  const input = JSON.parse(rawInput);
  const toolName = input?.toolCall?.name;
  const args = input?.toolCall?.args || {};
  const baseCwd =
    (typeof input?.cwd === "string" && input.cwd.trim()) ||
    (Array.isArray(input?.workspacePaths) && input.workspacePaths[0]) ||
    process.cwd();

  if (FILE_WRITE_TOOLS.has(toolName)) {
    const targetPath =
      args.Path ??
      args.path ??
      args.TargetFile ??
      args.targetFile ??
      args.file_path ??
      "";
    if (typeof targetPath !== "string" || !targetPath.trim()) {
      outputDecision(
        "deny",
        `PreToolUse guard blocked '${toolName}': missing target file path.`
      );
      return;
    }
    const violation = checkTargetPath(targetPath, baseCwd);
    if (violation) {
      outputDecision("deny", violation);
      return;
    }
  } else if (toolName === "run_command") {
    const commandLine = args.CommandLine ?? args.command ?? "";
    const violation = inspectShellCommand(commandLine, baseCwd);
    if (violation) {
      outputDecision("deny", violation);
      return;
    }
  }

  outputDecision("allow");
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  outputDecision(
    "deny",
    `PreToolUse guard failed closed on internal error: ${message}`
  );
  process.exitCode = 0;
});
