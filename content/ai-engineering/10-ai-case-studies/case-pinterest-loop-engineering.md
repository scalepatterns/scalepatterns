---
slug: case-pinterest-loop-engineering
number: 412
title: "Pinterest: Loop Engineering & Agent Determinism"
track: "ai-production-case-studies"
summary: >-
  Addressing 1-in-10 result flips in analytics agents through loop
  engineering, deterministic state transitions, and variance-aware
  verification.
prerequisites:
  - repeat-runs-flaky-results
  - harness-engineering
  - the-agent-loop
related:
  - structured-outputs
  - stop-conditions
  - case-coinbase-fraud-agent-evals
quiz:
  beginner:
    - question: >-
        Why can running the exact same analytics agent twice with identical code
        and inputs produce different results 10% of the time?
      options:
        - SQL tables randomly scramble primary keys
        - >-
          Stochastic LLM token sampling, dynamic batching/floating-point
          non-determinism, and multi-step loop branching compound variance
        - GitHub Actions mutates code between runs
        - Python lists sort randomly by default
      answer: 1
      explanation: >-
        In multi-turn loops, even a tiny variation on step 1 (e.g., phrasing a
        SQL filter slightly differently) cascades into completely different final
        analytics numbers.
    - question: >-
        What is 'loop engineering' for production agents?
      options:
        - Running `while true` with no exit condition
        - >-
          Designing deterministic harness controls—schema constraints,
          validation checks, fixed tool transitions, and retry/repair loops—so
          agent outcomes converge reliably
        - Removing all SQL checks from analytics agents
        - Setting temperature to 2.0
      answer: 1
      explanation: >-
        Moving structure and verification from hopeful prompting into the
        surrounding execution loop drives variance down dramatically.
    - question: >-
        Why is running an agent eval suite only 1 time per test case risky for
        multi-step agents?
      options:
        - Single runs double cloud storage costs
        - >-
          A 90% single-run reliability looks green on lucky runs while failing 1
          in 10 real users
        - Single runs cannot parse integers
        - CI runners require 100 runs minimum
      answer: 1
      explanation: >-
        Repeating trials (`pass@k` and `pass^k`) exposes silent flakiness before
        production users hit it.
  intermediate:
    - question: >-
        If a 5-step analytics agent has 95% reliability per step and no loop
        validation/repair, roughly what is the end-to-end reliability across all
        5 steps?
      options:
        - 95%
        - ~77% (0.95^5)
        - 99.9%
        - 50%
      answer: 1
      explanation: >-
        Compounding errors across sequential LLM steps multiply failure rates
        quickly unless intermediate steps are deterministically verified and
        repaired.
    - question: >-
        Which harness changes reduce variance most effectively in an analytics /
        text-to-SQL agent?
      options:
        - Adding motivational sentences to the system prompt
        - >-
          Pinned semantic metrics definitions, constrained tool schemas,
          dry-run SQL EXPLAIN/lint verification inside the loop, and
          deterministic post-processing
        - Allowing arbitrary Python `eval()` without checks
        - Removing schema metadata from context
      answer: 1
      explanation: >-
        Grounding table/metric definitions and validating SQL syntax/joins
        deterministically inside the loop eliminates whole classes of flaky
        drift.
    - question: >-
        Why does `pass^k` (all k runs succeed) matter more than `pass@k` (at
        least 1 of k succeeds) for an enterprise analytics agent?
      options:
        - Users only inspect the first run and expect the right numbers every time
        - "`pass^k` is always higher than `pass@k`"
        - "`pass@k` cannot be measured on SQL"
        - "`pass^k` removes the need for deterministic schemas"
      answer: 0
      explanation: >-
        Business stakeholders cannot tell whether an unverified analytics answer
        was the 1-in-10 wrong flip; consistency on every single run (`pass^k`)
        is mandatory.
scenario:
  prompt: >
    Your BI analytics agent converts natural-language executive questions into
    SQL queries. In testing, running the exact same suite twice flips 1 in 10
    answers (different joins, slightly altered date filters, or malformed SQL)
    even with `temperature=0`.


    Redesign the agent loop to minimize result variance and measure determinism
    in CI.
  hints:
    - >-
      Shrink degrees of freedom: canonical semantic layer/metric templates,
      structured outputs, and deterministic SQL/result validation inside the
      loop.
    - >-
      Run repeat trials (`pass^k`) in CI to quantify variance rather than
      trusting single-run pass rates.
  answer: >
    1. **Constrain the action space:** Replace raw ad-hoc table guessing with a
    curated semantic metric layer (approved joins, canonical date-window macros)
    and strict structured tool arguments.

    2. **Loop verification + self-correction:** Before executing or returning,
    run deterministic checks inside the loop: SQL parser + `EXPLAIN` dry-run +
    semantic check (e.g., disallow Cartesian joins or missing partition filters),
    feeding exact compiler/DB errors back for up to 2 bounded repair attempts.

    3. **Measure `pass^k` in CI:** Run each golden analytics prompt `k = 5`
    times in CI and gate on `pass^5` (every run yields identical normalized
    result sets) rather than single-run luck.
tradeoff:
  constraint: >-
    Even with identical code and `temperature=0`, multi-step LLM agents suffer
    stochastic drift and compounding step errors that flip production answers
    ~10% of the time.
  decision: >-
    Engineer deterministic guardrails into the agent loop—semantic templates,
    structured outputs, dry-run SQL/schema validation, bounded repair loops,
    and repeat-trial `pass^k` CI gates.
  tradeoffAccepted: >-
    Higher upfront harness engineering effort, slightly higher per-query repair
    latency on retries, and narrower flexibility than completely unconstrained
    code generation.
  flipCondition: >-
    For brainstorming or exploratory creative tasks where variance is desirable,
    strict determinism gates add unnecessary friction.
---

## Beginner

In traditional software, running the same deterministic function twice gives the same output 100% of the time. In AI agents, teams routinely discover that **1 in 10 runs flips**—even with unchanged code and `temperature=0`. Pinterest's lesson on **loop engineering** shows that reliability comes from **what the surrounding loop enforces**, not from hoping the LLM stays consistent.

**Analogy:** You do not ask an apprentice accountant to do mental math with zero calculator and never double-check. You give them standard ledger templates, an automatic balance checker, and a rule that rejects mismatched totals before anyone sees the report.

```mermaid
flowchart LR
  Query["User Question"] --> Gen["Agent Proposes Structured Query / Metric"]
  Gen --> Check{"Deterministic Validator (AST + Schema + Policy)"}
  Check -- "Invalid" --> Repair["Feed Exact Error Back (Max N Retries)"]
  Repair --> Gen
  Check -- "Valid" --> Exec["Execute & Return Verified Result"]
```

### Why multi-step agents flip
1. **Compounding error math:** Even `95%` reliability per step drops to `0.95^5 ≈ 77%` over 5 unchecked steps.
2. **Hardware/batching jitter:** Even at `temperature=0`, GPU batching and MoE routing can flip borderline tokens.
3. **Unconstrained degrees of freedom:** Letting an agent invent SQL joins from 200 raw tables invites ambiguity.

## Intermediate

### Loop Engineering Levers That Collapse Variance

| Layer | Unconstrained Agent (Flaky) | Engineered Loop (Deterministic) |
| :--- | :--- | :--- |
| **Input / state** | Freeform prompt over raw schemas | Semantic metric layer + canonical date/filter definitions |
| **Action contract** | Free-text SQL blobs | Structured JSON tool arguments / parameterized templates |
| **Verification** | None before returning | SQL AST lint + `EXPLAIN` dry-run + empty/sanity checks |
| **CI measurement** | Single run (`pass@1`) | Multi-trial consistency (`pass^k`, normalized output hash equality) |

### `pass@k` vs. `pass^k`
- **`pass@k`**: At least 1 of `k` runs succeeds (great when a compiler or test suite picks the winner).
- **`pass^k`**: All `k` runs succeed identically (mandatory for analytics and customer-facing workflows where the user trusts the first answer).

### Hardening the execution harness against variance
- **Normalize and canonicalize outputs:** Enforce canonical SQL ordering (`ORDER BY`), explicit timezone/currency rules, and deterministic post-processing outside the LLM so equivalent runs never diverge on formatting.
- **Bound repair loops and fail clearly:** When an AST validator or `EXPLAIN` dry-run catches an invalid join or missing partition filter, return the exact structured error to the agent for up to 2–3 repair turns—and surface an honest ambiguity prompt to the user if retries exhaust instead of guessing.
- **Snapshot schema & semantic definitions:** Pin table descriptions, metric formulas, and tool schemas in version control so silent catalog drift cannot destabilize loop accuracy.

## Worked Example

An illustrative repeat-trial determinism evaluator (`pass^k`) comparing normalized query outputs across `k` runs of the same agent test case:

```ts
interface TrialOutcome {
  passedCheck: boolean;
  normalizedResultHash: string;
}

function evaluateDeterminism(trials: TrialOutcome[]) {
  const k = trials.length;
  const passCount = trials.filter((t) => t.passedCheck).length;
  const uniqueHashes = new Set(trials.map((t) => t.normalizedResultHash));

  return {
    trials: k,
    allPassed: passCount === k,
    deterministicAcrossAllRuns: passCount === k && uniqueHashes.size === 1,
    singleRunPassRate: Number((passCount / k).toFixed(2)),
  };
}

console.log(
  evaluateDeterminism([
    { passedCheck: true, normalizedResultHash: "abc123" },
    { passedCheck: true, normalizedResultHash: "abc123" },
    { passedCheck: false, normalizedResultHash: "err_sql" }, // 1 flaky flip caught!
  ])
);
```
