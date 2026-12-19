# Local Security Setup

This guide covers setting up reproducible secret scanning, privacy scanning, and Git hooks on macOS and Linux (including Ubuntu CI runners).

## Prerequisites

- **Node.js 20.9+** and **npm**
- **Git**
- **Gitleaks v8.30.1** (MIT licensed, open source)

## 1. Install Gitleaks v8.30.1

### Option A — Repository-local binary (recommended, no sudo required)

On **macOS (Apple Silicon / arm64)**:

```bash
mkdir -p .security-local/bin
curl -fsSL -o .security-local/gitleaks.tar.gz \
  "https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_darwin_arm64.tar.gz"
echo "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5  .security-local/gitleaks.tar.gz" | shasum -a 256 -c -
tar -xzf .security-local/gitleaks.tar.gz -C .security-local/bin gitleaks
chmod 755 .security-local/bin/gitleaks
rm -f .security-local/gitleaks.tar.gz
.security-local/bin/gitleaks version
```

On **Ubuntu Linux (x64)**:

```bash
curl -fsSL -o /tmp/gitleaks.tar.gz \
  "https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz"
echo "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb  /tmp/gitleaks.tar.gz" | sha256sum -c -
tar -xzf /tmp/gitleaks.tar.gz -C /usr/local/bin gitleaks
rm -f /tmp/gitleaks.tar.gz
gitleaks version
```

### Option B — Homebrew (macOS)

```bash
brew install gitleaks
```

The wrapper (`scripts/security/gitleaks-run.mjs`) checks `.security-local/bin/gitleaks` first and falls back to `PATH`. If neither is present, protected commands exit with status `2` and never silently skip scanning.

## 2. Configure Private Privacy Rules

Create the local-only configuration file (already excluded by `.gitignore`):

```bash
mkdir -p .security-local
cp security/privacy.example.json .security-local/privacy.json
chmod 600 .security-local/privacy.json
```

Populate `.security-local/privacy.json` with your private identifiers (real name, OS username, GitHub username, city, role title, employer names, internal domains, private profile URLs, personal emails). Never place real personal identifiers in `security/privacy.example.json`, tests, or docs.

## 3. Configure Repository-Local Git Identity

Use a privacy-safe identity so personal email addresses are never written into commit metadata:

```bash
git config --local user.name "ScalePatterns"
git config --local user.email "<id>+<username>@users.noreply.github.com"
```

## 4. Install Git Hooks

```bash
npm run security:setup
```

This sets repository-local `core.hooksPath` to `.githooks` (it does **not** touch global Git config).

- **`pre-commit`**: Blocks sensitive files, build artifacts, prohibited local configs, privacy findings, and secrets in the **Git index** (including partially staged files and force-added files).
- **`pre-push`**: Validates Git noreply identity and scans all outgoing commits (including initial pushes and new branches) so secrets added and removed within a push range are caught.

> **Important:** Local Git hooks can be bypassed with `git commit --no-verify` or `git push --no-verify`. Always keep GitHub Actions checks and remote branch protection / rulesets enabled.

## 5. Handling Educational Examples & False Positives

- Always use clearly fictional values (`example.com`, `example.org`, `db.internal`, `192.0.2.x` / `198.51.100.x` / `203.0.113.x`, `+91 98765 43210`, `<YOUR_API_KEY>`).
- Never exclude entire directories such as `content/` or `*.md` from Gitleaks or the privacy scanner.
- Narrowly scope verified false positives in `.gitleaks.toml` with a comment explaining why each pattern is safe.
