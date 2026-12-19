---
slug: dependency-pinning
number: 335
title: Lockfiles & Dependency Pinning
track: security-engineering
summary: >-
  Using lockfiles and deterministic installs so builds use reviewed,
  reproducible dependency versions instead of floating releases.
prerequisites: []
related:
  - supply-chain-attacks
  - sboms
  - dependency-scanning
quiz:
  beginner:
    - question: What is the primary security purpose of a lockfile (e.g., `package-lock.json`)?
      options:
        - To encrypt source code
        - >-
          To capture exact resolved dependency versions and integrity hashes so
          builds are reproducible and don't silently pull unexpected releases
        - To disable unit tests in CI
        - To store database passwords
      answer: 1
      explanation: >-
        Lockfiles record the exact transitive dependency tree and checksums,
        preventing surprise version upgrades during CI builds.
    - question: >-
        Which npm command should CI pipelines run to enforce the exact versions
        recorded in `package-lock.json`?
      options:
        - "`npm install --force`"
        - "`npm ci`"
        - "`npm update --latest`"
        - "`npm audit fix --force`"
      answer: 1
      explanation: >-
        `npm ci` installs strictly from `package-lock.json` and fails if
        `package.json` and the lockfile are out of sync.
    - question: >-
        Does pinning a dependency version guarantee that the dependency is safe
        and vulnerability-free?
      options:
        - Yes, pinned versions cannot have CVEs
        - >-
          No; pinning improves predictability, but a pinned version can still
          contain known vulnerabilities or malicious code
        - Yes, lockfiles automatically patch CVEs
        - Yes, if the version number is greater than 1.0.0
      answer: 1
      explanation: >-
        Pinning prevents *unexpected* changes; you still need vulnerability
        scanning, SBOMs, and reviewed dependency updates to catch flaws in
        pinned versions.
  intermediate:
    - question: >-
        Why do lockfile integrity hashes (e.g., SHA-512 `integrity` fields)
        matter for security?
      options:
        - They speed up TypeScript compilation
        - >-
          They verify that the downloaded tarball matches the exact artifact
          resolved when the lockfile was generated, detecting registry tampering
        - They hide package names from attackers
        - They replace TLS certificates
      answer: 1
      explanation: >-
        Integrity checksums ensure a compromised mirror or registry cannot
        silently swap the contents of a pinned version.
    - question: >-
        What risk arises if an organization pins dependencies tightly but
        never updates them?
      options:
        - Builds become non-deterministic
        - >-
          Known vulnerabilities accumulate in stale pinned versions, making
          eventual upgrades large and risky
        - Lockfiles delete themselves
        - Package managers switch to HTTP
      answer: 1
      explanation: >-
        Pair lockfiles with automated, reviewed dependency update PRs
        (Dependabot/Renovate) and security scanning so fixes land continuously.
    - question: >-
        In Python or container builds, why should `pip install` or `apt-get`
        also use pinned versions/hashes?
      options:
        - >-
          Unpinned `pip install requests` or `FROM python:3.12` can pull
          different code on Monday vs Tuesday, breaking reproducibility and
          auditability
        - Python does not support lockfiles
        - Container images cannot be pinned
        - Pinned packages run on fewer CPU cores
      answer: 0
      explanation: >-
        Locking both application dependencies (`poetry.lock`, `uv.lock`,
        `requirements.txt --require-hashes`) and base image digests ensures full
        build reproducibility.
scenario:
  prompt: >
    A Node.js service has `^1.4.0` ranges in `package.json`, no
    `package-lock.json` committed to Git, and its CI pipeline runs `npm install`.
    Yesterday, a minor dependency released a compromised patch version, and your
    CI pipeline automatically pulled it into production.

    Explain how to fix this using lockfiles, deterministic CI installs, and
    safe update workflows.
  hints:
    - >-
      Commit `package-lock.json`, switch CI to `npm ci`, verify integrity
      hashes, disable lifecycle scripts if not needed (`--ignore-scripts`), and
      automate reviewed update PRs.
  answer: >
    1. **Commit Lockfile & Enforce Deterministic Installs:** Generate and commit
    `package-lock.json` to Git. Switch CI from `npm install` to `npm ci`, which
    installs exact versions, verifies integrity hashes, and fails if the
    lockfile is out of sync.

    2. **Pin Base Images & CI Actions:** Pin Docker base images by `@sha256`
    digest and GitHub Actions by commit SHA.

    3. **Controlled Updates & Scanning:** Configure Dependabot/Renovate to open
    reviewed PRs for dependency updates, run SCA/vulnerability scanning and full
    tests on each PR, and consider `--ignore-scripts` or cooldown periods (e.g.,
    waiting 24–72h for brand-new releases) to reduce exposure to freshly
    published malicious packages.
---

## Beginner

**Dependency pinning** ensures applications build with specific, known versions of third-party libraries rather than automatically adopting unexpected new releases (such as `^1.2.0` pulling `1.9.0` during a build).

**Lockfiles** (`package-lock.json`, `uv.lock`, `poetry.lock`, `go.sum`, `Cargo.lock`) capture the exact resolved versions of both direct and transitive dependencies along with cryptographic integrity hashes.

```mermaid
flowchart LR
  Floating["Floating Range (^1.4.0) + npm install"] -->|"Silent upstream compromise"| ProdRisk["Malicious code enters build"]
  Locked["Committed Lockfile + npm ci"] -->|"Exact versions + SHA-512 check"| Repro["Reproducible, reviewed builds"]
```

**Important distinction:** Pinning improves predictability and reproducibility across developer machines and CI runners, **but it does not prove a dependency is safe**. A pinned version can still contain known CVEs or malicious code, so pinning must always be paired with continuous vulnerability scanning, SBOMs, cryptographic integrity hash verification, and carefully reviewed dependency updates through automated pull requests before merging code into your production environment.

## Intermediate

To get full security value from lockfiles and pinning, combine deterministic installs with **controlled update hygiene**:

| Practice | What It Prevents | Implementation |
| --- | --- | --- |
| **Deterministic CI installs** | Silent version drift during builds | `npm ci`, `pip install --require-hashes`, `go mod verify` |
| **Integrity hashes** | Tampered tarballs on mirrors/registries | Verify `integrity` / `go.sum` checksums |
| **Reviewed update PRs** | Unvetted upstream code entering `main` | Dependabot / Renovate + SCA + CI test suite |
| **Release cooldowns** | Brand-new hijacked releases hitting prod immediately | Configure Renovate `minimumReleaseAge` (e.g., 3 days) |

### Common Mistakes and Validation
- **Gitignoring the lockfile in applications:** Libraries may omit lockfiles, but deployable services must commit them.
- **Running `npm install` in CI:** `npm install` can silently update the lockfile or ignore discrepancies; always use `npm ci`.
- **Never updating pinned dependencies:** Freezing dependencies forever leaves known CVEs unpatched and turns eventual upgrades into risky major rewrites.
- **Validation:** Enforce CI checks that fail if `package.json` and `package-lock.json` are out of sync, verify build reproducibility across clean ephemeral runners, and run automated SCA scanning, license checks, and full unit tests on every dependency bump PR.

## Worked Example

In a Node.js CI workflow, enforce deterministic lockfile installation and block unreviewed lockfile drift:

```yaml
# .github/workflows/ci.yml
jobs:
  build-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11 # pinned SHA
      - uses: actions/setup-node@60edb5dd545a775178f52524783378180af0d1f8 # pinned SHA
        with:
          node-version: "22"
          cache: "npm"
      - run: npm ci --ignore-scripts
      - run: npm audit --audit-level=high
      - run: npm test
```
