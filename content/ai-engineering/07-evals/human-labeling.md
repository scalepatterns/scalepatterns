---
slug: human-labeling
number: 275
title: Human Labeling
track: ai-evals
summary: >-
  Annotation guidelines, inter-annotator agreement, and sampling for
  ground-truth eval sets.
prerequisites:
  - golden-datasets
  - rubric-scoring
related:
  - judge-calibration
  - error-analysis
  - user-feedback-loops
quiz:
  beginner:
    - question: Why is human labeling still needed even when teams use LLM-as-a-judge?
      options:
        - >-
          Humans provide the ground-truth calibration set to verify that
          automated judges actually agree with domain standards
        - LLM judges cannot read English text
        - Human labeling is always faster and cheaper than running code
        - Automated evals cannot run in Python
      answer: 0
      explanation: >-
        Without human-labeled ground truth, you cannot know whether an LLM judge
        shares your product's quality bar or is systematically biased.
    - question: What does Inter-Annotator Agreement (IAA) measure?
      options:
        - How fast annotators type on a keyboard
        - >-
          How consistently two or more human labelers assign the same score to
          the same examples
        - The number of tokens in a prompt
        - The uptime of the labeling web app
      answer: 1
      explanation: >-
        IAA (such as Cohen's kappa or Krippendorff's alpha) measures whether
        independent raters agree beyond chance, revealing whether your rubric
        and guidelines are clear.
    - question: >-
        What should happen when two human annotators disagree on a calibration
        example?
      options:
        - Delete both labels and ignore the case
        - Always choose the lower score
        - >-
          Adjudicate the disagreement, pick a consensus label, and clarify the
          annotation guideline
        - Double the temperature of the production model
      answer: 2
      explanation: >-
        Disagreements are goldmines: adjudicating them exposes edge cases in
        your rubric so you can refine the guidelines for both humans and LLM
        judges.
  intermediate:
    - question: >-
        Why is Cohen's kappa preferred over raw percentage agreement when
        measuring annotator consistency on imbalanced binary labels (e.g., 90%
        PASS, 10% FAIL)?
      options:
        - Cohen's kappa automatically fixes bad prompts
        - Cohen's kappa ignores all disagreements
        - Percentage agreement only works for 5-star ratings
        - >-
          Raw percentage agreement can look high (e.g., 82%) purely by chance
          when one class dominates, whereas kappa adjusts for chance agreement
      answer: 3
      explanation: >-
        If 90% of items are PASS, two raters guessing PASS randomly will agree
        81% of the time on PASS alone. Cohen's kappa subtracts expected chance
        agreement so you see true alignment.
    - question: >-
        Which sampling strategy is best when building a human-labeled eval set
        from 100,000 production traces?
      options:
        - >-
          Combine uniform random sampling (for unbiased baseline metrics) with
          stratified/uncertainty sampling (to cover rare failure modes)
        - Label only the first 50 Monday morning requests
        - Label only requests shorter than 10 characters
        - Let the production LLM label its own outputs and skip humans
      answer: 0
      explanation: >-
        Random sampling preserves real traffic proportions, while stratified
        sampling (by intent, user tier, or low-confidence/negative feedback)
        ensures rare edge cases are represented.
    - question: >-
        If two domain experts achieve only kappa = 0.35 on a labeling batch,
        what should you do before scaling up labeling to 1,000 items?
      options:
        - Hire 10 more labelers immediately
        - >-
          Pause labeling, inspect disagreements, tighten rubric
          definitions/anchors, and re-run a small pilot
        - Switch from binary labels to a 1-to-100 scale
        - Train an LLM judge on the noisy labels anyway
      answer: 1
      explanation: >-
        Low human agreement means the task or rubric is ambiguous. Scaling up
        labeling on unclear guidelines just produces expensive, noisy data.
scenario:
  prompt: |
    Your team hired three contractors to label 500 RAG responses as `PASS` or
    `FAIL` for helpfulness and accuracy. After the first 100 overlapping items,
    raw agreement is 72%, but 85% of items are `PASS`, giving Cohen's kappa
    = 0.24.

    Contractors say edge cases like "partial answers" and "polite refusals when
    docs are missing" are unclear.

    How do you fix the labeling process before labeling the remaining 400
    items?
  hints:
    - Address rubric ambiguity and split conflated dimensions before resuming.
    - Use adjudication and a small pilot batch to verify kappa >= 0.70.
  answer: >
    1. **Pause bulk labeling immediately:** Do not pay to label 400 more items
    on a `kappa = 0.24` rubric.

    2. **Split conflated labels and define edge cases:** Separate
    `factual_accuracy` from `helpfulness/completeness`, and write explicit rules
    + anchor examples for "partial answers" and "valid abstentions when docs are
    missing."

    3. **Adjudicate disagreements together:** Review 15–20 disagreed items with
    the contractors to align mental models and update the annotation guide.

    4. **Run a 50-item pilot:** Have all raters independently label 50 new items
    and require `Cohen's kappa >= 0.70` before unlocking the remaining batch.
---

## Beginner

**Human labeling** is the structured process of having people (engineers, domain experts, or trained annotators) review model inputs and outputs against written guidelines to create trusted ground-truth datasets and calibrate automated judges.

**Analogy:** Before a factory trusts an automated optical scanner to inspect circuit boards, experienced engineers manually inspect a sample batch and agree on what counts as a defect. If the engineers themselves disagree on what a defect looks like, the scanner will never be reliable.

```mermaid
flowchart TD
  Sample["Sample Production Traces"] --> Guide["Write Annotation Guide + Anchors"]
  Guide --> Pilot["Dual-Label Pilot Batch (30-50 items)"]
  Pilot --> IAA{"Kappa >= 0.70?"}
  IAA -- "No" --> Adjudicate["Adjudicate & Refine Guide"]
  Adjudicate --> Pilot
  IAA -- "Yes" --> Scale["Label Golden / Calibration Set"]
```

### When to invest in human labeling
- **Calibrating LLM judges:** You need a human-verified benchmark (often 100–300 items) to measure judge accuracy.
- **High-stakes or nuanced domains:** Legal, medical, financial, or brand-voice tasks where subtle errors require domain expertise.

### When to minimize human labeling
- **Objective, code-checkable outputs:** Valid JSON, regex matches, or deterministic unit tests do not need human annotators.

## Intermediate

Human labeling trades **time and domain-expert cost** for **ground-truth validity**. The biggest trap is treating human labels as automatically accurate without measuring **Inter-Annotator Agreement (IAA)** and auditing edge cases.

### Trade-offs and failure modes
- **Raw agreement vs. chance-corrected agreement:** On imbalanced datasets (e.g., 90% good responses), raw percent agreement looks deceptively high. **Cohen's kappa** (2 raters) or **Krippendorff's alpha** (multiple raters, ordinal scales) corrects for agreement by chance.
- **Annotation drift:** Over multi-week projects, labelers subtly shift how strictly they interpret rules unless anchored by periodic gold-standard ("honeypot") check items.
- **Biased sampling:** Labeling only thumbs-down logs or only easy queries skews your dataset; mix **random sampling** (true traffic distribution) with **stratified sampling** (rare intents, errors, long turns).
- **Guideline bloat:** A 20-page manual overwhelms annotators. Concise binary checklists with 2–3 concrete examples per rule outperform long prose.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Overlap rate | `15%–25%` (or `100%` on pilot) | Continuously monitors inter-annotator agreement |
| Target Cohen's kappa | `>= 0.70` (substantial) | Confirms rubric clarity before scaling |
| Pilot batch size | `30–50` items | Surfaces ambiguities cheaply before full labeling |
| Calibration set size | `100–300` items | Enough statistical power to validate LLM judges |

### Common mistakes
- **Skipping dual-annotation:** Having one person label everything hides ambiguity and bakes one person's blind spots into the golden set.
- **Forgetting to blind model/prompt source:** Showing annotators which prompt produced which output introduces confirmation bias.
- **Ignoring disagreement logs:** Every disagreement is a prompt to improve your rubric or product spec.

## Worked Example

Here is a compact Python snippet computing **Cohen's kappa** between two human annotators on a 20-item binary pilot batch:

```python
def cohens_kappa(labels_a: list[int], labels_b: list[int]) -> float:
    assert len(labels_a) == len(labels_b) and len(labels_a) > 0
    n = len(labels_a)

    # Observed agreement
    p_o = sum(a == b for a, b in zip(labels_a, labels_b)) / n

    # Marginal probabilities for class 1 and class 0
    p_a1 = sum(labels_a) / n
    p_b1 = sum(labels_b) / n
    p_e = (p_a1 * p_b1) + ((1 - p_a1) * (1 - p_b1))

    if p_e == 1.0:
        return 1.0
    return round((p_o - p_e) / (1.0 - p_e), 3)

# Example pilot: 10 items
rater_1 = [1, 1, 0, 1, 1, 0, 1, 1, 0, 1]
rater_2 = [1, 1, 0, 1, 0, 0, 1, 1, 0, 1]
print("Kappa:", cohens_kappa(rater_1, rater_2))  # Output: 0.783
```

A kappa of `0.783` indicates substantial agreement, meaning the rubric is clear enough to proceed to full labeling and LLM-judge calibration.
