---
slug: case-openai-performance-factory
number: 408
title: "OpenAI: Performance Factory & Adversarial Verification"
track: "ai-production-case-studies"
summary: >-
  Automating production slowdown triage with an investigation agent paired
  against a skeptical falsification agent that tries to disprove root causes.
prerequisites:
  - reflection
  - research-writer-split
  - trajectory-evals
related:
  - harness-engineering
  - tool-call-accuracy
  - case-netflix-llm-as-a-judge
quiz:
  beginner:
    - question: >-
        Why does pairing an investigation agent with a second adversarial
        verification agent catch bugs that self-reflection misses?
      options:
        - >-
          A single agent tends to suffer confirmation bias toward its own first
          hypothesis, whereas a dedicated skeptic explicitly hunts for
          contradicting evidence
        - Two agents automatically run in half the time
        - Verifier agents do not use prompts
        - Adversarial agents rewrite production databases automatically
      answer: 0
      explanation: >-
        Separating hypothesis generation from falsification forces concrete
        counter-evidence checks before engineers act on a diagnosis.
    - question: >-
        What type of evidence must an automated performance-debugging agent
        anchor its conclusions to?
      options:
        - Plausible guesses from pretraining memory
        - >-
          Observed traces, profiles, logs, and reproducible benchmark deltas
          from real telemetry tools
        - Random GitHub issue titles
        - User surveys only
      answer: 1
      explanation: >-
        Grounding diagnoses in real profiler and trace evidence prevents
        confident storytelling about bottlenecks that do not exist.
    - question: >-
        What is the main risk of running an unverified AI performance debugger
        in production incidents?
      options:
        - It formats Markdown tables too neatly
        - It reduces CPU usage to zero
        - >-
          Engineers waste critical outage minutes chasing a plausible-sounding
          hallucinated root cause
        - It compresses logs too tightly
      answer: 2
      explanation: >-
        During live slowdowns, a confident wrong diagnosis is worse than no
        diagnosis because it misdirects mitigation effort.
  intermediate:
    - question: >-
        How does OpenAI's adversarial verification pattern differ from simply
        asking the same model 'Are you sure?' in the next message?
      options:
        - >-
          The skeptic runs in a clean context with an explicit falsification
          objective and tool access to inspect raw traces/metrics independently
        - It uses a larger font size
        - It disables temperature=0
        - It skips reading trace data
      answer: 0
      explanation: >-
        Independent verification in a fresh context avoids anchoring on the
        investigator's persuasive reasoning chain.
    - question: >-
        What is the primary operational cost/latency trade-off of dual-agent
        investigator + falsifier pipelines?
      options:
        - Zero extra token usage
        - Inability to read JSON traces
        - Permanent cache invalidation
        - >-
          Higher token spend and latency per triage run, plus possible
          deadlocks if strict round caps and evidence rules aren't enforced
      answer: 3
      explanation: >-
        Adversarial verification pays roughly 2x+ compute per triage, making it
        ideal for high-value async debugging rather than real-time chat.
    - question: >-
        When the verifier disproves the investigator's hypothesis, what makes
        the loop converge productively?
      options:
        - Letting them argue for 100 turns
        - Deleting the trace data and starting over blindly
        - >-
          Requiring structured counter-evidence citations, bounded retry rounds,
          and escalating unresolved ambiguity with both hypotheses to a human
        - Picking whichever agent wrote more words
      answer: 2
      explanation: >-
        Bounding verification rounds and surfacing concrete conflicting metrics
        turns disagreement into high-signal triage for engineers.
scenario:
  prompt: >
    Your team built an AI agent to diagnose p99 latency spikes in your
    inference cluster. Initially it helped, but twice last week it blamed
    healthy Redis nodes based on an old correlation and misled on-call
    engineers for 25 minutes.


    Add an adversarial verification stage modeled on OpenAI's Performance
    Factory pattern so ungrounded hypotheses are blocked before reaching on-call.
  hints:
    - >-
      Give a separate skeptic agent direct read-only trace/metric tools and a
      falsification rubric.
    - >-
      Require every root-cause claim to link to concrete span IDs, timestamps,
      and before/after deltas.
  answer: >
    1. **Structured Hypothesis Output:** Force the investigator agent to emit a
    schema containing `claim`, `supportingMetricSnapshots`, `spanIds`, and
    `alternativeHypothesesRejected`.

    2. **Clean-Context Falsifier:** Spawn a second verifier agent with read-only
    access to the same trace/metric tools whose sole prompt is to disprove the
    claim (check timestamps, compare unaffected hosts, verify whether Redis p99
    actually rose).

    3. **Confidence Gate:** Only surface a primary root cause to on-call if the
    falsifier fails to refute it within `maxRounds = 2`; otherwise present
    "Unconfirmed / Competing Hypotheses" with raw trace links.
tradeoff:
  constraint: >-
    Single debugging agents suffer confirmation bias and fabricate plausible
    explanations for complex production slowdowns, wasting critical incident
    time.
  decision: >-
    Pair an investigator agent with an independent adversarial verifier agent
    tasked specifically with disproving the proposed root cause against live
    telemetry.
  tradeoffAccepted: >-
    Roughly 2x+ token cost and longer triage duration, plus the need for strict
    round caps so two agents don't debate inconclusively.
  flipCondition: >-
    For deterministic threshold alerts or sub-second user-facing paths, direct
    rule-based runbooks and trace queries beat multi-agent debate.
---

## Beginner

When an LLM debugs a complex slowdown, its biggest flaw is **confirmation bias**: once it guesses "maybe it's garbage collection," it cherry-picks any supporting clue and writes a persuasive report. OpenAI's **Performance Factory** insight fixes this with **adversarial verification**: one agent investigates, and a second agent's entire job is to prove the first one wrong.

**Analogy:** A scientist proposes a theory, and an independent peer reviewer tries to break every assumption using the raw lab measurements before anything gets published.

```mermaid
flowchart LR
  Alert["Slowdown Signal"] --> Inv["Investigator Agent (Proposes Root Cause + Evidence)"]
  Inv --> Skeptic["Adversarial Verifier (Fresh Context + Telemetry Tools)"]
  Skeptic -- "Refuted (Counter-Evidence)" --> Inv
  Skeptic -- "Survived Falsification" --> Report["Verified Triage Report"]
```

### Why adversarial verification works
1. **Breaks confirmation bias:** A fresh context does not fall in love with the investigator's first story.
2. **Evidence-first output:** Claims without matching timestamps, span deltas, or profiler samples get rejected immediately.
3. **Safer human handoff:** On-call engineers receive verified findings—or explicitly flagged uncertainty—instead of confident hallucinations.

## Intermediate

### Single-Agent Reflection vs. Adversarial Verification

| Property | Same-Context Self-Reflection | Independent Adversarial Verifier |
| :--- | :--- | :--- |
| **Context independence** | Shares full prior reasoning chain (anchoring bias) | Fresh context seeing only claim + raw tools |
| **Objective** | "Improve or confirm your answer" | "Find counter-evidence proving this hypothesis false" |
| **Cost & latency** | Moderate | Higher (2×+ agent turns) |
| **Best use case** | Writing/style polish | High-stakes root-cause analysis, security/code audits |

### Designing falsification checks that hold
Give the verifier concrete disproof checklists:
- **Temporal alignment:** Did the suspected resource spike *before* or *after* the customer latency degradation started?
- **Blast-radius match:** Did healthy regions show the exact same metric pattern without slowing down?
- **Magnitude check:** Does a 2 ms increase in sub-span X mathematically explain a 400 ms end-to-end regression?

### Production boundaries for automated debugging agents
- **Strictly read-only tools:** Never grant triage agents write/restart/rollback permissions directly in production without human approval; an investigator + verifier pair produces high-confidence evidence for on-call rather than executing risky auto-remediations blindly.
- **Bound token & tool fan-out:** Cap total trace-lookup queries and debate rounds (`maxRounds <= 2`) so an inconclusive investigation escalates cleanly to a human with competing hypotheses instead of burning minutes and budget.

## Worked Example

An illustrative falsification gate validating that an investigator's root-cause claim passes temporal, magnitude, and counter-evidence checks before alerting on-call:

```ts
interface RootCauseClaim {
  hypothesis: string;
  suspectedSpanIncreaseMs: number;
  endToEndRegressionMs: number;
  anomalyStartedBeforeOutage: boolean;
  refutedByControlGroup: boolean;
}

function evaluateFalsification(claim: RootCauseClaim): {
  status: "verified" | "rejected";
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!claim.anomalyStartedBeforeOutage) {
    reasons.push("Temporal mismatch: suspected anomaly began after user regression.");
  }
  if (claim.suspectedSpanIncreaseMs < claim.endToEndRegressionMs * 0.3) {
    reasons.push("Magnitude gap: span delta explains < 30% of observed end-to-end slowdown.");
  }
  if (claim.refutedByControlGroup) {
    reasons.push("Control check failed: unaffected pods show the same behavior.");
  }
  return { status: reasons.length === 0 ? "verified" : "rejected", reasons };
}

console.log(
  evaluateFalsification({
    hypothesis: "Redis GET slowdown caused 450ms API regression",
    suspectedSpanIncreaseMs: 12,
    endToEndRegressionMs: 450,
    anomalyStartedBeforeOutage: true,
    refutedByControlGroup: true,
  })
);
```
