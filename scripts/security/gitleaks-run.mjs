#!/usr/bin/env node
/**
 * Cross-platform Gitleaks runner for ScalePatterns.
 * Fails loudly when Gitleaks is missing (never silently skips).
 * Always passes --redact so raw secrets never appear in terminal output.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";

const ROOT = process.cwd();
const CONFIG = path.join(ROOT, ".gitleaks.toml");
const LOCAL_BIN = path.join(ROOT, ".security-local", "bin", process.platform === "win32" ? "gitleaks.exe" : "gitleaks");
const ZERO_SHA = "0000000000000000000000000000000000000000";

function resolveGitleaks() {
  if (fs.existsSync(LOCAL_BIN)) return LOCAL_BIN;
  const check = spawnSync(process.platform === "win32" ? "where" : "which", ["gitleaks"], { encoding: "utf8" });
  if (check.status === 0 && check.stdout.trim()) {
    return check.stdout.trim().split(/\r?\n/)[0];
  }
  console.error(
    "[ERROR] Gitleaks is required but was not found in .security-local/bin/gitleaks or PATH.\n" +
      "Install Gitleaks v8.30.1 (see docs/security/local-security-setup.md) and retry."
  );
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { mode: "repo", stdinPush: false, range: "" };
  for (const arg of argv) {
    if (arg.startsWith("--mode=")) opts.mode = arg.slice(7);
    else if (arg === "--stdin-push") opts.stdinPush = true;
    else if (arg.startsWith("--range=")) opts.range = arg.slice(8);
  }
  return opts;
}

function run(bin, args) {
  const res = spawnSync(bin, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });
  if (res.error) {
    console.error(`[ERROR] Failed to execute Gitleaks: ${res.error.message}`);
    process.exit(2);
  }
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const bin = resolveGitleaks();
  if (!fs.existsSync(CONFIG)) {
    console.error("[ERROR] Missing .gitleaks.toml configuration file.");
    process.exit(2);
  }

  if (opts.mode === "repo") {
    // Scan working directory without relying on git history
    run(bin, ["dir", ".", "--config", CONFIG, "--redact", "--no-banner"]);
  } else if (opts.mode === "staged") {
    run(bin, ["git", "--staged", "--config", CONFIG, "--redact", "--no-banner"]);
  } else if (opts.mode === "history") {
    // Empty repo with no commits yet is valid before first commit
    try {
      execFileSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: ROOT, stdio: "ignore" });
    } catch {
      console.log("[gitleaks] No commits in repository yet; history scan skipped (run repo/staged scan).");
      return;
    }
    run(bin, ["git", "--config", CONFIG, "--redact", "--no-banner"]);
  } else if (opts.mode === "push") {
    if (opts.range) {
      run(bin, ["git", `--log-opts=${opts.range}`, "--config", CONFIG, "--redact", "--no-banner"]);
      return;
    }
    if (opts.stdinPush) {
      const stdin = fs.readFileSync(0, "utf8").trim();
      if (!stdin) return;
      for (const line of stdin.split(/\r?\n/)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length !== 4) continue;
        const [, localSha, , remoteSha] = parts;
        if (localSha === ZERO_SHA) continue;
        if (remoteSha === ZERO_SHA) {
          // New branch or initial push: scan all commits reachable from localSha
          run(bin, ["git", `--log-opts=${localSha}`, "--config", CONFIG, "--redact", "--no-banner"]);
        } else {
          run(bin, ["git", `--log-opts=${remoteSha}..${localSha}`, "--config", CONFIG, "--redact", "--no-banner"]);
        }
      }
      return;
    }
    run(bin, ["git", "--config", CONFIG, "--redact", "--no-banner"]);
  } else {
    console.error(`[ERROR] Unknown mode: ${opts.mode}`);
    process.exit(2);
  }
}

main();
