---
slug: opik
number: 265
title: Opik
track: ai-evals
summary: >-
  Open-source evaluation and tracing platform for debugging LLM and agent
  workflows.
prerequisites:
  - distributed-tracing
related:
  - langfuse
  - opentelemetry-for-llms
  - llm-as-a-judge
  - trajectory-evals
quiz:
  beginner:
    - question: What is Opik primarily built for?
      options:
        - >-
          Open-source tracing, dataset management, and automated evaluation of
          LLM and agent workflows
        - Managing Kubernetes ingress controllers
        - Training transformer models from scratch on multi-node TPUs
        - Compressing PNG and JPEG assets
      answer: 0
      explanation: >-
        Opik (by Comet) is an open-source LLM evaluation and observability
        platform designed for tracing nested calls, running built-in/custom eval
        metrics, and comparing experiments over datasets.
    - question: >-
        In Opik, how do you typically instrument a Python function to capture
        nested spans automatically?
      options:
        - Editing the Linux kernel scheduler
        - Using the `@opik.track` decorator on functions in the pipeline
        - Renaming files to `.opik`
        - Disabling async/await in Python
      answer: 1
      explanation: >-
        The `@opik.track` decorator automatically captures function inputs,
        outputs, execution time, and parent-child span relationships across
        retrieval, tool, and LLM steps.
    - question: What is an Experiment in Opik?
      options:
        - A random production outage
        - A SQL schema migration
        - >-
          An evaluation run executing a target task over a Dataset with one or
          more scoring metrics so variants can be compared side-by-side
        - A Redis cache eviction policy
      answer: 2
      explanation: >-
        Opik Experiments pair a Dataset with a task function and scoring metrics
        (like hallucination, moderation, or custom checks) to compare prompt or
        model variants systematically.
  intermediate:
    - question: >-
        Why is side-by-side experiment comparison on a fixed dataset useful when
        iterating on an agent?
      options:
        - It forces every LLM call to return identical outputs
        - It automatically deploys containers to AWS ECS
        - It eliminates the need for API keys
        - >-
          It lets you inspect exact per-item diffs (which cases flipped from
          pass to fail) alongside aggregate metric shifts
      answer: 3
      explanation: >-
        Aggregate scores can stay flat at 80% while 10 items pass and 10
        different items regress. Item-level experiment diffs expose those silent
        trade-offs immediately.
    - question: >-
        How should Opik evaluation metrics be chosen for an agentic RAG
        workflow?
      options:
        - >-
          Combine deterministic code metrics (e.g., Equals, IsJson, tool match)
          with semantic LLM-judge metrics (e.g., Hallucination, AnswerRelevance)
        - Use only a single generic 1–10 score
        - Disable all metrics and rely on token counts only
        - Run human labeling on every single CI commit
      answer: 0
      explanation: >-
        Combining fast deterministic metrics with targeted semantic metrics
        catches both structural bugs and groundedness issues efficiently.
    - question: >-
        When running Opik in CI/CD, what ensures an experiment run completes
        cleanly before the CI job exits?
      options:
        - Setting `temperature = 2.0`
        - >-
          Using `evaluate(...)` or explicitly flushing the Opik client before
          process termination
        - Sleeping for 1 millisecond
        - Running without any network connection
      answer: 1
      explanation: >-
        Because trace clients buffer and send telemetry asynchronously,
        short-lived CI scripts must wait for evaluation completion / flush
        before exiting.
scenario:
  prompt: >
    Your team is building a multi-step research agent (query planner -> web/RAG
    search -> synthesizer). When you changed the planner prompt, overall
    accuracy barely moved from 78% to 79%, so you are unsure whether the new
    prompt actually helped or just broke different cases.


    Design an Opik-based tracing and experiment workflow to debug the agent's
    intermediate steps and compare prompt variants at the item level.
  hints:
    - >-
      Instrument planner, search, and synthesizer functions with `@opik.track`
      so nested spans are visible per trace.
    - >-
      Run `opik.evaluate()` over a shared Dataset for both `planner_v1` and
      `planner_v2` with deterministic + semantic metrics, then inspect per-item
      diffs.
  answer: >
    1. **Trace nested agent steps:** Decorate `plan_queries`, `retrieve_docs`,
    and `synthesize_answer` with `@opik.track` so every run produces a
    hierarchical trace showing intermediate plans and retrieved chunks.

    2. **Create a versioned Opik Dataset:** Store 80–150 representative research
    queries with expected key facts or reference outputs.

    3. **Run paired Experiments:** Execute `opik.evaluate()` for `planner_v1`
    and `planner_v2` on the exact same dataset using deterministic checks (valid
    plan schema, tool-call count) plus semantic metrics (Hallucination,
    AnswerRelevance).

    4. **Inspect item-level diffs:** Compare the two experiments side-by-side in
    Opik to spot items that regressed from pass to fail, inspect their
    `plan_queries` span, and verify whether `planner_v2` is a true win or a
    trade-off.
---

## Beginner

**Opik** is an open-source LLM evaluation and observability platform (developed by Comet, available self-hosted or cloud) for **tracing** nested LLM/agent workflows, managing **datasets**, and running **automated evaluations**.

**Analogy:** If building an AI agent is like tuning a race car, Opik is both the telemetry dashboard (showing engine, brake, and tire data lap by lap) and the test-track timing system that compares Setup A against Setup B on the exact same course.

```mermaid
flowchart TD
  Task["Tracked Agent (@opik.track)"] --> Spans["Nested Spans: Plan -> Search -> Answer"]
  Dataset["Opik Dataset"] --> Eval["opik.evaluate()"]
  Task --> Eval
  Metrics["Deterministic + LLM Judge Metrics"] --> Eval
  Eval --> Compare["Side-by-Side Experiment Diffs"]
```

### When to use Opik
- **Debugging multi-step agents and RAG:** Using `@opik.track` to inspect every intermediate step, latency, and token count in one trace tree.
- **Experiment-driven prompt/model iteration:** Running `evaluate()` over a dataset to compare Prompt A vs. Prompt B with built-in or custom metrics.

### When simpler tooling suffices
- **Zero-dependency unit tests:** Pure deterministic code (like regex parsers or Pydantic validators) should stay in fast `pytest` unit tests without external telemetry overhead.

## Intermediate

Opik separates **online tracing** (capturing production or staging executions) from **offline experiments** (running a task over a dataset with standardized `BaseMetric` scorers).

### Trade-offs and failure modes
- **Aggregate score illusion:** Two experiments can both score `79%` overall while passing completely different subsets of queries. Always inspect **per-item experiment diffs** in Opik to see which specific cases flipped from pass to fail.
- **Built-in vs. custom domain metrics:** Opik includes built-in metrics (such as `Hallucination`, `AnswerRelevance`, `Moderation`, `Equals`, `IsJson`), which are great baselines, but domain-specific rules (like *"must cite policy section ID"* or *"must not recommend out-of-stock SKUs"*) require custom `BaseMetric` subclasses grounded in your error analysis.
- **Online evaluation cost:** Running LLM-judge rules on 100% of production traces scales linearly with traffic. Sample online evaluations (e.g., 5–15%) or trigger them selectively on flagged/slow traces.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `nb_samples` / dataset slice | `30–500` items | Scales experiment runtime between quick PR checks and full suites |
| `task_threads` | `4–16` workers | Parallelizes `evaluate()` calls without overwhelming rate limits |
| Online sampling rate | `5%–20%` of traces | Bounds production LLM-judge spend |
| Experiment tags/metadata | `prompt_v`, `model_id`, `git_sha` | Enables clean filtering and regression attribution |

### Common mistakes
- **Changing dataset and prompt in the same experiment comparison:** Always compare two experiments against the exact same Dataset version.
- **Ignoring span-level metadata:** Logging only the final answer without tagging retrieval `chunk_ids` or `model` makes debugging regressions much harder.

## Worked Example

Here is a Python example using `@opik.track`, a custom deterministic `BaseMetric`, and `opik.evaluate()` to compare an agent variant:

```python
import opik
from opik import Opik
from opik.evaluation import evaluate
from opik.evaluation.metrics import BaseMetric, score_result, IsJson

client = Opik()

class ContainsCitationMetric(BaseMetric):
    def __init__(self, name: str = "contains_citation"):
        super().__init__(name=name)

    def score(self, output: str, **kwargs) -> score_result.ScoreResult:
        has_cite = "[doc_" in output
        return score_result.ScoreResult(
            name=self.name,
            value=1.0 if has_cite else 0.0,
            reason="Found [doc_*] citation" if has_cite else "Missing source citation",
        )

@opik.track
def run_agent(question: str) -> str:
    # Nested steps (e.g., @opik.track retriever & LLM call) attach automatically
    return '{"answer": "Standard shipping takes 3-5 days [doc_12]."}'

def evaluation_task(dataset_item: dict) -> dict:
    return {"output": run_agent(dataset_item["question"])}

dataset = client.get_or_create_dataset(name="support-golden-v1")
evaluate(
    experiment_name="planner_v2_test",
    dataset=dataset,
    task=evaluation_task,
    scoring_metrics=[IsJson(), ContainsCitationMetric()],
    task_threads=4,
)
```

Running this for both `planner_v1` and `planner_v2` against `support-golden-v1` records nested traces and lets you inspect exact per-item metric diffs in the Opik UI.
