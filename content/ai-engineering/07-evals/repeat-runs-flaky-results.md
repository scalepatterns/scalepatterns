---
slug: repeat-runs-flaky-results
number: 268
title: Repeat Runs for Flaky Results
track: ai-evals
summary: >-
  Running multiple trials and tracking pass@k / variance to handle stochastic
  LLM outputs.
prerequisites:
  - golden-datasets
  - temperature-and-top-p
related:
  - regression-evals-in-ci
  - eval-failure-handling
  - judge-calibration
quiz:
  beginner:
    - question: Why can running an LLM evaluation only once per test case produce misleading results?
      options:
        - LLMs always return identical tokens regardless of configuration
        - Sampling and non-deterministic hardware execution can cause outputs to vary across runs
        - Evaluation scripts delete passing test cases after the first run
        - Single-run evaluations cannot measure token counts
      answer: 1
      explanation: >-
        Because LLM decoding often uses non-zero temperature and GPU floating-point
        operations can be non-deterministic, a single run may pass or fail by luck.
        Repeating trials reveals the true pass rate and variance.
    - question: What does pass@k measure when evaluating an LLM or coding agent across k trials?
      options:
        - The average latency of k sequential API calls
        - The probability that at least one of k generated attempts passes the check
        - The exact number of tokens consumed in k prompts
        - The requirement that all k attempts must fail before alerting
      answer: 1
      explanation: >-
        pass@k measures whether at least one of k independent attempts succeeds,
        which is useful when a user or automated verifier can pick a working
        solution from multiple candidates.
    - question: How does pass^k (pass-to-the-k) differ from pass@k?
      options:
        - pass^k measures the probability that all k trials succeed
        - pass^k only applies to embedding models
        - pass^k ignores failed tool calls
        - pass^k is always higher than pass@k for the same trials
      answer: 0
      explanation: >-
        pass^k (p^k, where p is single-trial success rate) estimates the chance
        that every single one of k runs succeeds, making it the right metric for
        autonomous workflows where one failure breaks user trust.
  intermediate:
    - question: >-
        If a task has a single-run success probability of p = 0.8, what is the
        approximate pass@3 (at least one success in 3 independent runs) and
        pass^3 (all 3 succeed)?
      options:
        - "pass@3 = 0.512, pass^3 = 0.992"
        - "pass@3 = 0.800, pass^3 = 0.800"
        - "pass@3 = 0.992, pass^3 = 0.512"
        - "pass@3 = 0.240, pass^3 = 0.600"
      answer: 2
      explanation: >-
        pass@3 = 1 - (1 - 0.8)^3 = 1 - 0.008 = 0.992, while pass^3 = 0.8^3 =
        0.512. High pass@k can hide poor reliability when consistency on every
        run is required.
    - question: >-
        Why can setting temperature=0 still fail to guarantee 100% identical
        outputs across repeat API runs?
      options:
        - Temperature=0 disables the system prompt
        - Mixture-of-Experts routing, dynamic batching, and floating-point non-determinism can alter logits
        - Greedy decoding always picks the lowest-probability token
        - JSON schemas force random key ordering on every call
      answer: 1
      explanation: >-
        Even with greedy decoding (temperature=0), differences in GPU kernel
        reduction order, continuous batching sizes, or Mixture-of-Experts routing
        can break ties differently and change subsequent tokens.
    - question: >-
        What is the best strategy to control CI cost while still detecting flaky
        eval regressions?
      options:
        - Run 50 trials on every pull request for every test case
        - Disable evals in CI and only check production logs monthly
        - >-
          Run a deterministic fast gate (k=1, temperature=0) on every PR and
          run multi-trial (k=3 to 5) variance checks on release branches or
          quarantined flaky cases
        - Replace all golden datasets with a single hardcoded prompt
      answer: 2
      explanation: >-
        Tiering repeat runs keeps PR feedback fast and affordable while still
        measuring variance and pass^k on high-risk or historically noisy cases
        before release.
scenario:
  prompt: |
    Your team ships a SQL-generation assistant. On Monday, the CI eval suite
    passes with 92% accuracy on 200 golden queries. On Tuesday, with zero code
    or prompt changes, an engineer re-runs the same suite and gets 86%, failing
    the 90% merge gate.

    Checking the logs, you see `temperature=0.4` in the eval runner, each test
    runs once (`k=1`), and 18 queries flip between valid and invalid SQL across
    runs.

    How do you redesign the eval pipeline so CI gates are trustworthy without
    blowing up token costs?
  hints:
    - Consider separating decoding settings for evals vs production, and using multiple trials for noisy cases.
    - Think about confidence intervals, pass^k vs pass@k, and tiered CI execution.
  answer: |
    1. **Pin eval decoding settings where appropriate:** If production uses `temperature=0.4`, decide whether CI should test at `temperature=0` (to isolate prompt/code regressions from sampling noise) plus a smaller multi-trial run at production temperature.
    2. **Run `k` repeat trials and track variance:** Run `k=3` to `k=5` trials per case on the noisy subset (or nightly full suite) and report mean pass rate, standard deviation, and `pass^k` rather than a single `k=1` snapshot.
    3. **Use statistical gating instead of a brittle point threshold:** Compare the candidate's mean score and confidence interval (e.g., Wilson score interval or paired bootstrap) against the baseline, and quarantine or flag chronically flaky cases for prompt/tool hardening.
    4. **Tier CI execution:** Run fast `k=1` deterministic checks on every PR and multi-trial variance checks on main/release branches to balance cost and signal.
---

## Beginner

**Repeat runs** execute the same evaluation test case multiple times (`k` trials) to measure how consistently an LLM or agent performs, rather than trusting a single lucky or unlucky run. Because language models sample tokens probabilistically and distributed GPU inference can introduce subtle numerical differences, a prompt that passes once might fail on the next attempt.

**Analogy:** Testing a basketball player's free-throw skill with a single shot tells you almost nothing—they might make a lucky swish or miss on an off moment. Having them shoot ten times gives you a reliable percentage and shows how consistent their form really is.

```mermaid
flowchart TD
  Case["Test Case Input"] --> Run1["Trial 1"]
  Case --> Run2["Trial 2"]
  Case --> RunK["Trial k"]
  Run1 --> Score["Aggregate Metrics"]
  Run2 --> Score
  RunK --> Score
  Score --> PassAt["pass@k: at least 1 passes"]
  Score --> PassAll["pass^k: all k pass"]
  Score --> Var["Mean + Variance"]
```

### When to use repeat runs
- **Stochastic workflows:** Tasks using non-zero temperature, creative synthesis, or multi-step agent loops where one early choice changes the entire path.
- **Noisy CI gates:** When identical commits alternately pass and fail eval thresholds.
- **Reliability-critical agents:** Measuring `pass^k` (probability that all `k` trials succeed) when users expect dependable behavior on the first try.

### When a single run is enough
- **Strictly deterministic checks:** Unit tests on parsers, regexes, or classification models running with greedy decoding and verified zero-variance outputs.

## Intermediate

Repeating evaluations trades **linearly higher token cost and runtime** for **statistical confidence**. Choosing the right aggregation metric matters because `pass@k` and `pass^k` answer opposite product questions: `pass@k` ($1 - (1 - p)^k$) measures capability when a system can retry or pick the best of $k$ candidates, whereas `pass^k` ($p^k$) measures consistency when the user only sees one attempt.

### Trade-offs and failure modes
- **Masking unreliability with `pass@k`:** A coding agent with a 50% single-run pass rate achieves `pass@5 = 96.9%`, which looks great on paper but means half of real users hit a failure on their first try.
- **Temperature=0 illusion:** Setting `temperature=0` reduces sampling variance, yet Mixture-of-Experts routing, dynamic batching, and floating-point non-determinism across GPUs can still produce occasional flips.
- **Cost explosion:** Multiplying a 500-case golden dataset by `k=10` turns 500 LLM calls into 5,000 calls per commit, slowing down developer velocity.
- **Judge variance compounding model variance:** If an LLM-as-a-judge also runs with non-zero temperature, variance comes from both the system under test and the grader.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Trials per case (`k`) | `3–5` (CI), `5–10` (benchmarks) | Balances variance visibility against API spend |
| Eval temperature | `0.0` (regression) or prod value | Isolates code regressions vs real-world sampling spread |
| Judge temperature | `0.0` | Minimizes grader-induced flakiness |
| Flake quarantine threshold | `20%–80%` pass rate | Identifies ambiguous prompts or underspecified tests |

### Common mistakes
- **Setting a hard cutoff on `k=1`:** Failing builds on a 90% threshold when the standard error of a 100-item binomial sample is roughly ±3% guarantees false alarms.
- **Averaging across trials without reporting spread:** Reporting only the mean hides bimodal cases that pass 50% of the time and fail catastrophically the other 50%.
- **Retrying failed evals until green:** Re-running a failing CI eval without fixing the underlying instability masks real regressions.
