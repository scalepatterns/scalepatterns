---
slug: eval-gates-in-ci
number: 308
title: Eval Gates in CI
track: ai-deployment
summary: 'Blocking deployments when automated quality, latency, or cost metrics regress.'
prerequisites:
  - github-actions
  - regression-evals-in-ci
related:
  - golden-datasets
  - llm-as-a-judge
  - prompt-versioning
quiz:
  beginner:
    - question: What is the primary job of an eval gate in a CI/CD pipeline?
      options:
        - Automatically fine-tuning a model on every commit
        - Replacing all unit tests with manual human QA
        - >-
          Blocking merges or deployments when AI quality, latency, or cost drops
          below a threshold
        - Compressing Docker images before pushing to a registry
      answer: 2
      explanation: >-
        An eval gate acts like a quality assertion for AI behavior, failing the
        CI check if a prompt, retrieval, or model change causes regressions.
    - question: Why do eval gates measure latency and cost alongside accuracy?
      options:
        - Because accuracy is impossible to measure on text outputs
        - Because HTTP status codes depend on token count
        - Because CI runners only report CPU temperature
        - >-
          Because a change that improves accuracy by 1% while tripling token
          cost or p95 latency can break production SLAs
      answer: 3
      explanation: >-
        Production AI systems must balance quality, speed, and unit economics;
        an eval gate prevents silent regressions in any of those dimensions.
    - question: >-
        What happens when an eval gate script exits with a non-zero status code
        in CI?
      options:
        - The CI job fails and branch protection blocks the merge or deploy
        - GitHub automatically reverts the last 10 commits
        - The workflow skips the remaining steps and marks the PR green
        - The model weights are deleted from the registry
      answer: 0
      explanation: >-
        CI runners treat a non-zero exit code as a job failure, which blocks
        merging or deploying when configured as a required status check.
  intermediate:
    - question: >-
        An LLM-powered feature is non-deterministic, so a single run of a
        30-item eval set fluctuates between 86% and 93%. How should you
        stabilize the CI eval gate?
      options:
        - Remove the eval gate and rely on production complaints
        - >-
          Set temperature to 0 where supported, use deterministic checks for
          structure, and run multiple trials or a larger dataset with
          statistical tolerance
        - Hardcode the CI script to always return exit code 0
        - Only test 2 examples so variance disappears
      answer: 1
      explanation: >-
        Lowering sampling randomness, separating deterministic schema checks
        from semantic judging, and averaging across repeat runs reduces false
        failures without hiding real regressions.
    - question: >-
        Why should a CI eval gate compare the PR branch against a pinned
        baseline rather than checking only an arbitrary fixed number?
      options:
        - Baselines eliminate the need for a golden dataset
        - Fixed numbers cannot be stored in YAML files
        - >-
          Comparing against the main branch's baseline catches subtle
          regressions on specific categories even when overall score looks high
        - Baselines allow CI to skip running the model
      answer: 2
      explanation: >-
        Tracking deltas against the current production baseline highlights
        regressions in critical slices (such as safety or tool-calling) that a
        single aggregate average might mask.
    - question: >-
        What is a key risk of running an uncached 2,000-example LLM-as-a-judge
        eval on every single pull request commit?
      options:
        - It converts Python files into JavaScript
        - It prevents Git from creating branches
        - It disables Docker layer caching
        - >-
          Slow feedback loops, high API token bills, and frequent rate-limit
          flakes
      answer: 3
      explanation: >-
        Massive suites on every commit cause 30-minute PR waits and rate-limit
        errors; teams typically run a fast smoke suite on PRs and the full suite
        nightly or pre-release.
scenario:
  prompt: >
    Your team added an eval gate to GitHub Actions that runs 500 golden RAG
    queries through GPT-4o and an LLM judge on every commit.

    Within two weeks, developers are bypassing the gate because:

    1. Each run takes 22 minutes and costs $18.

    2. Upstream API 429 rate limits randomly fail 15% of CI runs.

    3. A prompt tweak that improved average score by 2% silently broke JSON
    schema compliance on 5% of edge cases.


    Design a tiered eval gate strategy that fixes all three problems.
  hints:
    - >-
      Separate fast deterministic assertions from slower semantic LLM-judge
      runs.
    - >-
      Consider PR smoke suites vs. nightly/release full suites, plus bounded
      concurrency/retries.
  answer: >
    1. **Split into two tiers:** Run a fast, curated **PR smoke suite** (~50-80
    high-signal cases) on pull requests, and run the full 500-case suite on
    merge to `main` or nightly before production release.

    2. **Enforce hard deterministic gates first:** Validate JSON schemas,
    citation IDs, and tool-call types in code with a **0% tolerance** for
    structural failures so an average score bump never hides broken formatting.

    3. **Harden API execution:** Cap eval concurrency with a semaphore, retry
    transient `429`/`5xx` errors with exponential backoff + jitter, and
    distinguish infra errors from model quality failures (fail infra cleanly
    without misreporting quality).

    4. **Gate on multi-metric thresholds:** Require pass rate >= baseline -
    tolerance, 100% schema validity, and p95 latency/cost within budget.
---

## Beginner

An **eval gate in CI** is an automated check in your continuous integration pipeline that runs your AI application against a curated test set and blocks merging or deploying if quality, latency, or cost drops below defined thresholds.

**Analogy:** Traditional software has unit tests to prove `2 + 2 = 4`. An eval gate is the taste test before a restaurant sends a new recipe to customers—even if the kitchen equipment works, the dish does not go out if quality falls short.

```mermaid
flowchart TD
  Change["Prompt or Code Change"] --> Unit["Deterministic Checks (Schema + Citations)"]
  Unit -- "Fail" --> Reject["Block Deploy"]
  Unit -- "Pass" --> Judge["Eval Suite (Quality + Latency + Cost)"]
  Judge --> Threshold{"Meets Gate Thresholds?"}
  Threshold -- "Yes" --> Approve["Allow Merge or Deploy"]
  Threshold -- "No" --> Reject
```

### When to use eval gates in CI
- **Prompt, RAG, or model changes:** Whenever you edit system prompts, chunking, retrieval weights, or model versions.
- **Pre-production releases:** Before promoting a staging build to production traffic.

### When not to use full eval gates
- **On every documentation or CSS commit:** Use path filters or fast unit tests so unrelated changes do not trigger expensive LLM runs.

## Intermediate

Eval gates bridge offline evaluation and deployment safety. Unlike deterministic unit tests, LLM outputs have variance and external API dependencies, so naive gates either flake constantly or cost too much.

### Trade-offs and failure modes
- **Flaky stochastic failures:** Sampling variance or an LLM judge's inconsistency can fail a healthy PR. Using low temperature (`0`), multiple trials (`pass@k` or majority vote), and a small regression tolerance prevents alert fatigue.
- **Infra failures masquerading as quality drops:** If 10 of 50 eval cases fail due to a `429` rate limit, your accuracy score drops by 20% even though the model is fine. Separate infrastructure error counts from quality scores and retry transient errors with backoff.
- **Goodhart's Law on small datasets:** If developers tune prompts solely to pass a static 30-item CI set, quality on real production traffic can still degrade. Periodically refresh the golden set from production error analysis.
- **Aggregate score masking:** A higher overall average can hide a regression in safety, tool-calling, or JSON formatting. Always pair aggregate thresholds with per-category floors.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| PR smoke suite size | `30–100` cases | Keeps PR feedback under `2–5` minutes |
| Full release suite size | `200–1,000+` cases | Deep coverage before production promotion |
| Quality regression tolerance | `0%–2%` vs. baseline | Absorbs minor variance without hiding real drops |
| Schema / format pass rate | `100%` | Zero tolerance for broken JSON or invalid tool args |
| Max eval concurrency | `5–20` workers | Balances speed against provider RPM/TPM limits |

### Common mistakes
- **Running the full 1,000-case eval on every commit:** Slow pipelines tempt teams to disable the gate entirely.
- **Testing only happy-path examples:** Include adversarial inputs, empty retrievals, and edge cases in your CI set.
- **Ignoring cost and latency budgets:** A prompt that doubles output tokens can blow up production spend even if accuracy rises.
