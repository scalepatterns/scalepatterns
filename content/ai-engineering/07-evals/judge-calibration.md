---
slug: judge-calibration
number: 267
title: Judge Calibration
track: ai-evals
summary: >-
  Measuring LLM judge agreement against human labels (Cohen's kappa / Spearman)
  and fixing bias.
prerequisites:
  - llm-as-a-judge
related:
  - human-labeling
  - rubric-scoring
  - error-analysis
  - regression-evals-in-ci
quiz:
  beginner:
    - question: Why must an LLM-as-a-judge be calibrated against human labels?
      options:
        - >-
          To verify that the judge's scores actually agree with human domain
          experts rather than reflecting model biases or vague rubrics
        - Because LLM judges cannot output JSON without calibration
        - To reduce GPU memory usage during training
        - Because providers require Cohen's kappa to issue API keys
      answer: 0
      explanation: >-
        An uncalibrated judge can be consistently wrong (e.g., rewarding verbose
        fluff or missing domain nuances). Calibration measures real alignment
        with human judgment.
    - question: >-
        Why is raw percent agreement often misleading when evaluating a binary
        LLM judge on an imbalanced dataset (e.g., 95% Pass, 5% Fail)?
      options:
        - Percent agreement cannot be computed on binary labels
        - >-
          A broken judge that blindly outputs "Pass" on every item achieves 95%
          raw agreement while catching 0% of actual failures
        - Percent agreement is always negative on imbalanced data
        - Raw agreement ignores all Pass cases
      answer: 1
      explanation: >-
        When one class dominates, high raw agreement can happen purely by
        chance. Chance-corrected metrics like Cohen's kappa expose a judge that
        fails to detect the minority class.
    - question: >-
        Which statistic is commonly used to measure agreement between a judge
        and a human on *ordinal* scores (such as a 1–5 rubric)?
      options:
        - Cosine similarity of model weights
        - HTTP status code distribution
        - Spearman rank correlation (or weighted kappa)
        - DNS TTL variance
      answer: 2
      explanation: >-
        Spearman's rank correlation (rho) measures how well the judge's 1–5
        rankings preserve the relative ordering of human 1–5 scores, while
        quadratic weighted kappa accounts for distance on ordinal scales.
  intermediate:
    - question: 'What does Cohen''s kappa (κ) measure, and how is it interpreted?'
      options:
        - Percentage of API requests returning HTTP 200
        - Average token latency in milliseconds
        - The ratio of input tokens to output tokens
        - >-
          Inter-rater agreement beyond chance on categorical labels, ranging
          from <= 0 (no better than chance) up to 1.0 (perfect agreement)
      answer: 3
      explanation: >-
        Cohen's kappa adjusts observed agreement p_o for expected chance
        agreement p_e via κ = (p_o - p_e) / (1 - p_e). Values above
        0.6–0.8+ indicate substantial to strong alignment depending on task
        ambiguity.
    - question: >-
        During calibration, you discover your binary judge has high precision
        (95%) but low recall (45%) on catching hallucinations. What does this
        mean?
      options:
        - >-
          When the judge flags a hallucination, it is almost always right, but
          it misses more than half of the real hallucinations humans caught
        - The judge flags every single response as a hallucination
        - The judge has 95% raw accuracy on balanced data
        - The judge is running at temperature 2.0
      answer: 0
      explanation: >-
        Low recall means many false negatives (the judge is too lenient).
        Inspecting those missed cases reveals which rubric rules or few-shot
        examples need tightening.
    - question: >-
        What should you check *before* blaming an LLM judge for low Cohen's
        kappa against human labels?
      options:
        - Whether the dataset is stored in YAML instead of JSON
        - >-
          Inter-annotator agreement (human-vs-human kappa): if two humans only
          agree at kappa = 0.35, the rubric itself is ambiguous
        - Whether the CI runner uses Ubuntu or macOS
        - Whether the model supports streaming SSE
      answer: 1
      explanation: >-
        An LLM judge cannot exceed the clarity of the rubric. If human experts
        disagree with each other, you must clarify the rubric definitions and
        edge-case examples first.
scenario:
  prompt: >
    Your team deployed a binary LLM judge (`PASS` / `FAIL`) for a
    customer-refund assistant. On a 100-item human-labeled validation set (88
    `PASS`, 12 `FAIL`), the judge achieves 87% raw agreement, so your PM thinks
    it is ready for CI gating.


    However, inspecting the confusion matrix shows the judge predicted `PASS` on
    97 items and `FAIL` on only 3 items (catching only 1 of the 12 true
    failures).


    Compute/interpret why 87% raw agreement is misleading here, and outline the
    exact calibration workflow to fix the judge.
  hints:
    - >-
      Look at class imbalance, Cohen's kappa (chance-corrected agreement), and
      precision/recall on the minority `FAIL` class.
    - >-
      Check human-vs-human agreement, add boundary few-shot examples from the
      missed failures, and re-measure kappa on a held-out calibration split.
  answer: >
    - **Why 87% raw agreement is a trap:** With an 88/12 class split, a useless
    judge that always says `PASS` gets 88% raw agreement. Here, observed
    agreement $p_o = 0.87$, while chance agreement $p_e = (0.88 \times 0.97) +
    (0.12 \times 0.03) = 0.8572$, giving **Cohen's kappa $\kappa = (0.87 -
    0.8572) / (1 - 0.8572) \approx 0.09$**—barely better than random guessing,
    with only 1/12 (8.3%) recall on failures.


    **Calibration workflow**

    1. **Verify human-vs-human baseline:** Have 2 domain experts double-label a
    subset; if their $\kappa < 0.7$, tighten the rubric definitions until humans
    agree.

    2. **Inspect false negatives (the 11 missed `FAIL` cases):** Identify why
    the judge was too lenient (e.g., vague wording around partial refunds) and
    rewrite the rubric with explicit fail conditions.

    3. **Add balanced few-shot boundary examples:** Include 2–4 borderline
    `PASS` and `FAIL` examples in the judge prompt (on a dev calibration split,
    keeping a separate held-out test split).

    4. **Gate on $\kappa$ and minority-class recall/precision:** Re-evaluate on
    the held-out calibration set and only promote the judge to CI once Cohen's
    kappa (e.g., $\ge 0.70$) and failure recall meet target thresholds.
---

## Beginner

**Judge calibration** is the process of measuring how closely an automated LLM-as-a-judge agrees with human experts—using statistical metrics like **Cohen's kappa** or **Spearman correlation**—and iteratively refining the rubric until the judge is trustworthy.

**Analogy:** Before relying on a new kitchen scale for recipes, you place known 100g and 500g calibration weights on it and adjust the dial until it reads accurately. Using an uncalibrated LLM judge is like baking with an untested scale.

```mermaid
flowchart TD
  Sample["50-150 Representative Examples"] --> Human["Human Expert Labels (Check Human-Human Kappa)"]
  Sample --> Judge["LLM Judge Predictions"]
  Human --> Compare["Compute Kappa / Spearman + Confusion Matrix"]
  Judge --> Compare
  Compare -- "Low Agreement" --> Refine["Tighten Rubric + Add Borderline Few-Shot Examples"]
  Refine --> Judge
  Compare -- "Target Met" --> Deploy["Promote Judge to CI / Monitoring"]
```

### When to calibrate a judge
- **Before enabling a CI merge gate:** Never block engineering PRs on a judge whose agreement with humans is unknown.
- **After changing the judge model or rubric:** Even upgrading to a newer model snapshot can shift how strictly or leniently a judge scores.

### When calibration reveals a rubric problem
- **Humans disagree with each other:** If two domain experts cannot agree on whether an answer passes, no LLM judge can fix it—clarify the policy and rubric first.

## Intermediate

Calibrating an evaluator requires choosing the **right agreement statistic** for your scale and guarding against **class-imbalance illusions**.

### Trade-offs and failure modes
- **Raw accuracy vs. Cohen's kappa ($\kappa$):** On imbalanced datasets (e.g., 90% Pass, 10% Fail), raw percent agreement rewards a rubber-stamp judge that almost always predicts Pass. **Cohen's kappa** adjusts for chance agreement: $\kappa = \frac{p_o - p_e}{1 - p_e}$, exposing judges that fail on the minority `FAIL` class.
- **Ordinal scales and Spearman's $\rho$:** For 1–5 rubrics, binary exact match is too harsh (treating a 4 vs. 5 miss the same as 1 vs. 5). **Spearman rank correlation ($\rho$)** measures monotonic ordering agreement, while **quadratic weighted kappa** penalizes larger score gaps more heavily.
- **Overfitting the judge to the calibration set:** Tweaking a judge prompt repeatedly on 50 examples can overfit to those 50 examples. Keep a **calibration-dev split** for prompt tuning and a **calibration-test split** for final sign-off.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Calibration sample size | `50–150` items (stratified) | Ensures enough `FAIL` cases to measure recall accurately |
| Target Cohen's $\kappa$ | `>= 0.70–0.80` (binary) | Confirms substantial chance-corrected alignment |
| Target Spearman $\rho$ | `>= 0.75–0.85` (1–5 scale) | Confirms strong rank-order alignment with humans |
| Borderline few-shot count | `2–6` examples | Anchors tricky edge cases without bloating judge tokens |

### Common mistakes
- **Evaluating only on random traffic when failures are rare:** Oversample suspected failures so your calibration set has enough positive and negative cases (e.g., 40–50% failures).
- **Skipping human-vs-human agreement:** Measuring judge-vs-human $\kappa$ against noisy, inconsistent single-annotator labels sets an artificial ceiling.
