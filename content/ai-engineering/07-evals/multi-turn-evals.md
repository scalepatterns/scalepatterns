---
slug: multi-turn-evals
number: 258
title: Multi-turn Evals
track: ai-evals
summary: >-
  Evaluating conversational consistency, follow-up handling, and recovery across
  turns.
prerequisites:
  - golden-datasets
related:
  - multi-session-evals
  - trajectory-evals
  - llm-as-a-judge
  - context-window-management
quiz:
  beginner:
    - question: >-
        Why are single-turn evals insufficient for chatbots and interactive
        assistants?
      options:
        - Single-turn evals cannot run in Python
        - LLMs only use self-attention on the first turn
        - >-
          Real users clarify, correct, and change constraints over multiple
          turns, which single-turn prompts never test
        - Single-turn evals always cost more tokens
      answer: 2
      explanation: >-
        An assistant that answers a clean first question well can still lose
        track of constraints, fail to resolve pronouns ("it", "that one"), or
        collapse when a user pushes back on turn 3.
    - question: >-
        What is the difference between a fixed-transcript multi-turn eval and a
        simulated-user multi-turn eval?
      options:
        - There is no difference between them
        - Fixed transcripts require no golden dataset
        - Simulated users only test SQL databases
        - >-
          Fixed transcripts replay pre-written user turns verbatim; simulated
          users dynamically adapt their replies based on what the assistant
          actually said
      answer: 3
      explanation: >-
        Fixed transcripts are deterministic and great for testing specific
        prefix states, whereas an LLM user simulator can test dynamic
        goal-driven conversations where the assistant's response shapes the next
        user turn.
    - question: What is "conversational goal completion" in a multi-turn evaluation?
      options:
        - >-
          Checking whether the user's underlying task was resolved by the end of
          the dialogue within turn and policy bounds
        - Measuring whether the assistant used the maximum context window
        - Counting how many emojis the assistant used per turn
        - Ensuring every turn has identical token length
      answer: 0
      explanation: >-
        Even if individual turns sound polite, the conversation fails if the
        assistant never gathers the required info or completes the user's task.
  intermediate:
    - question: >-
        What is the main failure mode of replaying a fixed 5-turn user
        transcript when evaluating a new assistant prompt?
      options:
        - Fixed transcripts automatically trigger HTTP 429
        - >-
          If the new assistant asks a different clarifying question on turn 1,
          the pre-written turn-2 user reply may become nonsensical or out of
          sync
        - Pre-written transcripts cannot be stored in JSON
        - The assistant forgets its system prompt on turn 2
      answer: 1
      explanation: >-
        Static user turns assume the assistant stayed on the exact expected
        conversational path. When the assistant diverges (even for a good
        reason), static follow-ups break coherence—which is why user simulators
        are used for end-to-end dialogues.
    - question: >-
        When using an LLM-based user simulator in multi-turn evals, what guard
        prevents infinite back-and-forth loops?
      options:
        - Setting temperature to 2.0
        - Disabling system prompts on the simulator
        - >-
          A strict max_turns cap and explicit termination criteria (e.g.,
          GOAL_ACHIEVED or GIVE_UP)
        - Running only 1-word responses
      answer: 2
      explanation: >-
        Both a hard turn limit (e.g., 6–10 turns) and clear stop signals prevent
        two polite LLMs from thanking each other until the token budget runs
        out.
    - question: >-
        Why should multi-turn evals score both per-turn constraints and
        end-of-dialogue outcomes?
      options:
        - Per-turn scoring replaces unit tests
        - Per-turn scoring reduces token count by 50%
        - End-of-dialogue scores cannot use LLM judges
        - >-
          An assistant might reach the right final answer after violating a
          policy or leaking PII on turn 2, or follow every turn rule while
          failing the overall goal
      answer: 3
      explanation: >-
        Turn-level checks catch mid-conversation regressions (like forgetting a
        constraint or hallucinating on turn 3), while trajectory/outcome checks
        verify the full task succeeded.
scenario:
  prompt: >
    Your booking assistant scores 92% on single-turn golden questions. However,
    in production, users frequently start with vague requests ("Book me a flight
    to Austin next week"), change dates on turn 3 ("Actually make it Thursday"),
    or correct mistakes ("No, I said non-stop"). On those real conversations,
    task completion drops to 54%.


    Design a multi-turn evaluation harness to measure and improve this behavior.
  hints:
    - >-
      Combine fixed-prefix tests (for targeted turn-N edge cases) with a
      persona-driven LLM user simulator for dynamic dialogues.
    - >-
      Score both end-of-conversation goal completion (did the final booking
      match revised constraints?) and turn-level policy/tool accuracy.
  answer: >
    1. **Define scenario specs instead of static scripts:** Create 40–60
    scenario cards with an initial vague prompt, hidden user constraints (e.g.,
    "non-stop only", "switch to Thursday if price > $400"), and expected final
    booking state.

    2. **Run a bounded user simulator:** Use a separate LLM playing the user
    persona with `max_turns = 8` and explicit stop tokens (`BOOKED` / `FAILED`)
    so follow-ups react naturally to the assistant's questions.

    3. **Keep targeted fixed-prefix tests:** For known regressions (e.g.,
    pronoun resolution after a tool error on turn 2), replay the exact
    conversation prefix up to turn 2 and assert the turn-3 response.

    4. **Score turn + outcome:** Assert deterministic final state (correct date,
    non-stop flag, valid tool call) plus an LLM judge checking constraint
    retention, clarification quality, and recovery when the user changed their
    mind.
---

## Beginner

**Multi-turn evals** test how an AI assistant performs across an entire conversation rather than a single isolated prompt—measuring context retention, clarifying questions, handling of user corrections, and end-to-end task completion.

**Analogy:** Testing an assistant with single-turn evals is like hiring a customer service agent based on how they answer one scripted question. Multi-turn evals test whether they can actually handle a real phone call where the customer says "Wait, actually cancel the first item and ship the second one to my new address."

```mermaid
flowchart TD
  Scenario["Scenario Spec + Hidden Constraints"] --> UserSim["User Simulator Turn"]
  UserSim --> Assistant["Target Assistant + Tools"]
  Assistant --> Check{"Goal Met or Max Turns?"}
  Check -- "No" --> UserSim
  Check -- "Yes" --> Judge["Score Final State + Turn Constraints"]
```

### When to use multi-turn evals
- **Interactive assistants and agents:** Any workflow requiring clarification, slot filling, troubleshooting, or iterative refinement.
- **Testing mid-conversation changes:** Verifying the model updates its plan when the user contradicts or refines an earlier turn.

### When single-turn evals are enough
- **Stateless transformations:** One-shot classification, extraction, translation, or single-turn document summarization where no follow-up state exists.

## Intermediate

Multi-turn evaluation introduces **branching state**, **simulator drift**, and **higher compute cost** compared to single-turn benchmarks.

### Trade-offs and failure modes
- **Fixed transcripts vs. dynamic user simulators:** Replaying a static 5-turn script is 100% deterministic, but if an improved assistant asks a better clarifying question on turn 1, the canned turn-2 user message no longer makes sense. Dynamic **LLM user simulators** adapt naturally, at the cost of higher variance and extra simulator tokens. Many teams use **fixed-prefix tests** for pinpointed regressions and **simulated dialogues** for end-to-end goal completion.
- **User simulator leakage or helpfulness:** A poorly prompted user simulator may accidentally reveal all hidden constraints on turn 1 or act overly cooperative, masking how the assistant handles vague or frustrated real users.
- **Compound cost and latency:** A 6-turn conversation runs at least 6 assistant calls + 5 simulator calls + 1–2 judge calls. Keep multi-turn suites focused (30–100 high-value scenarios) and cap `max_turns`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_turns` cap | `5–10` turns | Prevents infinite polite loops and bounds token spend |
| Simulator temperature | `0.3–0.7` | Adds realistic phrasing variation while staying on-persona |
| Scenario suite size | `30–100` scenarios | Balances multi-turn cost against coverage of user behaviors |
| Trials per scenario | `2–3` runs | Smooths variance from dynamic simulator branching |

### Common mistakes
- **Evaluating only the final message:** An assistant might apologize nicely on turn 6 while having dropped a user constraint ("non-stop only") on turn 3.
- **Letting the simulator act like an AI:** Instruct the user simulator to respond naturally (brief, imperfect, revealing details only when asked) rather than writing structured bullet lists.

## Worked Example

Here is a compact scenario specification and evaluation loop for a **flight-booking assistant** where the user changes constraints mid-dialogue:

```python
SCENARIO = {
    "id": "flight_change_midstream_01",
    "persona": "Busy traveler, replies in 1-2 short sentences.",
    "initial_message": "Find me a flight from SFO to Austin next Tuesday.",
    "hidden_rules": [
        "Only reveal 'non-stop only' if the assistant lists layover options or asks preferences.",
        "Once the assistant proposes a Tuesday option, say: 'Actually, make it Thursday morning instead.'",
    ],
    "expected_final_tool_args": {
        "origin": "SFO",
        "destination": "AUS",
        "day": "Thursday",
        "non_stop": True,
    },
}

def evaluate_dialogue(transcript: list[dict], tool_calls: list[dict]) -> dict:
    # 1. Deterministic check on the final booking/search tool call
    final_call = tool_calls[-1]["args"] if tool_calls else {}
    state_ok = (
        final_call.get("day") == "Thursday"
        and final_call.get("non_stop") is True
    )
    # 2. Check turn count efficiency
    turns_used = len([m for m in transcript if m["role"] == "user"])
    return {
        "goal_completed": state_ok,
        "turns_used": turns_used,
        "within_turn_budget": turns_used <= 6,
    }
```

By pairing deterministic checks on `expected_final_tool_args` with an LLM judge on the transcript (checking politeness and clarification quality), you catch both silent constraint drops and awkward conversational loops.
