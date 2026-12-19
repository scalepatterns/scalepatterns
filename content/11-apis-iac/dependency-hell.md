---
slug: dependency-hell
number: 108
title: Dependency Hell
track: apis-iac
summary: >-
  Dependency hell arises from incompatible transitive versions, unstable APIs,
  and conflicting runtime constraints.
prerequisites:
  - semantic-versioning
related:
  - build-caching
  - ci-cd
  - docker
quiz:
  beginner:
    - question: What is a 'transitive dependency'?
      options:
        - A dependency you wrote yourself in the same file
        - A database foreign key
        - >-
          A dependency of one of your dependencies (a package you didn't
          directly install, but your library requires)
        - A temporary environment variable
      answer: 2
      explanation: >-
        When your app depends on Library A, and Library A depends on Library B,
        Library B is a transitive dependency—often accounting for 90%+ of a
        project's dependency tree.
    - question: >-
        What is the primary purpose of a lockfile (`package-lock.json`,
        `Cargo.lock`, `poetry.lock`, `go.sum`)?
      options:
        - To prevent anyone from editing source code
        - To encrypt environment variables
        - To speed up SQL queries
        - >-
          To record the exact resolved versions and integrity checksums of every
          direct and transitive dependency for reproducible builds
      answer: 3
      explanation: >-
        A lockfile guarantees that your laptop, CI, and production all install
        the exact same dependency tree and byte-for-byte checksums.
    - question: >-
        Why does installing unpinned floating ranges (`*` or `latest`) in
        production builds cause sudden outages?
      options:
        - >-
          Because a transitive package can publish a broken or malicious release
          at any moment, breaking your build even when your own code didn't
          change
        - Because package registries delete pinned versions
        - Because lockfiles only work on Windows
        - Because SemVer forbids exact versions
      answer: 0
      explanation: >-
        Without a lockfile or pinned versions, a routine rebuild can silently
        pull a newly published broken or compromised transitive version.
  intermediate:
    - question: What is the 'diamond dependency problem'?
      options:
        - When a Git branch has four parent commits
        - >-
          When Package A requires `libX ^1.0.0` and Package B requires `libX
          ^2.0.0`, and the runtime only allows a single version of `libX` in
          memory
        - When a database has four read replicas
        - When a Dockerfile has four FROM statements
      answer: 1
      explanation: >-
        In flat/single-version runtimes (Python, Go, Java classpath, or
        singleton JS types like React), conflicting major version requirements
        for a shared transitive dependency cannot be satisfied simultaneously.
    - question: >-
        Why should you prefer `npm ci` (or `--frozen-lockfile` / `--locked`) in
        CI instead of `npm install`?
      options:
        - It ignores the lockfile and fetches the newest versions
        - It deletes `node_modules` after tests pass
        - >-
          It strictly installs what is in the lockfile and fails fast if
          `package.json` and `package-lock.json` are out of sync
        - It skips integrity hash checks
      answer: 2
      explanation: >-
        `npm ci` guarantees reproducible CI builds and catches forgotten
        lockfile updates before code merges.
    - question: >-
        What happens when you manually edit or delete a lockfile to 'fix' a
        merge conflict?
      options:
        - Nothing; lockfiles are optional comments
        - CI automatically reverts the PR
        - Git refuses to commit
        - >-
          You silently upgrade dozens of unrelated transitive packages at once
          and risk breaking integrity hashes or introducing regressions
      answer: 3
      explanation: >-
        Regenerating a lockfile from scratch silently bumps every floating
        range; instead, resolve conflicts using the package manager's
        lockfile-merge/update command.
scenario:
  prompt: >
    On Monday morning, your CI pipeline suddenly fails on a harmless 1-line
    documentation PR.

    Investigation shows:

    1. CI runs `pip install -r requirements.txt` where `requests` and `urllib3`
    have unpinned ranges.

    2. A transitive package released a minor update overnight that dropped
    Python 3.9 compatibility.

    3. Meanwhile, another service's PR has a 600-line Git merge conflict in
    `package-lock.json`, and the developer suggests deleting `package-lock.json`
    and running `npm install` fresh.


    Explain how to fix the broken CI build, resolve the lockfile conflict
    safely, and prevent future dependency surprises.
  hints:
    - >-
      Contrast unpinned `requirements.txt` with pinned lockfiles +
      `--frozen-lockfile` / hash verification.
    - >-
      Explain why deleting a lockfile causes unintended mass upgrades, and show
      how to resolve it cleanly.
  answer: >
    1. **Fix the broken Python CI:** Switch from unpinned `requirements.txt` to
    a compiled/locked dependency file (`uv.lock`, `poetry.lock`, or
    `pip-compile` `requirements.txt` with `==` pins and `--require-hashes`), and
    pin the Python runtime version explicitly.

    2. **Resolve the `package-lock.json` conflict safely (do NOT delete it):**
    Accept `main`'s `package-lock.json` (`git checkout --ours` or `--theirs`
    depending on branch), then run `npm install --package-lock-only` (or `npm
    install`) so only the specific dependency changed in the PR updates cleanly
    without mass-upgrading unrelated transitive packages.

    3. **Prevent future surprises:** Enforce `npm ci` / `--locked` in CI, use
    automated dependency update PRs (Dependabot/Renovate) grouped by risk so
    upgrades are tested in isolation, and monitor CVE/supply-chain alerts.
---

## Beginner

**Dependency hell** is the frustration and breakage that happens when a project's libraries (and their libraries' libraries) conflict over version requirements, silently change behavior, or stop installing cleanly across machines.

**Analogy:** Imagine two contractors renovating your kitchen. The electrician requires a 2026 breaker panel, while the smart-fridge installer only works with a 2022 panel. Neither is "wrong" on its own, but they cannot coexist in the same wall.

```mermaid
flowchart TD
  App["Your App"] --> LibA["Library A: needs Core ^1.0"]
  App --> LibB["Library B: needs Core ^2.0"]
  LibA --> Conflict{"Single-version runtime?"}
  LibB --> Conflict
  Conflict -- "Yes: Python / Java / Go" --> Fail["Version resolution fails or crashes at runtime"]
  Conflict -- "No: npm nested tree" --> Bloat["Two copies bundled: bloats size and breaks singletons"]
```

### Why dependency hell happens
- **Transitive explosion:** Installing 10 direct packages often pulls in 300+ transitive packages you never chose directly.
- **Missing lockfiles:** Without a lockfile, two installs an hour apart can download different code.
- **Unpinned runtimes:** Upgrading Node, Python, or OS base images (`python:3-slim` floating tag) breaks native extensions unexpectedly.

## Intermediate

Managing dependencies in production is a balance between **stability (reproducible builds)** and **freshness (security patches and bug fixes)**.

### Trade-offs and failure modes
- **Diamond dependency conflicts:** When two libraries demand incompatible major versions of a shared dependency. Single-version runtimes (Python, Java classpath) fail at install or runtime (`NoSuchMethodError`); multi-version runtimes (Node) may install both copies, bloating bundle size and breaking shared singletons (like React Context or database pools).
- **Lockfile rot and mass upgrades:** Never updating dependencies for 2 years creates a massive, terrifying upgrade cliff. Updating everything blindly on every build causes random Monday-morning breakages.
- **Supply-chain risks:** Typosquatting, compromised maintainer accounts, or unverified post-install scripts can execute arbitrary code during `npm install` / `pip install`.
- **Resolving lockfile conflicts by deleting the lockfile:** Deleting `package-lock.json` or `yarn.lock` discards all previously tested transitive versions and upgrades dozens of unrelated packages at once.

### Dependency hygiene practices

| Practice | Tooling example | Benefit |
| --- | --- | --- |
| Strict lockfile installs in CI | `npm ci`, `cargo build --locked`, `uv sync --frozen` | Reproducible builds; fails if manifest & lockfile drift |
| Integrity hash verification | `package-lock.json` integrity, `pip --require-hashes` | Detects tampered registry artifacts |
| Automated batched PRs | Renovate / Dependabot | Tests small upgrades continuously instead of big-bang rewrites |
| Pin container & runtime versions | `node:20.18.0-slim@sha256:...` | Prevents silent OS/runtime drift |

### Common mistakes
- **Committing `node_modules` or `.venv` instead of the lockfile:** Bloats Git and breaks across OS architectures (macOS ARM vs. Linux x86_64).
- **Using `overrides`/`resolutions` without testing:** Forcing a dependency to a major version it wasn't tested against can cause subtle runtime exceptions.
- **Ignoring peer dependency warnings:** Often signals two libraries share incompatible expectations of a core framework.

## Worked Example

Below is a clean, repeatable workflow to resolve a Git merge conflict in `package-lock.json` without deleting the lockfile or accidentally upgrading unrelated packages.

```bash
# 1. Start from your feature branch after rebasing or merging main
git fetch origin
git merge origin/main
# CONFLICT (content): Merge conflict in package-lock.json

# 2. Take main's lockfile as the clean baseline
git checkout --theirs package-lock.json

# 3. Re-resolve ONLY the dependency changes from your branch's package.json
npm install --package-lock-only

# 4. Inspect the diff to confirm only expected packages changed
git diff package-lock.json

# 5. Verify with a clean CI-style install and test run
npm ci
npm test
```

If you are using **Python**, compile a pinned, hash-verified lockfile rather than installing unpinned ranges:

```bash
# Generate locked requirements with SHA-256 hashes
pip-compile --generate-hashes requirements.in -o requirements.txt

# In CI: install strictly with hash verification
pip install --require-hashes -r requirements.txt
```
