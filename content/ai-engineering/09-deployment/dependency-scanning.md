---
slug: dependency-scanning
number: 319
title: Dependency Scanning
track: ai-deployment
summary: >-
  Auditing lockfiles and transitive AI/ML packages for known vulnerabilities and
  license risks.
prerequisites:
  - uv-package-manager
  - github-actions
related:
  - container-image-scanning
  - secrets-management
  - eval-gates-in-ci
quiz:
  beginner:
    - question: >-
        Why is scanning only your top-level `pyproject.toml` or
        `requirements.in` insufficient for security?
      options:
        - >-
          Top-level packages pull in dozens of transitive dependencies where
          most vulnerabilities actually hide
        - Python ignores `pyproject.toml` at runtime
        - Lockfiles cannot be read by CI runners
        - Top-level packages never have CVEs
      answer: 0
      explanation: >-
        An AI framework you install directly may depend on 40+ transitive
        libraries (HTTP clients, XML/PDF parsers, serialization libs); auditing
        the resolved lockfile catches vulnerabilities across the entire tree.
    - question: What does `pip-audit` check your Python environment or lockfile against?
      options:
        - PEP 8 formatting rules
        - >-
          The Python Packaging Advisory Database (and OSV) for known vulnerable
          package versions
        - GPU VRAM capacity
        - SQL query execution plans
      answer: 1
      explanation: >-
        `pip-audit` queries the PyPA/OSV vulnerability databases to report
        installed or locked package versions with known CVEs and available fix
        versions.
    - question: >-
        What is the security benefit of committing a lockfile like `uv.lock`
        with `--frozen` installs in CI?
      options:
        - It automatically writes unit tests
        - It deletes all transitive dependencies
        - >-
          It guarantees deterministic, hash-verified package versions across
          laptops, CI, and production
        - It disables HTTPS certificate checks
      answer: 2
      explanation: >-
        Lockfiles pin exact versions and cryptographic hashes, preventing
        unexpected upstream package updates from sneaking into builds.
  intermediate:
    - question: >-
        Your RAG service parses untrusted user-uploaded PDFs and HTML using
        third-party Python libraries. Why is dependency scanning especially
        critical here?
      options:
        - Dependency scanning speeds up PDF chunking by 10x
        - PDFs are automatically compiled into C++
        - Vector databases refuse to store text from scanned packages
        - >-
          Document parsers frequently have CVEs (such as path traversal, XXE, or
          memory exhaustion) triggered by maliciously crafted files
      answer: 3
      explanation: >-
        AI ingestion pipelines process untrusted external files; known parser
        vulnerabilities in transitive libraries like `pypdf`, `lxml`, or
        `pillow` are high-value attack vectors.
    - question: >-
        A dependency scan flags a CVE in a transitive library, and upgrading it
        requires a major bump of an upstream AI SDK. What is the safest way to
        verify the upgrade?
      options:
        - >-
          Open an automated PR (via Dependabot/Renovate) that runs unit tests,
          integration tests, and your CI eval gate before merging
        - Force-merge the bump directly to production without running tests
        - Pin the vulnerable version forever and delete the scanner
        - Uninstall the lockfile
      answer: 0
      explanation: >-
        Automated dependency PRs gated by unit tests and evals let you catch
        breaking API changes or prompt/parsing regressions before shipping the
        security patch.
    - question: >-
        Beyond known CVEs, what other supply-chain risk should dependency
        governance watch for in AI/ML Python projects?
      options:
        - Too many comments in `README.md`
        - >-
          Typosquatted package names, unmaintained packages, and restrictive
          copyleft licenses incompatible with commercial distribution
        - Using Python 3.12 instead of 3.11
        - Short variable names in tests
      answer: 1
      explanation: >-
        Typosquatting on PyPI, abandoned packages, and license incompatibilities
        (such as unexpected GPL dependencies in proprietary products) are key
        software supply-chain risks.
scenario:
  prompt: >
    An AI startup installs packages in CI using `pip install -r
    requirements.txt` where `requirements.txt` only lists unpinned top-level
    packages (`fastapi`, `langchain`, `pypdf`, `openai`).

    Yesterday, a developer noticed CI pulled a brand-new transitive version of a
    PDF library with a known CVE, and nobody knows which exact versions are
    currently running in production.


    Design a reproducible dependency locking and scanning workflow using `uv`,
    `pip-audit`, and GitHub Actions.
  hints:
    - Replace unpinned installs with `uv.lock` + `uv sync --frozen`.
    - >-
      Export/audit the full locked tree with `pip-audit` in CI and schedule
      automated update PRs.
  answer: >
    1. **Pin the full dependency graph:** Adopt `pyproject.toml` + `uv.lock`
    (via `uv lock`) and install in CI and Dockerfiles with `uv sync --frozen` so
    every environment gets exact, hash-verified transitive versions.

    2. **Run `pip-audit` on every PR and on a daily schedule:** Export the
    locked dependencies (`uv export --frozen --no-hashes -o
    requirements.lock.txt` or run inside the synced `.venv`) and run `pip-audit`
    to fail the build on known CVEs.

    3. **Automate patch PRs:** Enable Dependabot or Renovate to open
    weekly/security PRs updating `uv.lock`, automatically validated by `pytest`
    and the CI eval gate before merge.
---

## Beginner

**Dependency scanning** is the automated process of auditing your project's direct and transitive (indirect) third-party libraries against vulnerability databases and license policies. Because modern AI/ML stacks pull in dozens of SDKs, HTTP clients, tokenizers, and document parsers, vulnerabilities frequently live several layers deep in your dependency tree.

**Analogy:** If you buy a pre-built bicycle, you do not just inspect the frame—you check whether the brake cables or wheel bearings inside it were part of a safety recall. Dependency scanning checks every "part" your Python packages quietly bring along.

```mermaid
flowchart LR
  Lock["uv.lock (Direct + Transitive Hashes)"] --> Audit["pip-audit / OSV Scanner"]
  Audit -- "No Known CVEs" --> Pass["CI Passes"]
  Audit -- "CVE Found" --> PR["Open Fix PR / Block Merge"]
  PR --> Tests["Run pytest + Eval Gate"]
```

### When to use dependency scanning
- **Every repository with external packages:** Run on every pull request touching lockfiles, plus on a daily schedule so newly disclosed CVEs are caught even when no code changes.
- **Ingestion and agent pipelines:** Especially critical when parsing untrusted PDFs, HTML, images, or executing tools.

### When dependency scanning is not sufficient
- **Novel zero-days or runtime container OS packages:** Pair dependency scanning with **container image scanning** (for OS-level CVEs) and sandboxing (for untrusted inputs).

## Intermediate

Python AI ecosystems move fast—frequent releases and deep transitive trees create both vulnerability exposure and upgrade churn.

### Trade-offs and failure modes
- **Unpinned installs vs. lockfiles:** Installing from unpinned `requirements.txt` means today's build can pull different transitive packages than yesterday's. Always commit `uv.lock` (or a hash-pinned lockfile) and use `--frozen` in CI and Docker builds.
- **Transitive dependency conflicts:** A CVE fix in `urllib3` or `cryptography` may conflict with an older AI SDK's upper version bound (`<2.0`). Keep SDKs reasonably current via scheduled Dependabot/Renovate PRs rather than letting debt pile up for a year.
- **False positives vs. reachable risk:** Not every CVE in a transitive package is exploitable in your app (e.g., an unused CLI helper inside a library). When an upstream fix does not exist yet, use scoped, documented ignores (`pip-audit --ignore-vuln <ID>`) with a tracking issue rather than turning off `pip-audit` globally.
- **Typosquatting and malicious wheels:** Attackers publish packages with names one letter off from popular AI tools. Enforce code review on `pyproject.toml` / `uv.lock` diffs and consider private PyPI mirrors for sensitive environments.

### Tunable knobs

| Tool / Setting | Typical usage | Purpose |
| --- | --- | --- |
| `uv sync --frozen` | Every CI & Docker build | Ensures exact lockfile reproducibility |
| `pip-audit` | On PRs + nightly cron | Flags known PyPA/OSV vulnerabilities |
| `--ignore-vuln` | Rare, documented exceptions | Unblocks CI when a CVE is unreachable and unpatched |
| Dependabot / Renovate | Weekly grouped PRs | Keeps transitive AI dependencies patched with CI validation |

### Common mistakes
- **Auditing only when `pyproject.toml` changes:** New CVEs are published every day against *existing* locked versions. Run a scheduled daily or weekly scan workflow even when no PRs are open.
- **Blindly auto-merging major dependency bumps:** AI SDKs and Pydantic/SQLAlchemy updates can subtly change serialization or retry behavior; always run unit tests and evals on update PRs.
- **Ignoring license checks:** Some data-science or media libraries carry copyleft licenses that conflict with commercial distribution policies.

## Worked Example

A GitHub Actions job that installs the exact `uv.lock` environment and audits all locked packages with `pip-audit`:

```yaml
name: Dependency Audit

on:
  pull_request:
    paths: ["pyproject.toml", "uv.lock"]
  schedule:
    - cron: "0 6 * * *" # Daily at 06:00 UTC to catch newly disclosed CVEs

permissions:
  contents: read

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          enable-cache: true

      - name: Export locked requirements
        run: uv export --frozen --no-dev --no-hashes -o requirements.audit.txt

      - name: Run pip-audit
        run: uvx pip-audit -r requirements.audit.txt --strict
```

Running on both lockfile PRs and a daily cron ensures that:
1. New dependencies cannot introduce known CVEs.
2. Newly published CVEs affecting already-deployed packages are flagged within 24 hours.
