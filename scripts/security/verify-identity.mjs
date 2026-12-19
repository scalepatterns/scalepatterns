#!/usr/bin/env node
/**
 * Validates repository Git identity without printing raw personal emails.
 */
import { execFileSync } from "node:child_process";

function getGitConfig(key) {
  try {
    return execFileSync("git", ["config", "--get", key], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

const name = getGitConfig("user.name");
const email = getGitConfig("user.email");
const isCi = process.env.CI === "true";

if (!name) {
  console.error("[identity] ERROR: Git user.name is not set. Run: git config --local user.name \"ScalePatterns\"");
  process.exit(1);
}

if (!email) {
  console.error(
    "[identity] ERROR: Git user.email is not set.\n" +
      "Set your GitHub noreply email locally:\n" +
      "  git config --local user.email \"<id>+<username>@users.noreply.github.com\""
  );
  process.exit(1);
}

const isNoReply = email.toLowerCase().endsWith("@users.noreply.github.com");
if (!isNoReply && !isCi) {
  console.error(
    "[identity] BLOCKED: Configured Git user.email does not end with @users.noreply.github.com.\n" +
      "To avoid publishing a personal email in commit history, set your GitHub noreply email locally:\n" +
      "  git config --local user.email \"<id>+<username>@users.noreply.github.com\""
  );
  process.exit(1);
}

console.log(`[identity] PASS (user.name=${name}, noreply=${isNoReply})`);
