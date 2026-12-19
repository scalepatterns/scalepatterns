#!/usr/bin/env node
/**
 * Repository-local Git hook installer for ScalePatterns.
 * Does NOT modify global Git configuration.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const HOOKS_DIR = path.join(ROOT, ".githooks");

function main() {
  const gitRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();

  if (path.resolve(gitRoot) !== path.resolve(ROOT)) {
    console.error(
      `[security:setup] ERROR: Git root (${gitRoot}) does not match project root (${ROOT}).\n` +
        `Refusing to modify parent repository hooks configuration.`
    );
    process.exit(1);
  }

  for (const hook of ["pre-commit", "pre-push"]) {
    const p = path.join(HOOKS_DIR, hook);
    if (!fs.existsSync(p)) {
      console.error(`[security:setup] ERROR: Missing hook file: .githooks/${hook}`);
      process.exit(1);
    }
    fs.chmodSync(p, 0o755);
  }

  execFileSync("git", ["config", "--local", "core.hooksPath", ".githooks"], {
    cwd: ROOT,
    stdio: "inherit",
  });

  console.log("[security:setup] Installed repository-local Git hooks (.githooks).");
  console.log(
    "[security:setup] Reminder: Local Git hooks can be bypassed with --no-verify. " +
      "Keep GitHub Actions security checks and branch protection enabled on the remote."
  );

  const localPrivacy = path.join(ROOT, ".security-local", "privacy.json");
  if (!fs.existsSync(localPrivacy)) {
    console.warn(
      "[security:setup] WARNING: .security-local/privacy.json is missing. " +
        "Copy security/privacy.example.json to .security-local/privacy.json before committing."
    );
  }
}

main();
