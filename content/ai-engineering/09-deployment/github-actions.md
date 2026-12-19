---
slug: github-actions
number: 307
title: GitHub Actions
track: ai-deployment
summary: >-
  Automating linting, unit tests, eval gates, and container builds on pull
  requests.
prerequisites:
  - ci-cd
  - git-and-github
related:
  - eval-gates-in-ci
  - container-image-scanning
  - dependency-scanning
quiz:
  beginner:
    - question: Where do GitHub Actions workflow YAML files live in a repository?
      options:
        - .github/workflows/
        - .ci/pipelines/
        - src/actions/
        - .docker/workflows/
      answer: 0
      explanation: >-
        GitHub Actions automatically discovers and runs workflow YAML files
        placed in the .github/workflows/ directory.
    - question: >-
        Why should you pin third-party actions or use trusted major tags in
        workflows?
      options:
        - To make YAML indentation optional
        - To reduce supply-chain risk from unexpected upstream changes
        - To bypass GitHub's runner timeout limits
        - To allow secrets to be printed in plain text logs
      answer: 1
      explanation: >-
        Pinning actions (especially to full commit SHAs for third-party actions)
        prevents a compromised or breaking upstream release from silently
        running in your CI pipeline.
    - question: >-
        How should API keys for CI evals or deployments be stored in GitHub
        Actions?
      options:
        - Committed in .github/workflows/ci.yml
        - Hardcoded in pytest fixture files
        - >-
          Stored in GitHub repository or environment Secrets and referenced via
          secrets context
        - Passed in pull request titles
      answer: 2
      explanation: >-
        GitHub Secrets are encrypted at rest and masked in workflow logs,
        preventing credentials from leaking in source control or build output.
  intermediate:
    - question: >-
        A pull request from a public fork triggers your workflow. Why is it
        dangerous to pass repository secrets to a pull_request_target job that
        checks out the fork's code?
      options:
        - GitHub runners do not support Python on forked repositories
        - It causes Docker Compose to ignore healthchecks
        - pull_request_target disables dependency caching
        - >-
          Untrusted PR code could read and exfiltrate your secrets during test
          execution
      answer: 3
      explanation: >-
        Unlike pull_request, pull_request_target runs in the context of the base
        repo with access to secrets; checking out and executing untrusted fork
        code in that context enables secret exfiltration.
    - question: >-
        How can a GitHub Actions deployment job authenticate to AWS, GCP, or
        Azure without storing long-lived static cloud keys?
      options:
        - >-
          By using OpenID Connect with id-token write permission to exchange a
          short-lived token
        - By committing a service account JSON file to a private branch
        - By disabling IAM policies on the target cloud account
        - By encoding the secret key in Base64 inside env
      answer: 0
      explanation: >-
        OIDC federation lets GitHub Actions mint a short-lived, scoped token for
        each workflow run, eliminating static long-lived cloud credentials.
    - question: >-
        What is the benefit of adding a concurrency group with
        cancel-in-progress on pull_request workflows?
      options:
        - It merges pull requests automatically after 5 minutes
        - >-
          It cancels stale runs when new commits are pushed, saving runner
          minutes and LLM eval spend
        - It forces all jobs to run sequentially on a single runner
        - It bypasses branch protection rules
      answer: 1
      explanation: >-
        Canceling superseded runs prevents wasted compute and duplicate paid LLM
        eval calls when developers push rapid follow-up commits.
scenario:
  prompt: >
    Your AI backend repo has a single GitHub Actions workflow that runs on every
    push.

    Currently:

    - Every commit installs Python dependencies from scratch (taking 4 minutes).

    - Pushing two commits in a row runs two full paid LLM eval suites
    simultaneously.

    - The deploy job uses a static AWS access key stored in repository secrets,
    and the workflow has default read-write `GITHUB_TOKEN` permissions.


    Explain the exact workflow improvements you would make to speed up CI, cut
    wasted eval cost, and harden security.
  hints:
    - >-
      Consider `concurrency`, `permissions`, `actions/cache` or `uv` caching,
      and OIDC.
    - >-
      Think about separating fast deterministic checks from slower paid evals or
      deploys.
  answer: >
    1. **Add dependency caching:** Use `astral-sh/setup-uv` with `enable-cache:
    true` (or `actions/cache` keyed on `uv.lock`) so dependencies install in
    seconds instead of 4 minutes.

    2. **Cancel superseded PR runs:** Add `concurrency: group: ${{
    github.workflow }}-${{ github.ref }}` with `cancel-in-progress: true` on PRs
    (keep `cancel-in-progress: false` on `main` deploys so releases are not
    aborted mid-flight).

    3. **Harden permissions & auth:** Set top-level `permissions: contents:
    read` (least privilege), grant `id-token: write` only on the deploy job, and
    switch from static AWS keys to OIDC role assumption.

    4. **Split fast vs. expensive jobs:** Run Ruff, mypy, and unit tests first
    (`needs:` gate) so broken code fails fast before spending tokens on LLM
    evals.
---

## Beginner

**GitHub Actions** is an automation platform built into GitHub that runs workflows in response to repository events—such as opening a pull request, pushing to `main`, or triggering a manual release. In AI engineering, it enforces code quality (linting, type checking, unit tests), runs automated eval gates, builds Docker images, and deploys services.

**Analogy:** Think of GitHub Actions as an automated pre-flight checklist at an airport: before any change is allowed to take off into production, a series of independent inspectors verify the wiring, run the engine tests, and sign off on the safety logs.

```mermaid
flowchart TD
  PR["Pull Request Opened or Updated"] --> Fast["Job 1: Ruff + mypy + pytest"]
  Fast -- "Pass" --> Eval["Job 2: Eval Gate + Container Scan"]
  Fast -- "Fail" --> Block["Block Merge"]
  Eval -- "Pass" --> Ready["Ready to Merge"]
  Eval -- "Fail" --> Block
```

### When to use GitHub Actions
- **Every pull request:** Run fast deterministic checks (`ruff`, `mypy`, `pytest`) and block merges on failure.
- **Pre-merge AI quality checks:** Run golden-dataset evals when prompts, retrieval logic, or model configs change.
- **Release automation:** Build and scan container images, push to a registry, and deploy to staging or production.

### When not to use GitHub Actions
- **Long-running model training:** Standard GitHub-hosted runners have job time limits and lack multi-GPU clusters; trigger external training jobs (e.g., on cloud GPUs or Airflow) instead of training inside the runner.

## Intermediate

Designing CI/CD for AI applications introduces two extra constraints beyond standard web apps: **paid, stochastic LLM calls** and **large container/model artifacts**.

### Trade-offs and failure modes
- **Cost and latency of evals in CI:** Running an LLM judge on every typo fix wastes tokens and slows PRs. Gate expensive evals behind fast unit-test jobs (`needs: test`) or path filters (`paths: ['prompts/**', 'src/rag/**']`), and mock LLM calls in unit tests.
- **Over-privileged `GITHUB_TOKEN`:** Leaving default token permissions overly broad increases blast radius if a dependency or third-party action is compromised. Always declare minimal `permissions:` at the workflow or job level.
- **Large ML image builds:** Rebuilding CUDA or PyTorch layers on every commit exhausts disk space and takes 10+ minutes. Use Docker layer caching (`cache-from: type=gha`) and multi-stage builds.
- **Fork PR secret exposure:** Standard `pull_request` workflows from forks do not receive repository secrets, which protects credentials. Never use `pull_request_target` to check out and run untrusted fork code.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `permissions` | `contents: read` | Enforces least-privilege `GITHUB_TOKEN` access |
| `concurrency.cancel-in-progress` | `true` (PRs), `false` (`main`) | Stops stale PR runs without aborting live deploys |
| `timeout-minutes` | `10–30` | Prevents hung tests or stalled API calls from burning runner minutes |
| `needs` | `[lint, test]` | Fails fast on cheap checks before running paid evals or builds |
| `environment` | `staging`, `production` | Enables manual approval gates and scoped deployment secrets |

### Common mistakes
- **Running `cancel-in-progress: true` on production deployments:** Canceling a deploy mid-rollout can leave infrastructure in a half-updated state.
- **Printing debug env vars:** Running `env` or echoing headers in CI logs can leak tokens if they are not registered as GitHub Secrets.
- **Unpinned third-party actions:** Using `@main` on external actions lets upstream changes break or compromise your pipeline without warning.

## Worked Example

A clean, cost-aware CI workflow using `uv`, least-privilege permissions, concurrency control, and a gated eval job:

```yaml
name: AI Service CI

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  quality:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          enable-cache: true
      - run: uv sync --frozen
      - run: uv run ruff check .
      - run: uv run mypy src/
      - run: uv run pytest tests/unit

  eval-gate:
    needs: quality
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          enable-cache: true
      - run: uv sync --frozen
      - name: Run regression eval suite
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        run: uv run python scripts/run_evals.py --min-pass-rate 0.90
```

Notice how `quality` runs first with zero secrets: if linting, typing, or unit tests fail, the pipeline stops immediately without spending API tokens in `eval-gate`.
