---
slug: harness-engineering
number: 228
title: Harness Engineering
track: ai-agents
summary: >-
  Building reliable sandboxes, linters, tests, and feedback loops around coding
  and task agents.
prerequisites:
  - the-agent-loop
  - tool-sandboxing
related:
  - skip-the-llm-when-you-can
  - stop-conditions
  - reflection
quiz:
  beginner:
    - question: What is "harness engineering" in the context of AI agents?
      options:
        - >-
          Designing the execution environment, tools, sandboxes, verifiers, and
          guardrails around the model so it succeeds reliably
        - Training a brand-new LLM from scratch on GPUs
        - Writing CSS themes for a chat UI
        - Manually labeling pretraining datasets
      answer: 0
      explanation: >-
        The model is only part of an agent's reliability. The harness—its
        sandbox, file/shell tools, linters, test runners, context compaction,
        and loop limits—often determines whether an agent actually completes
        tasks safely.
    - question: >-
        Why are fast feedback loops like linters and targeted tests so valuable
        inside a coding agent harness?
      options:
        - They eliminate the need for any LLM calls
        - >-
          They give the agent immediate, deterministic error signals so it can
          fix mistakes before finishing
        - They double the model's context window
        - They disable Git commits
      answer: 1
      explanation: >-
        When an agent runs `ruff` or `pytest` right after an edit, objective
        compiler or test errors steer the next step far better than guessing.
    - question: What is the role of an isolated sandbox in an agent harness?
      options:
        - To replace JSON parsing
        - To make network requests slower on purpose
        - >-
          To prevent the agent's commands from damaging the host OS or leaking
          production secrets
        - To store user passwords in plaintext
      answer: 2
      explanation: >-
        Agents executing shell commands or code must run in ephemeral containers
        or sandboxes with scoped credentials and restricted network access.
  intermediate:
    - question: >-
        Why should a harness truncate or summarize huge command outputs (like
        10,000 lines of `pytest` logs) before feeding them back to the model?
      options:
        - LLMs cannot read newline characters
        - It disables prefix caching
        - Truncation automatically fixes failing unit tests
        - >-
          Dumping massive raw logs wastes tokens, triggers context overflow, and
          buries the actual failing assertion
      answer: 3
      explanation: >-
        A good harness extracts the failing test names, stack-trace tail, and
        summary counts while saving full logs to a file the agent can inspect if
        needed.
    - question: >-
        What happens when a coding agent harness lacks deterministic
        verification (backpressure) before declaring "done"?
      options:
        - >-
          The agent frequently stops after plausible-looking edits that fail to
          compile, lint, or pass tests
        - The agent finishes faster with higher accuracy
        - The sandbox automatically upgrades Python
        - Turn limits stop working
      answer: 0
      explanation: >-
        Without mandatory post-edit checks (typecheck, lint, test), LLMs often
        rationalize that an edit looks right and exit early with broken code.
    - question: >-
        How can a harness protect an agent from getting stuck in repetitive
        edit-fail-edit loops?
      options:
        - Remove all error messages from tool outputs
        - >-
          Track repeated identical errors or file-edit thrashing, cap total
          turns/wall-time, and inject a hint or abort cleanly
        - Increase temperature to 2.0
        - Delete the repository after 3 turns
      answer: 1
      explanation: >-
        Detecting stagnant loops (e.g., the exact same test failing 3 times in a
        row) lets the harness escalate, reset, or stop early instead of burning
        the entire token budget.
scenario:
  prompt: |
    Your team built a coding agent that fixes GitHub issues. The model itself
    is strong, yet only 30% of runs produce mergeable PRs: the agent sometimes
    runs `npm test` across the entire monorepo (dumping 40,000 tokens of logs),
    leaves syntax errors behind, or edits `.env` files by mistake.

    Identify the harness improvements you would make without changing the LLM.
  hints:
    - >-
      Focus on sandbox boundaries, output shaping, and deterministic
      verification gates.
    - Add loop/thrash detection and scoped test commands.
  answer: |
    1. **Enforce sandbox & path guardrails:** Run the agent in an ephemeral
       container with no production secrets, restricted network egress, and
       file-tool rules blocking edits to `.env`, lockfiles (unless requested),
       or `.git/`.
    2. **Shape tool outputs:** Cap stdout/stderr returned to the LLM (e.g.,
       first 30 + last 80 lines, or parsed test failure summaries) and write the
       full log to `/tmp/last_test.log` for targeted inspection.
    3. **Provide fast, scoped verification:** Encourage/expose targeted test
       runners (by file or test name) plus fast linters/typecheckers.
    4. **Require a pre-finish verification gate:** Before allowing the agent to
       report completion, the harness automatically runs lint + relevant tests;
       if they fail, it feeds the concise failure back into the loop (up to a
       max turn/time budget).
---

## Beginner

**Harness engineering** is the practice of building the software wrapper—the sandbox, tools, context shaping, verification checks, and safety limits—around an AI model so it performs reliably on real-world tasks. Even the smartest model will fail if its tools return unreadable 50,000-line logs, lack guardrails, or provide no way to verify its work.

**Analogy:** A world-class race car driver still needs a well-engineered car, seatbelts, a dashboard showing speed and fuel, and pit-lane rules. The model is the driver; the **harness** is the car and telemetry system that turns raw intelligence into safe, repeatable laps.

```mermaid
flowchart TD
  Task["Task + Ephemeral Sandbox"] --> Agent["LLM Agent"]
  Agent --> Tool["Scoped Tools: read, edit, run_tests"]
  Tool --> Shape["Output Shaper: truncate + extract errors"]
  Shape --> Agent
  Agent -- "Claims done" --> Gate{"Deterministic Gate: lint + tests pass?"}
  Gate -- "No" --> Agent
  Gate -- "Yes" --> PR["Return verified diff"]
```

### Key parts of a good harness
- **Safe sandbox:** Ephemeral container with no host secrets, read/write path restrictions, and per-command timeouts (`tool-sandboxing`).
- **Ergonomic, narrow tools:** Clean file-editing, search, and scoped test tools whose errors tell the model *how* to recover.
- **Deterministic backpressure:** Linters, type checkers, and test suites that run automatically to catch mistakes before the agent exits.

## Intermediate

In production agent systems, harness improvements frequently yield larger reliability gains than swapping to a newer model. A well-engineered harness treats the LLM as a fallible component operating inside a deterministic control loop.

### Trade-offs and failure modes
- **Raw log flooding:** Returning unfiltered build or test output fills the context window with passing-test noise, degrades attention, and spikes cost. Always summarize or head/tail-truncate tool output while preserving a path to inspect full logs.
- **Overly restrictive vs. permissive sandboxes:** Blocking every shell command cripples debugging; allowing unrestricted network and filesystem access invites data exfiltration or accidental deletion. Use an allowlisted container image with controlled egress.
- **Missing completion gates:** Letting the agent decide it is "done" without running a deterministic check allows silent regressions. Enforce a pre-exit verification hook (`lint`, `typecheck`, `test`).
- **Edit thrashing:** When an agent repeatedly makes and reverts the same broken change, detect repeated identical error signatures and either inject a hint ("step back and re-read the failing module") or abort cleanly.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Command timeout | `15–120 s` | Stops hung processes or infinite loops in user code |
| Tool stdout cap | `2,000–4,000` chars | Prevents context blowout from noisy logs |
| Max turns / wall time | `15–40` turns / `5–15 min` | Bounds cost and runtime on hard tasks |
| Pre-exit checks | Lint + targeted tests | Guarantees baseline code health before completion |

### Common mistakes
- **Blaming the model for bad tool ergonomics:** If an agent repeatedly fails line-number edits, give it a search-and-replace tool that reports exact context on mismatch.
- **Running the agent with live credentials:** Always run coding and research tasks with dummy/sandboxed credentials and zero access to production databases.

## Worked Example

This Python harness wraps a coding agent with a per-command timeout, log truncation, and a mandatory deterministic verification gate before allowing the agent to finish.

```python
import subprocess


def run_sandboxed_cmd(cmd: list[str], cwd: str, timeout_s: int = 30) -> dict:
    try:
        proc = subprocess.run(
            cmd,
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            check=False,
        )
        combined = (proc.stdout + "\n" + proc.stderr).strip()
        # Keep head + tail so failing assertions at the end are never lost
        if len(combined) > 3000:
            combined = combined[:1000] + "\n...[truncated]...\n" + combined[-1800:]
        return {"exit_code": proc.returncode, "output": combined}
    except subprocess.TimeoutExpired:
        return {"exit_code": -1, "output": f"Command timed out after {timeout_s}s"}


def run_agent_with_gate(task: str, repo_dir: str, max_turns: int = 15) -> str:
    for _ in range(max_turns):
        action = agent_llm.next_action(task)
        if action.type == "finish":
            # Deterministic backpressure gate before accepting completion
            check = run_sandboxed_cmd(["pytest", "-q"], cwd=repo_dir, timeout_s=60)
            if check["exit_code"] == 0:
                return action.summary
            agent_llm.observe(f"Cannot finish yet; tests failed:\n{check['output']}")
            continue

        result = execute_tool(action, repo_dir)
        agent_llm.observe(result)

    return "Stopped: reached max_turns before passing verification."
```
