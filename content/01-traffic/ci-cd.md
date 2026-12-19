---
slug: ci-cd
number: 6
title: CI/CD
track: traffic
summary: >-
  Continuous integration validates changes through builds, tests, and scanning;
  continuous delivery promotes tested artifacts safely.
prerequisites: []
related:
  - docker
  - build-caching
  - rolling-deployments
quiz:
  beginner:
    - question: What is the main goal of Continuous Integration (CI)?
      options:
        - To deploy directly to production without running tests
        - To manually copy binaries onto servers over SSH
        - >-
          To automatically build, lint, and test every code change before
          merging
        - To replace version control
      answer: 2
      explanation: >-
        CI merges developer changes frequently and runs automated builds, tests,
        and checks to catch regressions early.
    - question: >-
        What is the difference between Continuous Delivery and Continuous
        Deployment?
      options:
        - There is no difference between the two
        - Continuous Delivery skips automated tests
        - Continuous Deployment only works for mobile apps
        - >-
          Continuous Delivery keeps every tested artifact ready to release with
          a manual approval gate; Continuous Deployment releases passing changes
          automatically
      answer: 3
      explanation: >-
        Both automate building, testing, and staging; Continuous Delivery pauses
        for a human release decision, while Continuous Deployment pushes to
        production automatically.
    - question: >-
        Why should a CI/CD pipeline build an artifact once and promote the same
        immutable artifact across staging and production?
      options:
        - >-
          So the exact tested binary or container image is what runs in
          production
        - Because staging and production must use different source code
        - To force developers to recompile in production
        - To avoid using container registries
      answer: 0
      explanation: >-
        Rebuilding per environment can pull different dependency versions or
        compiler outputs; promoting one immutable artifact (by SHA/digest)
        guarantees what you tested is what you ship.
  intermediate:
    - question: >-
        Why is pinning GitHub Actions or third-party CI plugins by full commit
        SHA safer than using mutable tags like @v3?
      options:
        - Commit SHAs run twice as fast
        - >-
          A compromised upstream tag can be silently moved to malicious code,
          whereas a commit SHA is immutable
        - Tags do not support environment variables
        - SHAs bypass the need for secrets
      answer: 1
      explanation: >-
        Supply-chain attacks often target mutable version tags; pinning to a
        specific 40-character commit SHA ensures the exact audited code
        executes.
    - question: >-
        What happens if a CI pipeline runs database migrations before deploying
        backward-incompatible code, or deploys code that drops a column still
        used by old pods?
      options:
        - Zero-downtime deployment succeeds automatically
        - The CI runner automatically rolls back git history
        - >-
          Old or new pods crash during the rolling update because the schema and
          code are out of sync
        - The load balancer buffers SQL queries
      answer: 2
      explanation: >-
        During rolling deployments, old and new versions run concurrently;
        schema changes must follow expand-and-contract so both versions work.
    - question: Which strategy keeps CI feedback fast without sacrificing thoroughness?
      options:
        - Running only manual QA once a month
        - Running every job sequentially on a single core
        - Disabling all unit tests on pull requests
        - >-
          Running fast lint/unit checks first (fail-fast) with dependency
          caching, and gating slower integration/E2E suites appropriately
      answer: 3
      explanation: >-
        Fail-fast ordering and build/dependency caching give developers feedback
        in minutes instead of waiting 30 minutes to learn about a lint error.
scenario:
  prompt: >
    Your team's CI/CD pipeline takes 28 minutes per pull request, and last week
    a production deploy broke because the `prod` job rebuilt the Docker image
    from `main` and pulled a broken minor dependency update that wasn't in
    `staging`.

    Also, production secrets are stored as plain text in a committed `.env.prod`
    file so the deploy step can read them.


    Identify the three pipeline flaws and describe how to fix each one.
  hints:
    - Look at why staging and prod ended up with different dependencies.
    - Look at secret storage and pipeline speed.
  answer: >
    1. **Rebuilding per environment:** Building a fresh image for `prod` caused
    drift from `staging`. **Fix:** Build once, push an immutable image tagged
    with the git SHA / digest, and promote that exact digest from staging to
    production.

    2. **Secrets in version control:** Committing `.env.prod` exposes
    credentials to anyone with repo access. **Fix:** Remove `.env.prod` from
    git, rotate all exposed secrets, and inject secrets via the CI platform's
    encrypted secret store or OIDC-federated vault at deploy time.

    3. **Slow 28-minute feedback:** **Fix:** Enable dependency/build layer
    caching, run lint and unit tests in parallel before slow integration tests,
    and fail fast on early errors.
---

## Beginner

**Continuous Integration (CI)** automatically builds, lints, and tests every code change when a developer opens a pull request or pushes to a branch. **Continuous Delivery / Deployment (CD)** takes those verified artifacts and safely promotes them through staging and production environments.

**Analogy:** An automated car factory assembly line: every part is inspected and crash-tested at each station before moving forward, rather than waiting until the end of the month to test a hundred finished cars at once.

```mermaid
flowchart LR
  Push["Git Push / PR"] --> Lint["Lint + Unit Tests"]
  Lint --> Build["Build Immutable Image"]
  Build --> Scan["Security Scan"]
  Scan --> Stage["Deploy Staging"]
  Stage --> Gate{"Approval / Checks"}
  Gate --> Prod["Deploy Production"]
```

### When to invest in CI/CD
- **Any team shipping code regularly:** Even a 2-person team benefits from automated tests and repeatable deploys instead of manual SSH scripts.
- **Compliance and auditability:** Pipelines create a clear trail of who changed what, which tests passed, and which artifact digest reached production.

### When CI/CD becomes a bottleneck
- **Flaky or slow tests:** A 40-minute pipeline with random test failures trains developers to ignore red builds or bypass checks.

## Intermediate

A production-grade CI/CD pipeline balances **fast developer feedback**, **supply-chain security**, and **safe artifact promotion**.

### Trade-offs and failure modes
- **Build once, deploy many:** Never recompile or `docker build` separately for staging and production. Build one immutable artifact (tagged by git commit SHA and referenced by content digest) and promote it across environments using environment-specific runtime configuration.
- **Pipeline security (supply chain):** Use **OIDC federation** (short-lived tokens) instead of long-lived cloud keys, scope `GITHUB_TOKEN` permissions to least privilege, and pin third-party actions to full commit SHAs.
- **Flaky tests:** Retrying flaky tests blindly hides real race conditions; quarantine flaky tests, track flakiness rates, and fix root causes.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| PR check target duration | `< 5–10 min` | Keeps developer context switching low |
| Job timeout | `10–20 min` | Prevents hung runners from burning CI minutes |
| Concurrency cancel-in-progress | `true` on PRs | Cancels outdated runs when a developer pushes a new commit |
| Artifact retention | `7–30 days` | Keeps logs/images available for debugging and rollbacks |

### Common mistakes
- **Storing secrets in the repo or printing them in logs:** Always use encrypted CI secrets or runtime vault injection, and mask sensitive values.
- **Running `latest` tags in production:** Mutable tags make rollbacks ambiguous; always deploy by immutable SHA or digest.
- **No concurrency limits on deploy jobs:** Two merges to `main` racing to deploy at the same time can leave production in a mixed state.

## Worked Example

Below is a clean, production-style GitHub Actions workflow demonstrating **fail-fast parallel checks**, **build-once immutable image promotion**, **least-privilege permissions**, and **environment protection**:

```yaml
name: ci-cd
on:
  pull_request:
  push:
    branches: ["main"]

permissions:
  contents: read

concurrency:
  group: "${{ github.workflow }}-${{ github.ref }}"
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11 # v4.1.1
      - uses: actions/setup-node@60edb5dd545a775178f52524783378180af9a1f8 # v4.0.2
        with:
          node-version: "20"
          cache: "npm"
      - run: npm ci
      - run: npm run lint
      - run: npm test

  build-and-push:
    needs: test
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    outputs:
      image_digest: ${{ steps.build.outputs.digest }}
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11
      - uses: docker/login-action@e92390c5fb421da1463c202d546fed0ec5c39f20
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: build
        uses: docker/build-push-action@2cdde995de11925a030ce8070c3d77a6ffff365c
        with:
          push: true
          tags: "ghcr.io/acme/api:${{ github.sha }}"

  deploy-staging:
    needs: build-and-push
    runs-on: ubuntu-latest
    environment: staging
    steps:
      - name: Deploy immutable digest to staging
        run: |
          echo "Deploying ghcr.io/acme/api@${{ needs.build-and-push.outputs.image_digest }}"

  deploy-prod:
    needs: [build-and-push, deploy-staging]
    runs-on: ubuntu-latest
    environment: production # Requires manual approval or canary check
    steps:
      - name: Promote exact same digest to production
        run: |
          echo "Promoting ghcr.io/acme/api@${{ needs.build-and-push.outputs.image_digest }}"
```

Notice how `test` runs first with `npm` caching, `build-and-push` produces a single image digest on `main`, and both `deploy-staging` and `deploy-prod` deploy that exact digest without rebuilding.
