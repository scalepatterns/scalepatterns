---
slug: user-feedback-loops
number: 278
title: User Feedback Loops
track: ai-evals
summary: >-
  Turning thumbs-up/down, edits, and abandonment signals into new golden test
  cases.
prerequisites:
  - golden-datasets
  - error-analysis
related:
  - human-labeling
  - regression-evals-in-ci
  - ab-testing-prompts
quiz:
  beginner:
    - question: >-
        What is the difference between explicit and implicit user feedback in AI
        products?
      options:
        - Implicit feedback requires a 10-question survey on every turn
        - Explicit feedback only comes from unit tests
        - >-
          Explicit feedback is a direct rating (thumbs up/down, comment), while
          implicit feedback is behavioral (copying an answer, editing a draft,
          or abandoning)
        - There is no difference between them
      answer: 2
      explanation: >-
        Explicit signals (thumbs up/down, star ratings) are high-intent but
        sparse, whereas implicit signals (accept/edit distance in a copilot,
        follow-up rephrasing, abandonment) occur on almost every session.
    - question: >-
        Why should you NOT blindly treat every thumbs-down response as an
        automatic golden dataset failure?
      options:
        - Thumbs-down clicks delete the trace
        - Thumbs-down events cannot be stored in SQL
        - Golden datasets only accept thumbs-up examples
        - >-
          Users sometimes downvote accurate refusals (like "I cannot access your
          private account") or submit noisy clicks
      answer: 3
      explanation: >-
        Users often downvote policy-compliant refusals or queries outside the
        app's scope. Triaging and human-verifying feedback before adding it to
        golden datasets keeps your test suite clean.
    - question: What is the "flywheel" benefit of a user feedback loop?
      options:
        - >-
          Real production failures continuously expand your regression evals so
          fixed bugs never return
        - It eliminates the need for version control
        - It removes all latency from LLM calls
        - It replaces authentication checks
      answer: 0
      explanation: >-
        Converting triaged production failures into permanent regression cases
        ensures every real-world bug you fix stays fixed across future prompt
        and model upgrades.
  intermediate:
    - question: >-
        In an AI coding or email-drafting assistant, which implicit signal often
        correlates better with quality than thumbs-up/down?
      options:
        - Browser font size
        - >-
          Acceptance rate and edit distance (how much the user rewrote the
          suggested draft before sending/committing)
        - Total number of CSS files loaded
        - Time of day in UTC
      answer: 1
      explanation: >-
        Very few users click thumbs-up/down during flow work, but nearly every
        user either accepts, edits, or discards the generated draft—giving
        dense, objective signal on usefulness.
    - question: >-
        Why can optimizing a prompt solely on thumbs-up rate lead to
        "sycophancy" or hallucination?
      options:
        - Sycophancy reduces token count
        - Thumbs-up buttons increase temperature
        - >-
          Users often rate confident, accommodating answers higher than honest
          "I don't know" refusals
        - Evaluators cannot read thumbs-up events
      answer: 2
      explanation: >-
        Rewarding raw user satisfaction alone can incentivize the model to agree
        with false premises or guess when uncertain. Pair user feedback with
        faithfulness and policy checks.
    - question: >-
        What is the key link required in your telemetry to close the feedback
        loop from UI click to golden dataset?
      options:
        - Running a cron job that guesses which trace was clicked
        - Storing only the user's IP address
        - Saving only the final 10 characters of the answer
        - >-
          Attaching the exact `trace_id` (and `prompt_version`) to every UI
          feedback event so you can reconstruct the full prompt, retrieved
          chunks, and tool calls
      answer: 3
      explanation: >-
        Without `trace_id` linking the feedback button to the backend trace, you
        know a user was unhappy but cannot see which retrieved chunks or tool
        outputs caused the failure.
scenario:
  prompt: |
    Your internal AI knowledge assistant gets 8,000 queries a week, but only
    1.5% of responses receive a thumbs-up or thumbs-down click. Worse, half of
    the thumbs-down clicks are users angry that the bot refused to answer
    HR salary questions (which it is supposed to refuse).

    Meanwhile, engineers notice users frequently rephrase the exact same
    question three times in a row and then leave.

    Design a User Feedback Loop that captures stronger signal and turns real
    failures into golden eval cases without polluting the test suite.
  hints:
    - >-
      Combine sparse explicit feedback with dense implicit signals (re-queries,
      copy/citation clicks, abandonment).
    - >-
      Add a lightweight triage/curation step before promoting cases to the
      golden dataset.
  answer: >
    1. **Link UI events to backend `trace_id`:** Every explicit click and
    implicit event (`copy_answer`, `citation_click`, `immediate_requery`,
    `session_abandon`) logs the exact `trace_id` and `prompt_version`.

    2. **Track implicit friction signals:** Treat rapid re-querying (same user
    asking a semantically similar question within 60 seconds) and
    zero-engagement abandonment as high-signal failure candidates, increasing
    coverage well beyond 1.5%.

    3. **Triage before promoting to golden datasets:** Route negative signals
    into an error-analysis queue where an engineer/annotator tags the root cause
    (`bad_retrieval`, `hallucination`, `missing_doc`, or `correct_refusal`).

    4. **Promote verified bugs into CI:** Add confirmed failures (with expected
    behavior or rubric) to the golden regression suite, while keeping
    `correct_refusal` cases in a separate policy-compliance bucket so the bot is
    never penalized for following rules.
---

## Beginner

**User feedback loops** connect real-world user reactions—both **explicit** (thumbs-up/down, star ratings, bug reports) and **implicit** (copying an answer, editing a draft, re-asking the same question, or abandoning the chat)—back into your evaluation datasets and prompt improvements.

**Analogy:** A restaurant that only tastes its own food in the kitchen misses what diners actually leave on their plates. Watching which dishes come back half-eaten (implicit) and reading comment cards (explicit) tells the chef which recipes need fixing.

```mermaid
flowchart LR
  User["User Interaction"] --> Exp["Explicit: Thumbs Up/Down, Comment"]
  User --> Imp["Implicit: Copy, Edit Distance, Re-query"]
  Exp --> Join["Join with trace_id + prompt_version"]
  Imp --> Join
  Join --> Triage["Human Triage & Error Analysis"]
  Triage -- "Confirmed Bug" --> Golden["Add to Golden Regression Set"]
  Triage -- "Valid Refusal / Noise" --> Ignore["Keep Out of Failure Set"]
```

### When to build user feedback loops
- **Post-launch AI products:** Synthetic and pre-launch golden sets never cover all the creative ways real users phrase questions.
- **High-volume copilots:** Where accept/reject/edit actions happen naturally on every generation.

### When user feedback is insufficient alone
- **Pre-launch gating:** You need golden datasets and offline evals *before* exposing users to broken prompts.

## Intermediate

Building a reliable feedback loop requires dealing with **selection bias**, **sparse explicit clicks**, and **misaligned incentives**. Relying on raw thumbs-up percentage as a single KPI often misleads teams.

### Trade-offs and failure modes
- **Extreme sparsity and negativity bias:** Typically only 1%–5% of turns get an explicit click, and frustrated users click far more often than satisfied ones.
- **Implicit signals need context:** Copying an answer or clicking a citation is usually positive, whereas rapid re-querying or immediate tab closure signals friction—unless the user simply got their answer in one glance and left.
- **Sycophancy trap:** Users often upvote confident, accommodating answers even when they contain subtle inaccuracies. Never drop faithfulness or policy evals in favor of raw user satisfaction.
- **Unvetted dataset poisoning:** Auto-adding every downvoted trace into CI golden tests bakes in user mistakes and valid safety refusals. Always triage first.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Re-query window | `30–90 seconds` | Detects repeated rephrasing as an implicit failure signal |
| Feedback-to-golden triage | `Weekly` (20–50 traces) | Keeps regression suites fresh with real failures |
| Trace retention | `30–90 days` | Ensures `trace_id` payloads exist when feedback is reviewed |
| Implicit edit threshold | `> 30%–50%` chars changed | Flags weak draft generations in copilot UIs |

### Common mistakes
- **Missing `trace_id` on UI events:** Logging `"thumbs_down": 1` without the backend trace ID makes debugging impossible.
- **Treating low click volume as "no news is good news":** Silence usually means users gave up, not that quality is 100%.

## Worked Example

Here is a FastAPI endpoint and triage flow linking UI feedback events to a backend `trace_id`, then filtering candidates for golden-dataset curation:

```python
from datetime import datetime, timezone
from typing import Literal
from pydantic import BaseModel

class FeedbackEvent(BaseModel):
    trace_id: str
    signal_type: Literal["thumbs_up", "thumbs_down", "copy", "requery", "edit"]
    edit_ratio: float | None = None  # 0.0 = accepted as-is, 1.0 = completely rewritten
    comment: str | None = None

def is_triage_candidate(ev: FeedbackEvent) -> bool:
    """Flag high-signal negative interactions for human review before golden promotion."""
    if ev.signal_type in ("thumbs_down", "requery"):
        return True
    if ev.signal_type == "edit" and ev.edit_ratio is not None and ev.edit_ratio > 0.4:
        return True
    return False

def record_feedback(ev: FeedbackEvent, store: list[dict]) -> dict:
    entry = {
        "trace_id": ev.trace_id,
        "signal": ev.signal_type,
        "needs_triage": is_triage_candidate(ev),
        "recorded_at": datetime.now(timezone.utc).isoformat(),
    }
    store.append(entry)
    return entry
```

Only `needs_triage=True` traces enter the weekly error-analysis queue, where engineers verify whether the trace represents a real bug to promote into the golden dataset.
