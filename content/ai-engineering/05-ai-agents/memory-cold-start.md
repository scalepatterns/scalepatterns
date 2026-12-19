---
slug: memory-cold-start
number: 234
title: Memory Cold Start
track: ai-agents
summary: >-
  Gracefully handling new users or empty memory stores with sensible defaults
  and onboarding.
prerequisites:
  - long-term-memory
  - memory-retrieval
related:
  - explicit-memory
  - context-engineering
  - memory-extraction
quiz:
  beginner:
    - question: What is the "memory cold start" problem?
      options:
        - >-
          When a brand-new user or workspace has zero stored memories, so
          personalization has nothing to draw on
        - When a GPU takes 5 minutes to warm up after a power outage
        - When a vector database runs out of disk space
        - When an HTTP connection times out
      answer: 0
      explanation: >-
        New users start with an empty memory store. Without graceful defaults,
        an agent that assumes memories exist may behave awkwardly, ask too many
        questions, or hallucinate user traits.
    - question: >-
        What happens if a prompt template says "Use the user's preferences
        below:" and injects an empty list?
      options:
        - The prompt automatically caches at 100%
        - >-
          The LLM may get confused or hallucinate generic assumptions about the
          user
        - The database creates default rows automatically
        - Token cost drops to zero
      answer: 1
      explanation: >-
        Conditional prompt formatting should omit the memory block (or state
        explicitly that no prior preferences are saved) when the store is empty.
    - question: What is a user-friendly way to warm up memory for a new user?
      options:
        - >-
          Force them to fill out a 50-field form before sending their first
          message
        - Copy another random user's memories
        - >-
          Start with sensible defaults, seed known account metadata (role,
          timezone), and learn naturally or via 1–2 lightweight onboarding
          questions
        - Disable long-term memory permanently
      answer: 2
      explanation: >-
        Good cold-start design delivers immediate value on Turn 1 using sensible
        defaults and account context while learning preferences progressively.
  intermediate:
    - question: >-
        How can you reduce cold-start friction without annoying users with an
        interrogation?
      options:
        - Ask 10 onboarding questions on every session
        - Pre-populate fake memories from synthetic data
        - Store unverified guesses as permanent explicit rules
        - >-
          Use progressive profiling: infer non-sensitive defaults from account
          metadata/first task and ask at most one targeted clarification when
          needed
      answer: 3
      explanation: >-
        Progressive profiling gathers preferences organically in context—only
        asking when ambiguity actually blocks the task—rather than gating the
        first turn behind a long questionnaire.
    - question: >-
        Why should team-level or organization-level shared memories be separated
        from personal user memories during cold start?
      options:
        - >-
          A new employee can immediately benefit from org-level conventions
          (coding style, glossary) even when their personal memory store is
          empty
        - Org-level memories cannot be stored in Postgres
        - Personal memories must always override security policies
        - Sharing personal memories across all employees improves privacy
      answer: 0
      explanation: >-
        Layered memory scopes (`org/workspace` + `user`) give new users instant
        domain context on Day 1 while keeping personal preferences isolated per
        user.
    - question: >-
        What evaluation pitfall happens if your test suite only tests warm-start
        users with 50 stored memories?
      options:
        - Evaluation runs too slowly
        - >-
          Cold-start prompt formatting bugs, empty-retrieval edge cases, and
          awkward first-turn UX go undetected
        - Token counts become negative
        - Vector indexes stop working
      answer: 1
      explanation: >-
        Testing empty-store behavior in `multi-session-evals` catches missing
        null checks, awkward "Based on our past chats..." hallucinations, and
        broken onboarding flows.
scenario:
  prompt: >
    You are launching an AI coding and DevOps assistant for enterprise teams.

    Beta feedback shows two issues for brand-new users: (1) on Turn 1, the

    agent occasionally says "As we discussed before..." even though the user has

    zero stored memories, and (2) new engineers on an existing team have to

    repeatedly explain the team's stack (Go + Postgres + Kubernetes) during
    their

    first week.


    Design a memory cold-start strategy that fixes both issues cleanly.
  hints:
    - Separate workspace/team memory from personal user memory.
    - >-
      Guard prompt injection on empty retrieval and use lightweight progressive
      profiling.
  answer: |
    1. **Fix empty-memory prompt injection:** Only include the `## User Memory`
       section when retrieved memories are non-empty; otherwise inject an
       explicit instruction (`"No prior user preferences saved yet; do not
       claim prior discussions."`).
    2. **Introduce layered memory scopes:** Separate `workspace_memory`
       (shared team stack: Go, Postgres, K8s, repo conventions) from
       `user_memory` (personal style/preferences). New team members inherit
       `workspace_memory` immediately on Turn 1.
    3. **Seed safe account metadata:** Populate initial context from
       authenticated profile fields (e.g., `role`, `timezone`, `team`) without
       requiring a chat questionnaire.
    4. **Progressive profiling:** Let the agent answer Turn 1 immediately with
       sensible defaults, optionally offering one non-intrusive preference
       confirmation when relevant, and add cold-start cases to CI evals.
---

## Beginner

**Memory cold start** is the situation where a brand-new user (or new workspace) has zero stored memories, so personalization and retrieval return nothing. Designing for cold start ensures the agent is immediately helpful on Turn 1 instead of acting confused, interrogating the user, or pretending to remember past chats that never happened.

**Analogy:** Walking into a coffee shop for the first time, a great barista does not stare blankly because they do not know "your usual," nor do they hand you a 20-question survey before pouring coffee. They take your order smoothly today, maybe ask one quick preference ("hot or iced?"), and remember it for next time.

```mermaid
flowchart TD
  Turn["First Turn (User Memory = Empty)"] --> Org{"Workspace / Org Memory exists?"}
  Org -- "Yes" --> InjectOrg["Inject org conventions + account metadata"]
  Org -- "No" --> Defaults["Use sensible system defaults"]
  InjectOrg --> Prompt["Build prompt (omit empty User Memory block)"]
  Defaults --> Prompt
  Prompt --> Reply["Helpful Turn 1 reply + progressive learning"]
```

### How to handle cold start well
- **Sensible defaults:** Choose clear, neutral defaults for tone, format, and verbosity when no preferences exist.
- **Account metadata seeding:** Use verified profile fields (timezone, locale, role) that already exist in your app rather than asking the user to repeat them.
- **Explicit empty-state handling:** Never inject a blank `"Known facts about user:"` header with nothing under it.

## Intermediate

Memory cold start is both a **prompt-engineering edge case** and a **multi-scope architecture** problem. Systems that only test with populated memory stores often ship subtle Day-1 bugs.

### Trade-offs and failure modes
- **False familiarity hallucinations:** Leaving `"Use the user's prior preferences:"` in the system prompt when memory retrieval returns `[]` can cause the model to invent preferences or say "Welcome back!" to a first-time user.
- **Onboarding interrogation:** Forcing new users through 5 setup questions before answering their actual question causes high drop-off. Use **progressive profiling**—answer the immediate request first, and gather preferences naturally over the first few turns.
- **Missing shared/workspace scope:** In B2B tools, treating all memory as strictly per-user forces every new hire to re-teach the assistant company acronyms and tech stacks. Layering `org/workspace` memory underneath `user` memory solves team cold start instantly while keeping personal data isolated.
- **Over-eager extraction on Turn 1:** Inferring permanent rules from a single atypical first prompt ("Write this in French" for one email -> saving "User only speaks French") poisons future sessions. Require explicit confirmation or repeated signal before promoting one-off requests to durable preferences (`validate-memory-before-saving`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Memory scopes | `org/workspace` + `user` | Gives new team members instant shared context |
| Onboarding questions | `0–1` inline optional | Avoids blocking Turn 1 utility |
| Confidence threshold (Turn 1) | High / explicit only | Prevents one-off tasks from becoming permanent rules |
| Empty-state prompt | Omit block or explicit "none" | Prevents hallucinated prior-chat references |

### Common mistakes
- **Testing only warm-start fixtures:** Always include `memories=[]` test cases in your evaluation suite.
- **Copying global or other users' memories as "starter" templates:** Keep user memory strictly isolated; only share explicitly curated workspace docs/conventions.

## Worked Example

This Python context builder handles empty user memories cleanly, layers optional workspace conventions underneath, and avoids empty-header prompt confusion.

```python
def build_memory_context(
    user_memories: list[str],
    workspace_memories: list[str],
    user_timezone: str | None = None,
) -> str:
    sections: list[str] = []

    if workspace_memories:
        ws_lines = "\n".join(f"- {m}" for m in workspace_memories)
        sections.append(f"Team conventions:\n{ws_lines}")

    if user_memories:
        user_lines = "\n".join(f"- {m}" for m in user_memories)
        sections.append(f"User preferences:\n{user_lines}")
    else:
        # Explicit cold-start guard prevents hallucinated "as we discussed" claims
        sections.append(
            "User preferences: None saved yet. Use clear defaults and do not "
            "claim prior conversations with this user."
        )

    if user_timezone:
        sections.append(f"User timezone: {user_timezone}")

    return "\n\n".join(sections)
```
