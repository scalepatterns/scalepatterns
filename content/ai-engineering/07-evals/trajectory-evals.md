---
slug: trajectory-evals
number: 274
title: Trajectory Evals
track: ai-evals
summary: >-
  Scoring the full sequence of agent steps, tool calls, and recovery paths—not
  just the final text.
prerequisites:
  - the-agent-loop
  - tool-call-accuracy
related:
  - multi-turn-evals
  - stop-conditions
  - error-analysis
quiz:
  beginner:
    - question: What is an agent trajectory?
      options:
        - The CSS animation of a chat bubble
        - The vector embedding of a single word
        - >-
          The full sequence of reasoning steps, tool calls, observations, and
          final response taken by an agent
        - The HTTP header of a REST response
      answer: 2
      explanation: >-
        A trajectory captures the entire execution trace of an agent—every
        thought, tool invocation, tool output, retry, and final answer—from
        start to finish.
    - question: >-
        Why is evaluating only the final answer insufficient for multi-step
        agents?
      options:
        - Final answers are always empty strings
        - LLMs cannot produce final answers without trajectories
        - Trajectory evals are faster than checking final strings
        - >-
          An agent might reach the right final answer by luck after wasting 15
          redundant tool calls or leaking data along the way
      answer: 3
      explanation: >-
        An agent that burns 12 unnecessary API calls, ignores a tool error, or
        mutates the wrong record before stumbling onto a decent final summary is
        broken in production even if the final text looks fine.
    - question: Which of these is a key metric in trajectory evaluation?
      options:
        - Step count and loop/retry efficiency alongside task completion
        - Number of HTML tags in the database
        - GPU fan speed
        - File extension of the Python script
      answer: 0
      explanation: >-
        Trajectory evals measure both *whether* the task succeeded and *how*
        efficiently and safely the agent got there (steps taken, tool errors,
        and adherence to required preconditions).
  intermediate:
    - question: >-
        Why is strict exact-sequence matching on agent trajectories often too
        rigid for real-world agents?
      options:
        - Python lists cannot store tool names
        - >-
          Agents can validly solve the same goal via different step orders
          (e.g., searching docs before checking account status, or vice versa)
        - Exact matching requires a GPU cluster
        - Agents always execute steps in alphabetical order
      answer: 1
      explanation: >-
        Unless a workflow requires a strict order (like `verify_auth` before
        `issue_refund`), agents may legitimately parallelize or reorder
        read-only lookups. Subset/milestone assertions and DAG constraints avoid
        false failures.
    - question: How should trajectory evals test an agent's error-recovery behavior?
      options:
        - Only test when all mocked tools return 200 OK
        - 'Increase max_steps to 1,000'
        - >-
          Inject simulated tool failures (timeouts, 404s, empty results) in the
          harness and verify the agent adapts or escalates cleanly
        - Remove all stop conditions
      answer: 2
      explanation: >-
        Fault injection in the eval harness (e.g., returning a transient 503 or
        empty search result) verifies that the agent retries sensibly, tries an
        alternate query, or stops gracefully instead of looping forever.
    - question: What is a "milestone" or "checkpoint" assertion in a trajectory eval?
      options:
        - Running the agent without any tools
        - Requiring the exact same token count on every run
        - Saving the model weights to S3 after each turn
        - >-
          Checking that specific required actions or state transitions occurred
          (and forbidden ones did not) regardless of minor intermediate steps
      answer: 3
      explanation: >-
        Milestone assertions verify invariants—such as "checked order status
        before issuing refund" and "total steps <= 6"—giving flexibility on
        valid exploration while catching policy or efficiency failures.
scenario:
  prompt: |
    Your customer-refund agent passes 91% of final-answer checks on your golden
    dataset. Yet in production, p95 latency is 28 seconds and API costs are
    3x higher than projected.

    Looking at traces, you discover the agent frequently calls `lookup_order`
    three times with identical arguments, forgets to call `check_eligibility`
    before `issue_refund`, and loops until hitting `max_steps=12` whenever
    search returns empty results.

    How do you design Trajectory Evals to catch these issues before release?
  hints:
    - >-
      Assert on step efficiency, ordering invariants (preconditions), and
      fault-injected failure paths.
    - >-
      Avoid brittle exact-sequence matching where read-only order does not
      matter.
  answer: >
    1. **Add trajectory-level assertions alongside final-answer checks:**
       - **Efficiency bounds:** Flag duplicate identical tool calls (`lookup_order` called >1x with same ID) and enforce `step_count <= expected_budget`.
       - **Ordering invariants:** Assert that `check_eligibility` always precedes `issue_refund` in the trace.
    2. **Inject tool faults in the eval harness:** Add test cases where search
    returns `[]` or a tool returns a `503` error, and assert that the agent
    either reformulates once or exits cleanly in `<= 4` steps instead of hitting
    `max_steps=12`.

    3. **Track trajectory metrics in CI:** Report `task_success_rate`,
    `avg_steps`, `duplicate_call_rate`, and `invariant_violation_rate` on every
    agent or prompt change.
---

## Beginner

**Trajectory evals** evaluate the entire step-by-step path an AI agent takes—its tool calls, intermediate observations, retries, and final state—rather than judging only the final message shown to the user.

**Analogy:** If a delivery driver drops off a package on time, a final-answer check gives them 100%. A trajectory check looks at the GPS log: did they drive in circles for 40 minutes, run a red light, or skip a required signature along the way?

```mermaid
flowchart LR
  Goal["User Goal"] --> S1["Step 1: lookup_order"]
  S1 --> S2["Step 2: check_policy"]
  S2 --> S3["Step 3: issue_refund"]
  S3 --> Final["Final Response"]
  S1 -.-> Eval["Trajectory Evaluator"]
  S2 -.-> Eval
  S3 -.-> Eval
  Final -.-> Eval
  Eval --> Checks["Verify: Order, Step Budget, No Loops, Final State"]
```

### When to use trajectory evals
- **Multi-step ReAct or graph agents:** Whenever an agent decides dynamically which tools to call and when to stop.
- **Safety-critical workflows:** Ensuring preconditions (authentication, confirmation, eligibility checks) happen *before* side-effecting writes.

### When simpler evals suffice
- **Single-turn Q&A or single tool call:** Standard `tool-call-accuracy` and `faithfulness` checks are simpler and faster.

## Intermediate

Trajectory evaluation balances **behavioral flexibility** against **strict correctness and cost control**. Because agents can validly solve a task in more than one order, overly rigid trace matching creates flaky evals, while overly loose final-output checks miss runaway loops and policy violations.

### Trade-offs and failure modes
- **Exact-match vs. subset/invariant matching:** Requiring an identical list of tool calls fails when an agent swaps two independent `GET` calls. Prefer **milestone assertions** (required tools called, ordering preconditions satisfied, forbidden tools never called) plus a step budget.
- **State-based vs. trace-based scoring:** For database or filesystem agents, inspecting the final environment state (e.g., "row updated in mock DB") verifies actual impact, while trace checks catch wasted steps and loops.
- **Stochastic branching:** One slightly different tool argument at step 1 cascades into a completely different trajectory. Combine trajectory evals with **repeat runs (`k=3–5`)** on flaky tasks.
- **Missing negative/fault paths:** Agents often look great when every tool succeeds, then spin endlessly when a tool returns empty results or `429`/`503` errors.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Matching mode | `Invariants + Step Budget` | Allows valid reordering while enforcing preconditions |
| Step efficiency ratio | `<= 1.5x` optimal steps | Flags redundant tool calls and loops |
| Duplicate call tolerance | `0` for identical args | Catches stuck retry loops immediately |
| Fault-injection cases | `20%–30%` of suite | Tests recovery from empty results and timeouts |

### Common mistakes
- **Scoring only the final text:** Hides silent policy skips, duplicate writes, and 10x token waste.
- **Hardcoding exact step lists:** Breaks valid agent improvements whenever a model finds a cleaner 2-step path instead of 3 steps.
- **Never testing with failing tools:** Leaves loop-until-timeout bugs invisible until production outages occur.

## Worked Example

Here is a Python trajectory evaluator checking invariants (ordering preconditions, no duplicate calls, and step budget) on a recorded agent trace:

```python
def evaluate_trajectory(trace: list[dict], max_steps: int = 6) -> dict:
    """
    trace: list of {"tool": str, "args": dict, "status": str}
    """
    tools_called = [step["tool"] for step in trace]
    seen_calls = set()
    duplicate_calls = 0

    for step in trace:
        sig = (step["tool"], tuple(sorted(step["args"].items())))
        if sig in seen_calls:
            duplicate_calls += 1
        seen_calls.add(sig)

    # Ordering invariant: check_eligibility must precede issue_refund
    precondition_ok = True
    if "issue_refund" in tools_called:
        refund_idx = tools_called.index("issue_refund")
        precondition_ok = (
            "check_eligibility" in tools_called[:refund_idx]
        )

    within_budget = len(trace) <= max_steps

    return {
        "passed": precondition_ok and within_budget and duplicate_calls == 0,
        "precondition_ok": precondition_ok,
        "within_budget": within_budget,
        "duplicate_calls": duplicate_calls,
        "steps": len(trace),
    }
```

This lets the agent freely interleave read-only lookups while strictly failing any run that skips `check_eligibility`, repeats identical calls, or exceeds `max_steps`.
