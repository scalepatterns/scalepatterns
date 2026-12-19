#!/usr/bin/env node
/**
 * ScalePatterns Privacy & Sensitive-File Scanner
 *
 * Zero-dependency scanner compatible with macOS and Ubuntu GitHub Actions runners.
 * NEVER prints matched sensitive values in terminal output.
 *
 * Usage:
 *   node scripts/security/privacy-scan.mjs --mode=repo|staged|push|out [--ci] [--strict] [--range=A..B]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const LOCAL_CONFIG_PATH = path.join(ROOT, ".security-local", "privacy.json");
const ZERO_SHA = "0000000000000000000000000000000000000000";

const SKIP_DIRS_REPO = new Set([
  ".git",
  "node_modules",
  ".next",
  "out",
  ".buildtest",
  "coverage",
  ".security-local",
  ".security-reports",
  ".agents",
  ".codex",
  ".claude",
  ".cursor",
  ".gemini",
  ".antigravity",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".pdf", ".zip", ".gz", ".tar", ".tgz", ".bz2", ".xz", ".7z",
  ".mp3", ".mp4", ".wav", ".mov", ".webm", ".wasm",
  ".p12", ".pfx", ".jks", ".keystore", ".sqlite", ".db",
]);

const SENSITIVE_FILE_PATTERNS = [
  { id: "env-file", sev: "CRITICAL", re: /(?:^|\/)\.env(?!\.example$)(?:\..+)?$/i },
  { id: "env-suffix", sev: "CRITICAL", re: /\.env$/i },
  { id: "envrc-file", sev: "HIGH", re: /(?:^|\/)\.envrc$/i },
  { id: "private-key-file", sev: "CRITICAL", re: /\.(?:pem|key|p12|pfx|jks|keystore)$/i },
  { id: "ssh-key-file", sev: "CRITICAL", re: /(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\..+)?$/i },
  { id: "credentials-json", sev: "CRITICAL", re: /(?:^|\/)(?:credentials\.json|service-account.*\.json|secrets\..+)$/i },
  { id: "npmrc-netrc", sev: "HIGH", re: /(?:^|\/)\.(?:npmrc|netrc)$/i },
  { id: "cloud-creds-dir", sev: "CRITICAL", re: /(?:^|\/)\.(?:aws|azure|gcloud|kube|ssh|terraform)(?:\/|$)/i },
  { id: "tfstate-file", sev: "CRITICAL", re: /\.tfstate(?:\..+)?$|\.tfvars$/i },
  { id: "ai-local-config", sev: "HIGH", re: /(?:^|\/)(?:\.agents|\.codex|\.claude|\.cursor|\.gemini|\.antigravity)(?:\/|$)|(?:^|\/)\.mcp\.json$/i },
  { id: "security-local-file", sev: "CRITICAL", re: /(?:^|\/)\.(?:security-local|security-reports)(?:\/|$)/i },
  { id: "os-metadata-file", sev: "MEDIUM", re: /(?:^|\/)(?:\.DS_Store|\.AppleDouble|\._.+)$/ },
  { id: "backup-dump-file", sev: "HIGH", re: /\.(?:bak|backup|dump|sqlite|db|har)$/i },
  { id: "log-file", sev: "MEDIUM", re: /\.log$/i },
];

const BUILD_ARTIFACT_PATTERNS = [
  { id: "build-artifact", sev: "HIGH", re: /^(?:node_modules|\.next|out|dist|\.buildtest|coverage)(?:\/|$)/ },
  { id: "tsbuildinfo-or-next-env", sev: "MEDIUM", re: /(?:^|\/)(?:tsconfig\.tsbuildinfo|next-env\.d\.ts)$|\.tsbuildinfo$/ },
];

const DEFAULT_ALLOWED_EMAIL_DOMAINS = new Set([
  "example.com", "example.org", "example.net", "test.com", "acme.com",
  "company.com", "corp.com", "domain.com", "placeholder.com", "localhost",
  "scalepatterns.in", "users.noreply.github.com", "myapp.com", "yourcompany.com",
  "email.com", "foo.com", "bar.com", "bank.com", "shop.com", "service.com",
  "org.com", "customer.com", "vendor.com", "client.com", "app.com",
  "saas.com", "enterprise.com", "provider.com",
]);

const DEFAULT_ALLOWED_PLACEHOLDER_EMAILS = new Set(["a@b.com"]);

const DEFAULT_ALLOWED_INTERNAL_DOMAINS = new Set([
  "db.internal", "api.internal", "svc.internal",
  "internal.example", "acme.internal", "corp.example", "example.internal",
]);

const GENERIC_RULES = [
  { id: "macos-user-path", sev: "HIGH", re: /\/Users\/[A-Za-z0-9._-]+/g },
  { id: "windows-user-path", sev: "HIGH", re: /C:\\Users\\[A-Za-z0-9._-]+/gi },
  { id: "linux-home-path", sev: "MEDIUM", re: /\/home\/[A-Za-z0-9._-]+/g },
  {
    id: "email-address",
    sev: "HIGH",
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    id: "phone-india",
    sev: "HIGH",
    re: /(?:\+91[\s-]?)[6-9]\d{4}[\s-]?\d{5}(?!\d)/g,
  },
  {
    id: "phone-international",
    sev: "MEDIUM",
    re: /\+(?!1[\s-]?555[\s-]?\d{3})(?:[1-9]\d{0,2})[\s.-]?\(?\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{4}(?!\d)/g,
  },
  {
    id: "private-ip-review",
    sev: "LOW",
    re: /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/g,
  },
  {
    id: "personal-linkedin-url",
    sev: "HIGH",
    re: /https?:\/\/(?:www\.)?linkedin\.com\/in\/(?!example(?:-profile)?\b)[A-Za-z0-9_.-]+/gi,
  },
  {
    id: "personal-jsonld",
    sev: "HIGH",
    re: /"@type"\s*:\s*"Person"/g,
  },
  {
    id: "sourcemap-reference",
    sev: "HIGH",
    re: /\/\/# sourceMappingURL=[^\s]+\.map/g,
  },
];

function parseArgs(argv) {
  const opts = {
    mode: "repo",
    ci: false,
    strict: false,
    range: "",
    filesOnly: false,
    stdinPush: false,
  };
  for (const arg of argv) {
    if (arg.startsWith("--mode=")) opts.mode = arg.slice(7);
    else if (arg === "--ci") opts.ci = true;
    else if (arg === "--strict") opts.strict = true;
    else if (arg.startsWith("--range=")) opts.range = arg.slice(8);
    else if (arg === "--files-only") opts.filesOnly = true;
    else if (arg === "--stdin-push") opts.stdinPush = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: privacy-scan.mjs --mode=repo|staged|push|out [--ci] [--strict] [--range=A..B] [--stdin-push]");
      process.exit(0);
    }
  }
  if (!["repo", "staged", "push", "out"].includes(opts.mode)) {
    console.error(`[ERROR] Unknown mode: ${opts.mode}`);
    process.exit(2);
  }
  return opts;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadConfig(opts) {
  const configPath = process.env.PRIVACY_CONFIG_PATH || LOCAL_CONFIG_PATH;
  if (!fs.existsSync(configPath)) {
    if (opts.ci) {
      return {
        personalNames: [],
        usernames: [],
        locations: [],
        roles: [],
        employers: [],
        internalDomains: [],
        infrastructureIdentifiers: [],
        profileUrls: [],
        personalEmails: [],
        allowedEmailDomains: DEFAULT_ALLOWED_EMAIL_DOMAINS,
        allowedPlaceholderEmails: DEFAULT_ALLOWED_PLACEHOLDER_EMAILS,
        allowedInternalDomains: DEFAULT_ALLOWED_INTERNAL_DOMAINS,
        isLocalLoaded: false,
      };
    }
    console.error(
      `[ERROR] Missing required local privacy configuration: ${path.relative(ROOT, configPath)}\n` +
        `Copy security/privacy.example.json to .security-local/privacy.json and populate it with your private identifiers,\n` +
        `or pass --ci when running in a generic CI environment.`
    );
    process.exit(2);
  }

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch (err) {
    console.error(`[ERROR] Invalid JSON in local privacy configuration (${path.relative(ROOT, configPath)}): ${err.message}`);
    process.exit(2);
  }

  const arr = (k) => (Array.isArray(raw[k]) ? raw[k].filter((v) => typeof v === "string" && v.trim().length > 0) : []);
  return {
    personalNames: arr("personalNames"),
    usernames: arr("usernames"),
    locations: arr("locations"),
    roles: arr("roles"),
    employers: arr("employers"),
    internalDomains: arr("internalDomains"),
    infrastructureIdentifiers: arr("infrastructureIdentifiers"),
    profileUrls: arr("profileUrls"),
    personalEmails: arr("personalEmails"),
    allowedEmailDomains: new Set([...DEFAULT_ALLOWED_EMAIL_DOMAINS, ...arr("allowedEmailDomains").map((d) => d.toLowerCase())]),
    allowedPlaceholderEmails: new Set([...DEFAULT_ALLOWED_PLACEHOLDER_EMAILS, ...arr("allowedPlaceholderEmails").map((e) => e.toLowerCase())]),
    allowedInternalDomains: new Set([...DEFAULT_ALLOWED_INTERNAL_DOMAINS, ...arr("allowedInternalDomains").map((d) => d.toLowerCase())]),
    isLocalLoaded: true,
  };
}

function buildLocalRules(cfg) {
  const rules = [];
  const addTerms = (id, sev, terms, wordBoundary = true) => {
    for (const term of terms) {
      const escaped = escapeRegex(term.trim());
      if (!escaped) continue;
      const pattern = wordBoundary ? `\\b${escaped}\\b` : escaped;
      rules.push({ id, sev, re: new RegExp(pattern, "gi") });
    }
  };
  addTerms("local-personal-name", "CRITICAL", cfg.personalNames, true);
  addTerms("local-username", "HIGH", cfg.usernames, true);
  addTerms("local-location", "HIGH", cfg.locations, true);
  addTerms("local-role", "HIGH", cfg.roles, false);
  addTerms("local-employer", "CRITICAL", cfg.employers, true);
  addTerms("local-internal-domain", "HIGH", cfg.internalDomains, false);
  addTerms("local-infra-id", "HIGH", cfg.infrastructureIdentifiers, false);
  addTerms("local-profile-url", "CRITICAL", cfg.profileUrls, false);
  addTerms("local-personal-email", "CRITICAL", cfg.personalEmails, false);
  return rules;
}

function isBinaryBuffer(buf) {
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function isAllowedEmail(email, cfg) {
  const lower = email.toLowerCase();
  if (cfg.allowedPlaceholderEmails.has(lower)) return true;
  const dom = lower.split("@")[1] || "";
  if (cfg.allowedEmailDomains.has(dom)) return true;
  if (cfg.allowedInternalDomains.has(dom)) return true;
  if (dom.endsWith(".example") || dom.endsWith(".test") || dom.endsWith(".local") || dom.endsWith(".invalid")) return true;
  if (/\.(?:png|jpg|jpeg|svg|webp|woff2?|css|js|ts|mjs|json)$/.test(dom)) return true;
  // Filter obvious fake npm/package or code patterns
  if (/^@|^\./.test(lower)) return true;
  return false;
}

function checkFilename(relPath, mode, findings) {
  const normalized = relPath.replace(/\\/g, "/");
  for (const rule of SENSITIVE_FILE_PATTERNS) {
    if (rule.re.test(normalized)) {
      findings.push({
        sev: rule.sev,
        rule: `sensitive-file:${rule.id}`,
        file: normalized,
        line: 0,
        note: "prohibited or sensitive file path",
      });
    }
  }
  if (mode === "staged" || mode === "push") {
    for (const rule of BUILD_ARTIFACT_PATTERNS) {
      if (rule.re.test(normalized)) {
        findings.push({
          sev: rule.sev,
          rule: `artifact:${rule.id}`,
          file: normalized,
          line: 0,
          note: "build artifact should not be committed",
        });
      }
    }
  }
  if (mode === "out") {
    if (/\.map$/i.test(normalized)) {
      findings.push({
        sev: "HIGH",
        rule: "out:sourcemap-file",
        file: normalized,
        line: 0,
        note: "source map exposed in static export",
      });
    }
    if (/(?:^|\/)(?:\.env|\.DS_Store|\.git|credentials\.json)/i.test(normalized)) {
      findings.push({
        sev: "CRITICAL",
        rule: "out:unexpected-private-file",
        file: normalized,
        line: 0,
        note: "unexpected private file in static export",
      });
    }
  }
}

function scanContent(relPath, buf, cfg, localRules, mode, findings) {
  const normalized = relPath.replace(/\\/g, "/");
  const ext = path.extname(normalized).toLowerCase();
  if (BINARY_EXTS.has(ext) || isBinaryBuffer(buf)) return;
  if (normalized === "package-lock.json") return;
  if (normalized === "security/privacy.example.json") return;
  if (normalized === "scripts/security/privacy-scan.mjs") return;
  if (normalized === "tests/security/privacy-and-hooks.test.mjs") return;

  const text = buf.toString("utf8");
  const lines = text.split(/\r?\n/);
  const rules = [...localRules, ...GENERIC_RULES];

  // Check if file is in educational content (some generic rules like private IPs are informational)
  const isEducational = normalized.startsWith("content/") || normalized.startsWith("docs/");
  const isOut = mode === "out";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length > 200000) continue;

    for (const rule of rules) {
      // Skip noisy generic rules in generated bundles/content where handled separately
      if (rule.id === "sourcemap-reference" && !isOut) continue;
      if (rule.id === "private-ip-review" && (isEducational || isOut)) continue;
      if (rule.id === "phone-international" && isOut) continue;
      // Avoid flagging the example placeholder in non-local documentation/code about the rule itself
      if (rule.id === "personal-jsonld" && (normalized.startsWith("tests/") || normalized.startsWith("docs/") || normalized.endsWith(".md"))) {
        continue;
      }

      const scanLine =
        rule.id === "email-address"
          ? line.replace(/\\[nrt](?=[A-Za-z0-9._%+-]*@)/g, " ")
          : line;
      rule.re.lastIndex = 0;
      let match;
      while ((match = rule.re.exec(scanLine)) !== null) {
        const val = match[0];
        if (rule.id === "email-address" && isAllowedEmail(val, cfg)) continue;
        if (rule.id === "personal-linkedin-url" && /\/in\/(?:johndoe|john-doe|alice|bob|jane|username|your-profile|profile)\b/i.test(val)) continue;
        if (rule.id === "macos-user-path" && /\/Users\/(?:alice|bob|username|user|example|yourname|<|\$|\{)/i.test(val)) continue;
        if (rule.id === "windows-user-path" && /\\Users\\(?:alice|bob|username|user|example|yourname|<|\$|\{)/i.test(val)) continue;
        if (rule.id === "linux-home-path" && /\/home\/(?:runner|ubuntu|node|app|user|alice|bob|example|username|<|\$|\{)/i.test(val)) continue;
        if (rule.id === "phone-india" && /\+91[\s-]?98765[\s-]?43210|\+91[\s-]?90000[\s-]?00000/.test(val)) continue;

        const sev = isEducational && rule.id === "email-address" ? "MEDIUM" : rule.sev;
        findings.push({
          sev,
          rule: rule.id,
          file: normalized,
          line: i + 1,
          note: `redacted (len=${val.length})`,
        });
        // Limit duplicate hits per rule per line to avoid flooding
        if (line.length > 2000) break;
      }
    }
  }
}

function runGit(args, opts = {}) {
  return execFileSync("git", args, {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
}

function walkDir(dir, skipDirs, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      // Do not follow symlinks outside repo; report them safely
      results.push({ full, isSymlink: true });
    } else if (entry.isDirectory()) {
      walkDir(full, skipDirs, results);
    } else if (entry.isFile()) {
      results.push({ full, isSymlink: false });
    }
  }
  return results;
}

function scanRepo(cfg, localRules, opts, findings) {
  const entries = walkDir(ROOT, SKIP_DIRS_REPO);
  for (const entry of entries) {
    const rel = path.relative(ROOT, entry.full);
    if (entry.isSymlink) {
      findings.push({
        sev: "MEDIUM",
        rule: "symlink-review",
        file: rel,
        line: 0,
        note: "symbolic link skipped (review target manually)",
      });
      continue;
    }
    checkFilename(rel, "repo", findings);
    if (opts.filesOnly) continue;
    let buf;
    try {
      buf = fs.readFileSync(entry.full);
    } catch {
      continue;
    }
    scanContent(rel, buf, cfg, localRules, "repo", findings);
  }
  // Also explicitly check .security-local is ignored and not tracked
  try {
    const tracked = runGit(["ls-files", "--", ".security-local", ".security-reports"], { encoding: "utf8" }).trim();
    if (tracked) {
      for (const f of tracked.split("\n")) {
        checkFilename(f, "staged", findings);
      }
    }
  } catch {
    // ignore if git unavailable
  }
}

function scanOut(cfg, localRules, opts, findings) {
  const outDir = path.join(ROOT, "out");
  if (!fs.existsSync(outDir)) {
    console.error("[ERROR] out/ directory does not exist. Run `npm run build` first.");
    process.exit(2);
  }
  const entries = walkDir(outDir, new Set());
  for (const entry of entries) {
    const rel = path.relative(outDir, entry.full);
    if (entry.isSymlink) {
      findings.push({
        sev: "HIGH",
        rule: "out:symlink",
        file: `out/${rel}`,
        line: 0,
        note: "unexpected symlink in static export",
      });
      continue;
    }
    checkFilename(rel, "out", findings);
    if (opts.filesOnly) continue;
    let buf;
    try {
      buf = fs.readFileSync(entry.full);
    } catch {
      continue;
    }
    scanContent(`out/${rel}`, buf, cfg, localRules, "out", findings);
  }
}

function scanStaged(cfg, localRules, opts, findings) {
  const out = runGit(["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMRT"]);
  const files = out.toString("utf8").split("\0").filter(Boolean);
  for (const rel of files) {
    checkFilename(rel, "staged", findings);
    if (opts.filesOnly) continue;
    let modeStr = "";
    try {
      modeStr = runGit(["ls-files", "--stage", "--", rel], { encoding: "utf8" }).trim().split(/\s+/)[0] || "";
    } catch {
      // ignore
    }
    if (modeStr === "120000") {
      findings.push({
        sev: "MEDIUM",
        rule: "staged-symlink",
        file: rel,
        line: 0,
        note: "staged symbolic link skipped (verify target)",
      });
      continue;
    }
    // Always inspect the actual Git index blob (:<path>), never the working tree!
    let buf;
    try {
      buf = runGit(["show", `:${rel}`]);
    } catch {
      continue;
    }
    scanContent(rel, buf, cfg, localRules, "staged", findings);
  }
}

function getPushCommitRanges(opts) {
  if (opts.range) return [opts.range];
  const ranges = [];
  if (opts.stdinPush) {
    const stdin = fs.readFileSync(0, "utf8").trim();
    if (!stdin) return [];
    for (const line of stdin.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length !== 4) continue;
      const [, localSha, , remoteSha] = parts;
      if (localSha === ZERO_SHA) continue; // branch deletion
      if (remoteSha === ZERO_SHA) {
        ranges.push(localSha); // new branch or initial push: inspect all reachable commits
      } else {
        ranges.push(`${remoteSha}..${localSha}`);
      }
    }
    return ranges;
  }
  return ["HEAD"];
}

function scanPush(cfg, localRules, opts, findings) {
  const ranges = getPushCommitRanges(opts);
  const seenCommits = new Set();
  for (const range of ranges) {
    let commitsOut;
    try {
      commitsOut = runGit(["rev-list", range], { encoding: "utf8" }).trim();
    } catch {
      continue;
    }
    if (!commitsOut) continue;
    for (const commit of commitsOut.split(/\r?\n/).filter(Boolean)) {
      if (seenCommits.has(commit)) continue;
      seenCommits.add(commit);
      // Inspect every added/modified file in this specific commit (catches add-then-remove!)
      const filesOut = runGit(["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-z", "--diff-filter=ACMRT", commit]);
      const files = filesOut.toString("utf8").split("\0").filter(Boolean);
      for (const rel of files) {
        const displayPath = `${commit.slice(0, 7)}:${rel}`;
        const fileFindings = [];
        checkFilename(rel, "push", fileFindings);
        for (const ff of fileFindings) {
          findings.push({ ...ff, file: displayPath });
        }
        if (opts.filesOnly) continue;
        let buf;
        try {
          buf = runGit(["show", `${commit}:${rel}`]);
        } catch {
          continue;
        }
        const contentFindings = [];
        scanContent(rel, buf, cfg, localRules, "push", contentFindings);
        for (const cf of contentFindings) {
          findings.push({ ...cf, file: displayPath });
        }
      }
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = loadConfig(opts);
  const localRules = buildLocalRules(cfg);
  const findings = [];

  if (opts.mode === "repo") scanRepo(cfg, localRules, opts, findings);
  else if (opts.mode === "staged") scanStaged(cfg, localRules, opts, findings);
  else if (opts.mode === "push") scanPush(cfg, localRules, opts, findings);
  else if (opts.mode === "out") scanOut(cfg, localRules, opts, findings);

  // Deduplicate identical findings
  const seen = new Set();
  const unique = [];
  for (const f of findings) {
    const k = `${f.sev}|${f.rule}|${f.file}|${f.line}`;
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(f);
  }

  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const f of unique) {
    counts[f.sev] = (counts[f.sev] || 0) + 1;
  }

  console.log(
    `[privacy-scan] mode=${opts.mode} rules=${cfg.isLocalLoaded ? "local+generic" : "generic-ci"} ` +
      `findings: CRITICAL=${counts.CRITICAL} HIGH=${counts.HIGH} MEDIUM=${counts.MEDIUM} LOW=${counts.LOW}`
  );

  for (const f of unique.slice(0, 100)) {
    const loc = f.line > 0 ? `${f.file}:${f.line}` : f.file;
    console.log(`  [${f.sev}] ${f.rule} ${loc} — ${f.note}`);
  }
  if (unique.length > 100) {
    console.log(`  ... (${unique.length - 100} more findings omitted)`);
  }

  const blocking =
    counts.CRITICAL > 0 ||
    counts.HIGH > 0 ||
    (opts.strict && counts.MEDIUM > 0);

  if (blocking) {
    console.error("[privacy-scan] BLOCKED: Resolve or narrowly review flagged findings before continuing.");
    process.exit(1);
  }
  console.log("[privacy-scan] PASS");
}

main();
