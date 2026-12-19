---
slug: case-coinbase-fraud-agent-evals
number: 410
title: "Coinbase: Fraud Agent Evals & Regressions"
track: "ai-production-case-studies"
summary: >-
  Why upgrading to newer frontier models silently degraded fraud recall, and
  how domain evals plus post-training protect high-stakes agents.
prerequisites:
  - golden-datasets
  - regression-evals-in-ci
  - model-drift
related:
  - eval-gates-in-ci
  - prompt-drift-checks
  - case-netflix-llm-as-a-judge
quiz:
  beginner:
    - question: >-
        Why can upgrading to a newer, higher-ranked general frontier model
        actually make a domain agent perform WORSE?
      options:
        - >-
          Changes in safety refusals, instruction following, or reasoning style
          can alter decision boundaries on subtle domain cases
        - Newer models cannot output JSON
        - Newer models delete golden datasets
        - API keys stop authenticating on newer snapshots
      answer: 0
      explanation: >-
        General benchmark improvements do not guarantee preserved recall/precision
        on specialized fraud, compliance, or risk policies.
    - question: >-
        What is the role of a domain-specific golden evaluation set before
        switching model snapshots?
      options:
        - To make deployments take 3 weeks manually
        - >-
          To catch silent recall or false-positive regressions on real historical
          cases before a single live request shifts
        - To replace fraud analysts permanently
        - To disable canary rollouts
      answer: 1
      explanation: >-
        Measuring every candidate model against real labeled fraud/benign cases
        turns upgrades from faith into evidence.
    - question: >-
        In fraud detection, why is aggregate accuracy (e.g., 99% overall)
        dangerously misleading?
      options:
        - Accuracy cannot be computed in Python
        - Fraudsters only attack on weekends
        - >-
          Fraud is heavily class-imbalanced; predicting 'benign' for everything
          scores high accuracy while catching zero fraud
        - LLMs ignore system prompts on benign users
      answer: 2
      explanation: >-
          Precision-recall curves, false-negative cost, and sliced fraud-type
          recall matter far more than raw accuracy.
  intermediate:
    - question: >-
        When prompt tuning alone fails to recover fraud recall on a newer
        model, what technique aligns the agent directly to domain decision
        boundaries?
      options:
        - >-
          Task-specific post-training (SFT / preference optimization / RL) on
          curated fraud trajectories and adjudicated outcomes
        - Increasing temperature to 1.5
        - Removing tool-calling schemas
        - Switching from HTTPS to HTTP
      answer: 0
      explanation: >-
        Post-training on labeled domain investigations teaches calibrated
        skepticism and tool-use habits that generic prompts struggle to maintain.
    - question: >-
        Why should production model upgrades also evaluate full agent
        trajectories—not just final binary approve/block labels?
      options:
        - Trajectory evals cost zero tokens
        - Final labels cannot be stored in JSON
        - Tool calls never affect fraud decisions
        - >-
          A newer model may stop calling a critical verification tool or
          misinterpret tool errors, passing easy cases by luck while failing
          adversarial ones
      answer: 3
      explanation: >-
        Verifying which evidence tools the agent inspected ensures decisions rest
        on sound investigation steps rather than surface heuristics.
    - question: >-
        What is the key engineering trade-off of building custom post-trained
        fraud models instead of riding the latest off-the-shelf frontier API?
      options:
        - Total loss of auditability
        - Inability to run shadow tests
        - >-
          Ongoing dataset labeling, post-training pipelines, and eval governance
          versus predictable high recall and immunity to sudden upstream
          behavior shifts
        - Guaranteed 100% zero false positives
      answer: 2
      explanation: >-
        Owning evals and post-training requires real MLOps investment, which pays
        off when a single percentage point of missed fraud costs millions.
scenario:
  prompt: >
    Your trust-and-safety agent flags suspicious account takeovers. A newer
    frontier model just launched with higher public coding and reasoning
    benchmarks, so a developer swapped the model ID in config. Two days later,
    chargebacks spike because the new model became overly forgiving on social
    engineering patterns.


    Design the eval gate and model-upgrade pipeline to prevent silent
    regressions on future upgrades.
  hints:
    - >-
      Measure class-imbalanced metrics (fraud recall at fixed false-positive
      rate, sliced by attack vector) plus tool-call trajectory checks.
    - >-
      Use shadow traffic + automated CI regression gates before live cutover,
      and keep post-training/prompt calibration per model family.
  answer: >
    1. **Pin snapshots & block un-evaled swaps:** Pin exact dated model
    IDs/weights in config and enforce a CI eval gate (`eval-gates-in-ci`) that
    runs every candidate model against a stratified historical dataset (takeover,
    sim-swap, benign edge cases).

    2. **Decision + trajectory metrics:** Gate promotion on `fraud_recall` at
    fixed `false_positive_rate <= budget`, plus tool-inspection coverage
    (ensuring required risk-signal tools were actually queried).

    3. **Post-training & shadow rollout:** If prompt calibration underperforms,
    post-train on adjudicated fraud cases, then run 100% shadow mode comparing
    live verdicts against the incumbent before canarying traffic.
tradeoff:
  constraint: >-
    Newer frontier model releases frequently shift refusal, calibration, and
    reasoning boundaries, silently degrading specialized high-stakes agents like
    fraud detection.
  decision: >-
    Pin exact model snapshots, gate every upgrade on domain-specific recall/FPR
    and trajectory evals, and post-train models on curated fraud data when
    general models regress.
  tradeoffAccepted: >-
    Slower model adoption velocity, investment in labeled fraud datasets and
    post-training pipelines, and maintaining per-model prompt/weight artifacts.
  flipCondition: >-
    For low-stakes creative or general summarization tasks without asymmetric
    financial downside, light smoke evals on latest frontier aliases suffice.
---

## Beginner

In software engineering, upgrading a library minor version rarely breaks business logic. In AI engineering, **upgrading to a "better" model can silently make your agent worse**. Coinbase's fraud agent story is a wake-up call: newer frontier models scored higher on general leaderboards yet caught *less* fraud in their specialized domain.

**Analogy:** Hiring a champion Formula 1 driver does not guarantee they will automatically drive an armored bank truck better than a veteran armored-truck specialist trained on your exact security routes.

```mermaid
flowchart LR
  Candidate["New Model Snapshot"] --> Offline["Domain Golden Eval (Recall @ Fixed FPR + Trajectory)"]
  Offline -- "Regressed" --> Reject["Block Upgrade / Post-Train on Domain Cases"]
  Offline -- "Passes Gate" --> Shadow["Live Shadow Mode (Compare vs Incumbent)"]
  Shadow -- "Verified" --> Canary["Gradual Canary Cutover"]
```

### Three lessons from Coinbase's fraud agent
1. **Public benchmarks lie about your domain:** General reasoning scores do not measure fraud recall, risk calibration, or refusal edge cases.
2. **Never auto-upgrade model aliases:** Pin exact model snapshots so upstream changes never shift production behavior unannounced.
3. **Post-training beats prompt begging:** When a general model refuses to calibrate properly, post-training on adjudicated domain cases restores sharp decision boundaries.

## Intermediate

### Why fraud/risk models regress across "upgrades"

| Shift in Newer Model | Effect on Fraud Agent | Detection Signal |
| :--- | :--- | :--- |
| **Over-helpfulness / sycophancy** | Accepts plausible user excuses during social-engineering checks | Drop in recall on adversarial takeover slice |
| **Over-cautious safety refusals** | Refuses to analyze suspicious scam transcripts or PII-like patterns | Spike in refusal/fallback rate |
| **Shorter tool chains** | Skips secondary verification lookups to answer faster | Trajectory eval shows missing required tool calls |
| **Calibration shift** | Confidence scores skew higher or lower at the same threshold | Precision/FPR drifts at fixed cutoff |

### Building an upgrade gate that catches regressions
Measure **recall at fixed false-positive budget** across distinct attack vectors (account takeover, authorized push payment scams, benign edge cases)—never a single blended accuracy number—and pair final verdicts with trajectory assertions checking which risk tools were consulted.

### Post-training and production rollback discipline
- **Shadow scoring before live cutover:** Run candidate models in asynchronous shadow mode on live fraud queues for 24–72 hours to measure real score drift, tool latency, and human-escalation rates before shifting live traffic.
- **Keep prompt/model bundles versioned together:** A prompt tuned for Model A often misfires on Model B; version system prompts, threshold cutoffs, and pinned model IDs as one immutable release artifact so rollbacks revert the entire policy atomically.
- **Avoid data leakage into post-training:** Split fraud cases chronologically (train on older quarters, evaluate on recent unseen attack campaigns) so temporal label leakage doesn't inflate offline recall.

## Worked Example

An illustrative CI promotion gate comparing a candidate fraud model against the pinned production baseline at a fixed false-positive cap:

```ts
interface EvalMetrics {
  modelId: string;
  fraudRecall: number;      // TP / (TP + FN)
  falsePositiveRate: number; // FP / (FP + TN)
  requiredToolCoverage: number; // fraction of cases where risk-tool X was called
}

function canPromoteModel(
  baseline: EvalMetrics,
  candidate: EvalMetrics,
  maxFpr: number
): { promote: boolean; reason: string } {
  if (candidate.falsePositiveRate > maxFpr) {
    return { promote: false, reason: `FPR ${candidate.falsePositiveRate} exceeds cap ${maxFpr}` };
  }
  if (candidate.fraudRecall < baseline.fraudRecall) {
    return {
      promote: false,
      reason: `Fraud recall regressed (${candidate.fraudRecall} < ${baseline.fraudRecall})`,
    };
  }
  if (candidate.requiredToolCoverage < 0.98) {
    return { promote: false, reason: "Agent skipped mandatory risk verification tools" };
  }
  return { promote: true, reason: "Candidate passed recall, FPR, and trajectory gates" };
}

console.log(
  canPromoteModel(
    { modelId: "prod-v1", fraudRecall: 0.91, falsePositiveRate: 0.018, requiredToolCoverage: 0.99 },
    { modelId: "frontier-new", fraudRecall: 0.84, falsePositiveRate: 0.015, requiredToolCoverage: 0.99 },
    0.02
  )
);
```
