---
slug: regression-evals-in-ci
number: 257
title: Regression Evals in CI
track: ai-evals
summary: >-
  Automated eval suites that block prompt or model merges when quality drops
  below thresholds.
prerequisites:
  - golden-datasets
related:
  - eval-failure-handling
  - repeat-runs-flaky-results
  - eval-gates-in-ci
  - github-actions
quiz:
  beginner:
    - question: What is the primary purpose of running regression evals in CI?
      options:
        - >-
          To catch quality, safety, latency, or cost regressions automatically
          before a prompt or code change is merged
        - To train new model weights on every pull request
        - To replace all unit tests in the repository
        - To serve live production traffic from GitHub Actions
      answer: 0
      explanation: >-
        Regression evals in CI act like automated integration tests for AI
        behavior, catching unintended drops in accuracy, schema compliance, or
        cost before changes reach users.
    - question: >-
        Why do teams split CI evals into a fast PR smoke suite and a larger
        nightly/release suite?
      options:
        - Because GitHub Actions cannot run Python scripts at night
        - >-
          To keep pull-request feedback fast and cheap while still running
          comprehensive, statistically tight benchmarks regularly
        - Because LLM APIs only accept JSON at night
        - To avoid versioning golden datasets
      answer: 1
      explanation: >-
        Running 1,000 multi-turn agent cases on every commit would take too long
        and cost too much. A 30–80 item PR gate catches obvious breaks quickly,
        while nightly runs catch subtle regressions.
    - question: Which types of checks should run first in a CI eval pipeline?
      options:
        - Expensive frontier LLM-as-a-judge calls
        - Manual human annotation by the product manager
        - >-
          Fast, deterministic checks (JSON schema, required tool calls, regex,
          latency/token budgets) before LLM judges
        - Full production A/B traffic splitting
      answer: 2
      explanation: >-
        Running cheap deterministic assertions first fails fast on broken
        formatting or missing tool calls without wasting LLM judge tokens.
  intermediate:
    - question: >-
        Why can a fixed absolute threshold (e.g., "fail if pass rate < 85.0%")
        cause flaky CI blocks on a 50-item smoke suite?
      options:
        - Temperature 0.0 guarantees 50% variance
        - GitHub Actions rounds floating-point numbers to 0
        - Golden datasets automatically change their labels on every commit
        - >-
          With n=50 and stochastic outputs, random sampling variance of ±4–6%
          can fail a healthy PR unless you account for variance or run trials
      answer: 3
      explanation: >-
        On 50 items, a 2-item flip is a 4% swing. Comparing against the base
        branch with statistical tolerance, running multiple trials on flaky
        items, or gating on critical invariants reduces false-positive CI
        blocks.
    - question: >-
        When should a CI eval job trigger in a repository that also has backend
        CSS/docs changes?
      options:
        - >-
          On changes to prompts, retrieval logic, model configs, tool schemas,
          or eval datasets (via path filters)
        - Only on December 31st
        - Never on pull requests; only after production incidents
        - Only when README.md is edited
      answer: 0
      explanation: >-
        Path filtering avoids burning LLM tokens on unrelated docs or UI edits
        while ensuring every AI-affecting change is gated.
    - question: >-
        What is the best practice for handling API keys and provider rate limits
        in CI evals?
      options:
        - Commit production API keys in plaintext inside the workflow YAML
        - >-
          Use scoped CI secrets, bounded concurrency, and retry/inconclusive
          handling so rate limits do not silently fail merges
        - Share one personal developer key across all forks without limits
        - Disable timeouts so jobs wait indefinitely
      answer: 1
      explanation: >-
        Scoped secrets protect credentials (never expose them to untrusted PR
        forks), and bounded concurrency with retry/inconclusive status prevents
        429s from looking like quality regressions.
scenario:
  prompt: >
    Your team added a 500-case LLM-judged eval suite to every GitHub PR. Two
    weeks later, engineers are bypassing CI because (1) each PR takes 28 minutes
    and costs $14 in judge tokens, (2) unrelated frontend PRs trigger the suite,
    and (3) stochastic variance makes the pass rate bounce between 83% and 86%
    around an 85% hard cutoff.


    Redesign the CI regression eval workflow so engineers trust and actually use
    it.
  hints:
    - >-
      Use path filters and a tiered architecture (fast deterministic + small
      critical smoke suite on PRs, full 500-case suite nightly or on release).
    - >-
      Address statistical variance (comparing against main, repeat runs or
      confidence bounds, and separating critical invariants from noisy aggregate
      scores).
  answer: >
    1. **Path-filter triggers:** Run AI evals only when prompts, model configs,
    retrieval/agent code, tool schemas, or eval suites change.

    2. **Tiered suites:**
       - **PR Gate (< 3 min):** Run fast deterministic checks (schema, tool args, safety regex) plus a **50-case critical smoke suite** covering must-pass invariants and top error-analysis bugs.
       - **Nightly / Pre-release:** Run the full **500-case golden suite** to catch subtle statistical drift with tighter confidence intervals.
    3. **Tame flakiness:** Set `temperature = 0`, run `k = 3` trials on known
    high-variance cases, and compare **PR vs. base branch** using a
    minimum-effect delta (e.g., fail if critical invariants fail OR overall
    score drops by > 3% vs. `main`).

    4. **Guard infra errors:** Distinguish `infra_error` from quality failures
    and post a clean PR comment with failed trace links so engineers can debug
    in seconds.
---

## Beginner

**Regression evals in CI** are automated evaluation checks triggered on pull requests or releases to verify that changes to prompts, models, chunking, or agent tools do not degrade quality, safety, or cost.

**Analogy:** Just as software teams run unit tests before merging code so a bug fix does not break login, AI teams run regression evals before merging a prompt tweak so improving tone does not break tool calling or faithfulness.

```mermaid
flowchart TD
  PR["Pull Request Touches AI Code"] --> Det["Tier 1: Deterministic Checks"]
  Det -- "Fail" --> Block["Block Merge Fast"]
  Det -- "Pass" --> Smoke["Tier 2: PR Smoke Eval Suite"]
  Smoke --> Gate{"Quality / Cost / Latency OK?"}
  Gate -- "No" --> Block
  Gate -- "Yes" --> Merge["Allow Merge + Nightly Full Suite"]
```

### When to run regression evals in CI
- **On any AI-related diff:** Changes to system prompts, model IDs, temperature, RAG chunking/reranking, or agent tool schemas.
- **Before model upgrades:** Switching from one model snapshot to another can subtly alter formatting or refusal rates.

### When not to block every PR with a full suite
- **Unrelated repository changes:** Use path filters so CSS, docs, or CI script edits do not burn LLM tokens.
- **Massive, slow suites on every commit:** Keep PR checks under a few minutes; move multi-thousand-item benchmarks to nightly or pre-release pipelines.

## Intermediate

Designing CI eval gates requires balancing **signal sensitivity, runtime speed, token cost, and statistical noise**.

### Trade-offs and failure modes
- **PR speed vs. statistical power:** A 30-case PR smoke suite finishes in under 2 minutes, but each item represents ~3.3% of the score, making small regressions hard to distinguish from noise. A 500-case suite has much tighter confidence intervals, but is too slow and expensive for every push. Tiering (PR smoke + nightly full suite) solves both.
- **Hard absolute cutoffs vs. baseline deltas:** Because LLM outputs and LLM judges have residual variance even at `temperature = 0`, a hard `>= 85.0%` gate causes false-positive blocks when baseline hovers around `85.2%`. Comparing the PR branch against `main` with a statistical tolerance—while keeping **hard 100% gates on critical safety/schema invariants**—reduces developer frustration.
- **Infra failures masquerading as regressions:** A provider `429` spike in CI should mark the check `inconclusive` (with retry) rather than telling an engineer their prompt broke.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| PR smoke suite size | `30–80` items | Fast feedback (< 3 min) on critical paths and past bugs |
| Nightly / release suite | `200–1,000+` items | High-confidence regression detection across slices |
| Allowed delta vs. `main` | `-1% to -3%` | Avoids blocking PRs on normal stochastic noise |
| Critical invariant threshold | `100%` pass | Zero tolerance for leaked PII, broken JSON, or safety fails |

### Common mistakes
- **Running LLM judges before deterministic checks:** Checking JSON validity and required tool calls first catches half of all regressions in milliseconds for free.
- **Printing only a single aggregate number in CI logs:** Without per-slice breakdowns and links to failed traces, engineers cannot diagnose why CI failed and will disable the gate.
