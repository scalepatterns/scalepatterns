---
slug: pairwise-comparison
number: 269
title: Pairwise Comparison
track: ai-evals
summary: >-
  Side-by-side preference judging with position swapping to mitigate ordering
  bias.
prerequisites:
  - llm-as-a-judge
related:
  - rubric-scoring
  - judge-calibration
  - ab-testing-prompts
quiz:
  beginner:
    - question: What is pairwise comparison in LLM evaluation?
      options:
        - Scoring a single response on a 1-to-100 scale without any reference
        - Showing two candidate responses side by side and choosing which is better
        - Running the same prompt twice to check token latency
        - Comparing the byte size of two JSON schemas
      answer: 1
      explanation: >-
        Pairwise comparison presents two outputs (A and B) for the same input
        and asks a human or LLM judge which response is better (or whether they
        tie), which is often easier and more consistent than absolute scoring.
    - question: Why should you swap the order of responses A and B when using an LLM judge?
      options:
        - To double the input token limit
        - To detect and cancel position bias where a judge favors whichever option appears first or second
        - To force the model to output valid YAML
        - To eliminate the need for a system prompt
      answer: 1
      explanation: >-
        LLM judges frequently exhibit position bias (preferring Response A over
        Response B simply because it appears first, or vice versa). Running both
        (A, B) and (B, A) reveals inconsistent judgments.
    - question: When is pairwise comparison especially useful compared to absolute scoring?
      options:
        - When comparing two prompt versions on open-ended writing quality
        - When checking if an integer output equals 42
        - When validating a strict regex pattern
        - When measuring HTTP 200 status codes
      answer: 0
      explanation: >-
        For open-ended tasks like summarization, tone, or helpfulness, judges
        agree much more reliably on "which of these two is better?" than on
        whether an isolated response deserves a 3 or a 4 out of 5.
  intermediate:
    - question: >-
        You run position-swapped pairwise evaluation on 100 queries. On 15
        queries, the judge picks the first position in both (A, B) and (B, A)
        orderings. How should those 15 queries be recorded?
      options:
        - Count them all as wins for Model A
        - Count them all as wins for Model B
        - Record them as ties or position-inconsistent results rather than wins
        - Delete the 15 queries from the dataset
      answer: 2
      explanation: >-
        If a judge prefers whichever answer is placed first in both orderings,
        it has no genuine preference—only position bias. Recording these as ties
        (or flagging them for human review) prevents biased win-rate inflation.
    - question: >-
        Which bias causes an LLM judge to prefer a longer, more padded answer
        over a concise, accurate one in pairwise comparisons?
      options:
        - Position bias
        - Verbosity bias
        - Recency bias
        - Selection bias
      answer: 1
      explanation: >-
        Verbosity bias occurs when judges equate length with thoroughness or
        quality. Mitigating it requires explicit rubric instructions rewarding
        conciseness and penalizing filler.
    - question: >-
        How do teams convert many pairwise win/loss outcomes across multiple
        models into a single leaderboard ranking?
      options:
        - By averaging response token lengths
        - By fitting Bradley-Terry or Elo rating models over the pairwise match results
        - By sorting models alphabetically by name
        - By taking the maximum latency of each model
      answer: 1
      explanation: >-
        Bradley-Terry and Elo models estimate latent skill scores from pairwise
        win/loss/tie outcomes, allowing transitive ranking even when not every
        pair of models has competed equally often.
scenario:
  prompt: |
    You are evaluating a new concise system prompt (Candidate B) against your
    production prompt (Baseline A) on 200 customer support queries using an LLM
    judge.

    In the first run with A shown first and B shown second, B wins 62% of the
    time. When an engineer reverses the order (B first, A second), A wins 58%
    of the time.

    Why did the results flip, and how do you fix the evaluation pipeline to get
    an honest comparison?
  hints:
    - Look at which slot won in both runs (first vs second).
    - Think about position swapping, tie handling, and checking for verbosity bias.
  answer: |
    - **Diagnosis:** The LLM judge has strong **position bias** (preferring whichever response appears second—or first, depending on the slot—regardless of content). In run 1, slot 2 (B) won 62%; in run 2, slot 2 (A) won 58%.

    **Fixes:**
    1. **Always run both orderings `(A, B)` and `(B, A)`:** Only count a win when the judge picks the same candidate in both positions; treat flipped pairs as **ties** (or route them to human review).
    2. **Randomize presentation order and blind labels:** Use neutral labels like `Response 1` and `Response 2` rather than `Baseline` vs `Candidate`.
    3. **Add an explicit rubric and reasoning step:** Require the judge to cite specific factual accuracy, completeness, and conciseness criteria before declaring a winner to reduce verbosity and position bias.
    4. **Calibrate against human labels:** Measure agreement on a 50-pair human-labeled sample before trusting the win rate to gate a release.
---

## Beginner

**Pairwise comparison** evaluates two model or prompt outputs side by side for the same input and asks a judge (human or LLM) to pick the better response or declare a tie. Instead of asking "Is this summary a 4 out of 5?", you ask "Does Prompt A or Prompt B produce a better summary?"

**Analogy:** Optometrists do not ask you to rate a lens's sharpness on a 1-to-10 scale. They flip between Lens 1 and Lens 2 and ask, "Which is clearer: one or two?" Relative comparisons are far easier and more consistent than absolute scores.

```mermaid
flowchart LR
  Query["Input Query"] --> ModelA["Baseline A"]
  Query --> ModelB["Candidate B"]
  ModelA --> Swap1["Order 1: A then B"]
  ModelB --> Swap1
  ModelA --> Swap2["Order 2: B then A"]
  ModelB --> Swap2
  Swap1 --> Judge["LLM or Human Judge"]
  Swap2 --> Judge
  Judge --> Agree{"Same winner?"}
  Agree -- "Yes" --> Win["Record Win"]
  Agree -- "No" --> Tie["Record Tie"]
```

### When to use pairwise comparison
- **Prompt or model A/B selection:** Deciding whether a new prompt, RAG pipeline, or model upgrade beats the current baseline.
- **Subjective quality dimensions:** Tone, helpfulness, clarity, and summarization quality where absolute scales drift.

### When not to use pairwise comparison
- **Objective pass/fail checks:** Schema validation, exact-match extraction, or unit-tested code should use deterministic assertions or rubrics.
- **Tracking absolute quality over time:** Pairwise win rates only tell you if B beats A, not whether both A and B are failing your quality bar.

## Intermediate

Pairwise evaluation trades **2x judge cost (when position-swapped)** and **lack of an absolute baseline** for **higher inter-judge agreement**. Without position swapping and rubric constraints, LLM judges routinely exhibit systematic biases that invalidate win-rate metrics.

### Trade-offs and failure modes
- **Position bias:** Judges often favor the first or second slot regardless of quality. Running both `(A, B)` and `(B, A)` and demoting disagreements to ties eliminates false wins.
- **Verbosity bias:** Judges tend to reward longer responses even when extra words add fluff or repetition.
- **Self-enhancement bias:** A judge model from one model family may subtly favor outputs generated by the same model family.
- **No absolute floor:** Model B can beat Model A 70% of the time while still hallucinating on 30% of queries. Pairwise checks should complement—not replace—absolute faithfulness and accuracy gates.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Position swapping | `Enabled (2x calls)` | Cancels slot-order bias by requiring consistent wins |
| Tie option | `Allowed` | Prevents forcing arbitrary choices on equivalent outputs |
| Judge temperature | `0.0` | Keeps tie-breaking deterministic |
| Sample size | `100–300` pairs | Provides tight enough confidence intervals for release decisions |

### Common mistakes
- **Skipping the reverse pass to save money:** A single-order pairwise run can easily show a 10–15% phantom win rate purely from position bias.
- **Leaking candidate names in prompts:** Labeling outputs `New Prompt` vs `Old Prompt` biases the judge; always use neutral identifiers.
- **Ignoring ties in reporting:** Reporting `wins / (wins + losses)` while hiding a 60% tie rate exaggerates how much difference the change actually makes.

## Worked Example

Here is a minimal Python helper that runs position-swapped pairwise comparison and computes an unbiased win/loss/tie summary:

```python
from dataclasses import dataclass

@dataclass
class PairwiseResult:
    wins_a: int = 0
    wins_b: int = 0
    ties: int = 0

def judge_pair(query: str, first: str, second: str) -> str:
    """Returns 'FIRST', 'SECOND', or 'TIE' using an LLM judge at temperature=0."""
    # Prompt asks judge to evaluate accuracy, completeness, and conciseness,
    # then output FIRST, SECOND, or TIE.
    ...

def evaluate_pairwise(dataset: list[dict]) -> PairwiseResult:
    summary = PairwiseResult()
    for item in dataset:
        q, a, b = item["query"], item["output_a"], item["output_b"]

        # Pass 1: A is first, B is second
        r1 = judge_pair(q, a, b)
        # Pass 2: B is first, A is second
        r2 = judge_pair(q, b, a)

        if r1 == "FIRST" and r2 == "SECOND":
            summary.wins_a += 1
        elif r1 == "SECOND" and r2 == "FIRST":
            summary.wins_b += 1
        else:
            # Includes explicit TIEs and position-inconsistent flips
            summary.ties += 1

    return summary
```

By requiring `A` to win in **both** slot positions (`FIRST` in Pass 1 and `SECOND` in Pass 2), any position-biased flip automatically becomes a `TIE`, giving you a trustworthy win rate for `B` vs `A`.
