import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const REPO_ROOT = process.cwd();
const REAL_GITLEAKS = path.join(REPO_ROOT, ".security-local", "bin", process.platform === "win32" ? "gitleaks.exe" : "gitleaks");

function hasGitleaks() {
  if (fs.existsSync(REAL_GITLEAKS)) return REAL_GITLEAKS;
  const res = spawnSync(process.platform === "win32" ? "where" : "which", ["gitleaks"], { encoding: "utf8" });
  return res.status === 0 && res.stdout.trim() ? res.stdout.trim().split(/\r?\n/)[0] : null;
}

function createTempRepo({ withLocalConfig = true, withGitleaks = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sp-sec-test-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "--local", "user.name", "ScalePatterns"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "--local", "user.email", "0+scalepatterns@users.noreply.github.com"], { cwd: dir, stdio: "ignore" });

  // Copy security scripts, config, and hooks into disposable repo
  fs.mkdirSync(path.join(dir, "scripts", "security"), { recursive: true });
  for (const f of ["privacy-scan.mjs", "gitleaks-run.mjs", "verify-identity.mjs", "setup-hooks.mjs"]) {
    fs.copyFileSync(
      path.join(REPO_ROOT, "scripts", "security", f),
      path.join(dir, "scripts", "security", f)
    );
  }
  fs.copyFileSync(path.join(REPO_ROOT, ".gitleaks.toml"), path.join(dir, ".gitleaks.toml"));
  fs.copyFileSync(path.join(REPO_ROOT, ".gitignore"), path.join(dir, ".gitignore"));

  fs.mkdirSync(path.join(dir, ".githooks"), { recursive: true });
  for (const h of ["pre-commit", "pre-push"]) {
    const dest = path.join(dir, ".githooks", h);
    fs.copyFileSync(path.join(REPO_ROOT, ".githooks", h), dest);
    fs.chmodSync(dest, 0o755);
  }
  execFileSync("git", ["config", "--local", "core.hooksPath", ".githooks"], { cwd: dir, stdio: "ignore" });

  if (withLocalConfig) {
    fs.mkdirSync(path.join(dir, ".security-local"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".security-local", "privacy.json"),
      JSON.stringify({
        personalNames: ["Zaphod Fictional"],
        usernames: ["fictionaluser99"],
        locations: ["New Exampleton"],
        employers: ["Contoso Fictional Labs"],
        internalDomains: ["corp.contoso-fictional.invalid"],
        infrastructureIdentifiers: ["acct-999888777666"],
        profileUrls: ["https://www.linkedin.com/in/zaphod-fictional"],
        personalEmails: ["zaphod.private@fictional-mail.org"],
      }, null, 2)
    );
  }

  if (withGitleaks) {
    const bin = hasGitleaks();
    if (bin) {
      fs.mkdirSync(path.join(dir, ".security-local", "bin"), { recursive: true });
      fs.symlinkSync(bin, path.join(dir, ".security-local", "bin", path.basename(bin)));
    }
  }

  return dir;
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function runPrivacy(dir, args, input) {
  return spawnSync("node", ["scripts/security/privacy-scan.mjs", ...args], {
    cwd: dir,
    encoding: "utf8",
    input,
  });
}

function runGitleaks(dir, args, { env, input } = {}) {
  return spawnSync(process.execPath, ["scripts/security/gitleaks-run.mjs", ...args], {
    cwd: dir,
    encoding: "utf8",
    env: env ?? process.env,
    input,
  });
}

test("privacy-scan blocks fictional personal email, Indian phone, local user paths, and configured identifiers", () => {
  const dir = createTempRepo({ withGitleaks: false });
  try {
    const cases = [
      ["email.txt", "Contact: alice.realperson" + "@" + "gmail.com\n", "email-address"],
      ["phone.txt", "Call +91 " + "98123 45678\n", "phone-india"],
      ["macpath.txt", "Path: " + "/Users/" + "jdoe/projects/app\n", "macos-user-path"],
      ["winpath.txt", "Path: " + "C:\\Users\\" + "jdoe\\code\n", "windows-user-path"],
      ["privname.txt", "Maintained by " + "Zaphod Fictional\n", "local-personal-name"],
      ["employer.txt", "Deployed at " + "Contoso Fictional Labs\n", "local-employer"],
    ];

    for (const [name, content, expectedRule] of cases) {
      fs.writeFileSync(path.join(dir, name), content);
      execFileSync("git", ["add", name], { cwd: dir, stdio: "ignore" });
      const res = runPrivacy(dir, ["--mode=staged"]);
      assert.equal(res.status, 1, `Expected ${name} to be blocked`);
      assert.ok(res.stdout.includes(expectedRule), `Expected rule ${expectedRule} in output for ${name}`);
      // Ensure raw sensitive value is never echoed
      assert.ok(!res.stdout.includes(content.trim()), `Raw value leaked in output for ${name}`);
      execFileSync("git", ["reset", "--hard"], { cwd: dir, stdio: "ignore" });
      fs.rmSync(path.join(dir, name), { force: true });
    }
  } finally {
    cleanup(dir);
  }
});

test("privacy-scan blocks staged .env file and force-added sensitive files", () => {
  const dir = createTempRepo({ withGitleaks: false });
  try {
    fs.writeFileSync(path.join(dir, ".env"), "APP_MODE=local\n");
    execFileSync("git", ["add", "-f", ".env"], { cwd: dir, stdio: "ignore" });
    const res1 = runPrivacy(dir, ["--mode=staged"]);
    assert.equal(res1.status, 1);
    assert.ok(res1.stdout.includes("sensitive-file:env-file"));

    execFileSync("git", ["rm", "--cached", ".env"], { cwd: dir, stdio: "ignore" });
    fs.rmSync(path.join(dir, ".env"));

    fs.writeFileSync(path.join(dir, "secrets.json"), "{}\n");
    execFileSync("git", ["add", "-f", "secrets.json"], { cwd: dir, stdio: "ignore" });
    const res2 = runPrivacy(dir, ["--mode=staged"]);
    assert.equal(res2.status, 1);
    assert.ok(res2.stdout.includes("sensitive-file:credentials-json"));
  } finally {
    cleanup(dir);
  }
});

test("privacy-scan detects staged identifier even after removed from working tree", () => {
  const dir = createTempRepo({ withGitleaks: false });
  try {
    const file = path.join(dir, "notes.md");
    fs.writeFileSync(file, "Owner: " + "Zaphod Fictional\n");
    execFileSync("git", ["add", "notes.md"], { cwd: dir, stdio: "ignore" });
    // Now sanitize working copy WITHOUT re-staging
    fs.writeFileSync(file, "Owner: ScalePatterns\n");
    const res = runPrivacy(dir, ["--mode=staged"]);
    assert.equal(res.status, 1, "Staged index blob must still be blocked");
    assert.ok(res.stdout.includes("local-personal-name"));
  } finally {
    cleanup(dir);
  }
});

test("privacy-scan fails loudly when local config is missing (without --ci)", () => {
  const dir = createTempRepo({ withLocalConfig: false, withGitleaks: false });
  try {
    fs.writeFileSync(path.join(dir, "ok.md"), "Clean content.\n");
    const res = runPrivacy(dir, ["--mode=repo"]);
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes("Missing required local privacy configuration"));
    // Generic CI mode succeeds without local config
    const ciRes = runPrivacy(dir, ["--mode=repo", "--ci"]);
    assert.equal(ciRes.status, 0);
  } finally {
    cleanup(dir);
  }
});

test("privacy-scan permits legitimate educational examples, templates, source, and docs", () => {
  const dir = createTempRepo({ withGitleaks: false });
  try {
    fs.mkdirSync(path.join(dir, "content"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".env.example"), "NEXT_PUBLIC_SITE_URL=https://scalepatterns.in\n");
    fs.writeFileSync(
      path.join(dir, "content", "sample.md"),
      "Example email: user@example.com or a@b.com\n" +
        "Example db host: postgresql://app_user@db.internal:5432/orders\n" +
        "Example phone: +91 98765 43210\n"
    );
    fs.writeFileSync(path.join(dir, "README.md"), "# ScalePatterns\nIndependent educational platform.\n");
    execFileSync("git", ["add", ".env.example", "content/sample.md", "README.md"], { cwd: dir, stdio: "ignore" });
    const res = runPrivacy(dir, ["--mode=staged"]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
  } finally {
    cleanup(dir);
  }
});

test("gitleaks-run fails loudly when Gitleaks binary is missing", () => {
  const dir = createTempRepo({ withGitleaks: false });
  try {
    const res = runGitleaks(dir, ["--mode=repo"], { env: { PATH: "/nonexistent" } });
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes("Gitleaks is required"));
  } finally {
    cleanup(dir);
  }
});

test("gitleaks-run blocks dummy API key, synthetic private key, and dummy DB credential URL", { skip: !hasGitleaks() }, () => {
  const dir = createTempRepo({ withGitleaks: true });
  try {
    // Dynamically assembled synthetic test tokens so this test file contains no literal matches
    const dummyAwsKey = "AKIA" + "QAZXSWEDCVFR1234";
    const dummyPrivKey =
      "-----BEGIN " + "RSA PRIVATE KEY-----\n" +
      "MIIEowIBAAKCAQEAsyntheticFakeKeyMaterialForTestingOnly0123456789\n" +
      "-----END " + "RSA PRIVATE KEY-----\n";
    const dummyDbUrl = "postgres://" + "demo_user" + ":" + "SuperFakePass123" + "@db.prod.example.org:5432/main";

    for (const [name, content] of [
      ["aws.txt", `KEY=${dummyAwsKey}\n`],
      ["key.txt", dummyPrivKey],
      ["db.txt", `DATABASE_URL=${dummyDbUrl}\n`],
    ]) {
      fs.writeFileSync(path.join(dir, name), content);
      execFileSync("git", ["add", name], { cwd: dir, stdio: "ignore" });
      const res = runGitleaks(dir, ["--mode=staged"]);
      assert.notEqual(res.status, 0, `Expected Gitleaks to block ${name}`);
      // Ensure redacted output never contains full raw secret
      assert.ok(!(res.stdout + res.stderr).includes(dummyDbUrl), "Raw DB URL leaked");
      execFileSync("git", ["reset", "--hard"], { cwd: dir, stdio: "ignore" });
      fs.rmSync(path.join(dir, name), { force: true });
    }
  } finally {
    cleanup(dir);
  }
});

test("push scan catches secret and private identifier introduced and removed across outgoing commits", { skip: !hasGitleaks() }, () => {
  const dir = createTempRepo({ withGitleaks: true });
  try {
    // Commit 1: introduces synthetic secret + configured private name (using --no-verify to simulate bypass)
    const dummyAwsKey = "AKIA" + "QAZXSWEDCVFR1234";
    fs.writeFileSync(path.join(dir, "leak.txt"), `AWS_KEY=${dummyAwsKey}\nAuthor: Zaphod Fictional\n`);
    execFileSync("git", ["add", "leak.txt"], { cwd: dir, stdio: "ignore" });
    execFileSync("git", ["commit", "--no-verify", "-m", "Add temp file"], { cwd: dir, stdio: "ignore" });

    // Commit 2: removes the file
    execFileSync("git", ["rm", "leak.txt"], { cwd: dir, stdio: "ignore" });
    fs.writeFileSync(path.join(dir, "clean.md"), "# Clean\n");
    execFileSync("git", ["add", "clean.md"], { cwd: dir, stdio: "ignore" });
    execFileSync("git", ["commit", "--no-verify", "-m", "Remove temp file"], { cwd: dir, stdio: "ignore" });

    const headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
    const zeroSha = "0000000000000000000000000000000000000000";
    const pushLine = `refs/heads/main ${headSha} refs/heads/main ${zeroSha}\n`;

    const glRes = runGitleaks(dir, ["--mode=push", "--stdin-push"], { input: pushLine });
    assert.notEqual(glRes.status, 0, "Gitleaks push scan must detect secret removed in later commit");

    const prRes = runPrivacy(dir, ["--mode=push", "--stdin-push"], pushLine);
    assert.equal(prRes.status, 1, "Privacy push scan must detect identifier removed in later commit");
    assert.ok(prRes.stdout.includes("local-personal-name"));
  } finally {
    cleanup(dir);
  }
});
