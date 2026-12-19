---
slug: eval-failure-handling
number: 254
title: Failure Handling in Evals
track: ai-evals
summary: >-
  Distinguishing infra timeouts, parser failures, and model quality errors
  during eval runs.
prerequisites:
  - golden-datasets
related:
  - regression-evals-in-ci
  - repeat-runs-flaky-results
  - error-analysis
  - retries
quiz:
  beginner:
    - question: >-
        Why is it risky to treat an HTTP 429 rate-limit timeout during an eval
        run as a model quality score of 0?
      options:
        - It inflates token caching costs
        - It automatically deletes the golden dataset
        - >-
          It mixes transient infrastructure failures with actual model quality,
          making benchmarks noisy and misleading
        - It causes the LLM to switch from JSON to YAML
      answer: 2
      explanation: >-
        If a provider rate limit or network timeout lowers your accuracy metric
        from 88% to 79%, engineers cannot tell whether the prompt regressed or
        the API simply throttled the eval runner.
    - question: >-
        What are the three distinct failure buckets an eval harness should
        separate?
      options:
        - 'Font size, CSS layout, and browser cache'
        - 'Training loss, learning rate, and batch size'
        - 'SQL joins, DNS TTLs, and TLS handshakes'
        - >-
          Infrastructure/API errors, output parsing/schema errors, and true
          model quality failures
      answer: 3
      explanation: >-
        Separating infra errors (429/503/timeouts), parser/format errors
        (invalid JSON from target or judge), and genuine semantic/quality
        failures makes eval reports actionable.
    - question: >-
        What should happen when an evaluation run exceeds a configured
        infrastructure error rate (for example, >5% timed-out items)?
      options:
        - >-
          Mark the eval run as inconclusive/errored rather than reporting a
          valid quality score
        - Publish the partial score as a passing CI check
        - Silently drop the failed items and average only the remaining ones
        - Retry infinitely in a tight loop without backoff
      answer: 0
      explanation: >-
        Dropping failed items introduces survivorship bias (hard/long items time
        out more often), while scoring them as 0 distorts quality. Failing the
        run as "infra-errored" preserves metric integrity.
  intermediate:
    - question: >-
        Why does silently excluding timed-out eval cases from the denominator
        create survivorship bias?
      options:
        - Excluded cases are automatically added to the training set
        - >-
          Short, trivial prompts finish quickly while complex, long-output
          prompts are more likely to time out
        - Averaging fewer items always lowers variance
        - Providers charge double for excluded requests
      answer: 1
      explanation: >-
        Complex multi-step queries take longer and hit timeouts more often.
        Dropping them leaves disproportionately easy cases in the denominator,
        artificially inflating the reported pass rate.
    - question: >-
        When an LLM-as-a-judge fails to return valid JSON matching the scoring
        schema, what is the best recovery strategy?
      options:
        - Assign a score of 1.0 by default
        - Score the target model as 0.0 immediately
        - >-
          Retry the judge call with bounded exponential backoff (and/or
          constrained decoding) and record a separate judge_parse_error metric
        - Switch the target dataset to a smaller split
      answer: 2
      explanation: >-
        A judge formatting error is an evaluator failure, not a target model
        failure. Using structured outputs plus bounded retries recovers most
        transient glitches, while tracking judge_parse_error exposes broken
        judge prompts.
    - question: >-
        How should an eval runner handle concurrency against a rate-limited LLM
        API?
      options:
        - 'Fire all 1,000 requests in a single asyncio.gather without limits'
        - Disable HTTP timeouts completely
        - Run every item sequentially with a 10-second sleep
        - >-
          Use a bounded semaphore/rate limiter with exponential backoff + jitter
          and per-item checkpointing
      answer: 3
      explanation: >-
        Bounded concurrency respects RPM/TPM quotas, backoff with jitter
        recovers from 429s without thundering herds, and checkpointing lets
        interrupted runs resume without re-paying for completed items.
scenario:
  prompt: >
    Your nightly evaluation suite runs 400 test cases using an LLM judge. Over
    the last week, the reported faithfulness score has swung wildly between 71%
    and 89% even though no prompts or models changed.


    Digging into the logs, you notice 15–60 requests per night hit HTTP 429 or
    ReadTimeout, and the harness catches exceptions and returns `score = 0.0`.
    Occasionally the judge also returns prose instead of JSON, which also falls
    back to `0.0`.


    Redesign the eval runner's failure handling so quality metrics are
    trustworthy and runs are resilient.
  hints:
    - >-
      Separate infra errors, judge parse errors, and target model quality
      failures into distinct statuses.
    - >-
      Add bounded concurrency, retries with jitter, checkpointing, and an
      infra-error threshold that marks the run inconclusive rather than
      reporting a fake quality drop.
  answer: >
    - **Root cause:** Conflating transient API/network failures and judge
    formatting errors with `score = 0.0` turns API load fluctuations into fake
    quality regressions.


    **Concrete redesign**

    1. **Typed item outcomes:** Record each item's status explicitly as `ok`,
    `infra_error`, `target_parse_error`, or `judge_error` instead of collapsing
    everything to `0.0`.

    2. **Resilient execution:** Add an `asyncio.Semaphore` + token-bucket rate
    limiter, retry `429`/`5xx`/timeouts up to 3 times with exponential backoff +
    jitter, and enforce structured outputs (`response_format` / Pydantic) on the
    judge.

    3. **Checkpoint results:** Persist completed item results to disk/DB as they
    finish so partial runs can resume without re-running expensive items.

    4. **Report integrity gate:** Surface `infra_error_rate` separately. If
    `infra_error_rate > 2%`, mark the run status as `INCONCLUSIVE` (alerting on
    infra) rather than reporting a misleading quality score.
---

## Beginner

**Failure handling in evals** is the practice of separating infrastructure errors (rate limits, network timeouts), formatting/parser errors, and genuine model quality failures so that benchmark scores reflect actual AI behavior rather than API flakiness.

**Analogy:** Imagine grading a student's exam, but whenever the printer jams or a page is smudged by rain, you mark the question "Wrong." The student's grade now measures printer reliability, not their knowledge.

```mermaid
flowchart TD
  Run["Run Eval Item"] --> API{"API / Network OK?"}
  API -- "No: 429 or Timeout" --> Retry{"Retries left?"}
  Retry -- "Yes" --> Backoff["Wait with Backoff + Jitter"] --> Run
  Retry -- "No" --> Infra["Tag: infra_error"]
  API -- "Yes" --> Parse{"Valid Output / Judge JSON?"}
  Parse -- "No" --> ParseErr["Tag: parse_error"]
  Parse -- "Yes" --> Score["Record Quality Score"]
```

### When failure handling matters most
- **Large batch runs and CI gates:** Firing hundreds of parallel LLM calls almost always triggers `429 Too Many Requests` or occasional `503` responses unless handled cleanly.
- **LLM-as-a-judge pipelines:** Every item makes at least two LLM calls (target + judge), doubling the chance of a transient API or JSON-parsing hiccup.

### When a failure *is* a quality error
- **Target model schema failure:** If the *evaluated application* is supposed to return valid JSON tool arguments and fails to do so, that is a `target_parse_error`—a real product failure that should count against the system, unlike a *judge* parse error.

## Intermediate

Without explicit error taxonomy, evaluation dashboards suffer from **metric pollution** and **survivorship bias**.

### Trade-offs and failure modes
- **Scoring errors as `0.0` vs. excluding them:** Scoring `429` timeouts as `0.0` artificially depresses quality scores during provider congestion. Conversely, silently excluding failed items creates **survivorship bias** because complex, long-context prompts are far more likely to time out than short trivial ones. The right answer is to retry transiently, enforce an **inconclusive run threshold** (e.g., fail the run as `infra_errored` if `> 2–5%` of items fail due to infra), and track error rates as first-class metrics.
- **Concurrency vs. rate-limit thrashing:** High concurrency speeds up CI feedback, but exceeding provider RPM/TPM quotas triggers cascading `429` retries that make the overall run *slower* than a well-paced queue.
- **Judge errors vs. target errors:** Never mix evaluator bugs (`judge_error`) with application bugs (`target_parse_error` or `quality_fail`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max eval concurrency | `5–25` workers | Balances run speed against provider RPM/TPM limits |
| Transient retry limit | `2–4` attempts | Recovers from `429`/`503`/timeouts with exponential backoff + jitter |
| Per-item timeout | `30–90` seconds | Prevents hung sockets from stalling an entire CI job |
| Max infra error rate | `1%–5%` | Marks run `INCONCLUSIVE` instead of publishing polluted quality scores |

### Common mistakes
- **Bare `try/except` returning `0.0`:** Swallowing exceptions hides provider outages and broken API keys behind a fake quality regression.
- **No incremental checkpointing:** If item #390 crashes an eval run and nothing was saved, you pay twice in time and tokens to re-run items 1–389.

## Worked Example

Here is a clean Python pattern using typed item outcomes so infra errors, judge errors, and quality scores never get mixed:

```python
from dataclasses import dataclass
from enum import Enum
import asyncio

class EvalStatus(str, Enum):
    OK = "ok"
    INFRA_ERROR = "infra_error"       # 429, 503, network timeout after retries
    TARGET_PARSE_ERROR = "target_parse_error"  # App returned invalid schema
    JUDGE_ERROR = "judge_error"       # Judge failed to return valid verdict

@dataclass
class ItemResult:
    item_id: str
    status: EvalStatus
    score: float | None = None
    error_detail: str | None = None

def summarize_run(results: list[ItemResult], max_infra_error_rate: float = 0.02) -> dict:
    total = len(results)
    infra_errors = [r for r in results if r.status == EvalStatus.INFRA_ERROR]
    judge_errors = [r for r in results if r.status == EvalStatus.JUDGE_ERROR]
    scored = [r for r in results if r.status in (EvalStatus.OK, EvalStatus.TARGET_PARSE_ERROR)]

    infra_rate = len(infra_errors) / total if total else 0.0
    if infra_rate > max_infra_error_rate:
        return {
            "run_state": "INCONCLUSIVE",
            "infra_error_rate": round(infra_rate, 4),
            "judge_error_count": len(judge_errors),
        }

    # Target parse errors count as 0.0 quality; infra/judge errors are not mixed in
    avg_score = sum(r.score or 0.0 for r in scored) / len(scored) if scored else 0.0
    return {
        "run_state": "COMPLETE",
        "quality_score": round(avg_score, 4),
        "infra_error_rate": round(infra_rate, 4),
        "judge_error_count": len(judge_errors),
    }
```

Notice how `TARGET_PARSE_ERROR` (with `score=0.0`) still penalizes the evaluated system, while `INFRA_ERROR` and `JUDGE_ERROR` are tracked separately and trigger an `INCONCLUSIVE` verdict if they exceed 2% of the suite.
