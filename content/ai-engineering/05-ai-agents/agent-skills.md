---
slug: agent-skills
number: 225
title: Agent Skills
track: ai-agents
summary: >-
  Packaging reusable domain instructions, scripts, and references loaded on
  demand.
prerequisites:
  - context-engineering
  - prompt-engineering
related:
  - mcp-servers
  - prompt-caching
  - tool-design
quiz:
  beginner:
    - question: What is an Agent Skill?
      options:
        - A GPU hardware feature for faster matrix multiplication
        - A permanent fine-tuning checkpoint stored in LoRA format
        - >-
          A modular package of instructions, optional scripts, and reference
          docs loaded only when relevant
        - A replacement for database indexes
      answer: 2
      explanation: >-
        Agent Skills bundle domain-specific procedures, checklists, and helper
        scripts into reusable modules that an agent loads on demand instead of
        stuffing every instruction into the base system prompt.
    - question: >-
        Why are Agent Skills loaded on demand (progressive disclosure) rather
        than all upfront?
      options:
        - Because system prompts cannot contain bullet points
        - Because LLMs can only read one markdown file per day
        - To disable tool calling for the rest of the session
        - >-
          To keep the context window lean, lower token costs, and avoid
          distracting the model with irrelevant rules
      answer: 3
      explanation: >-
        Loading 20 domain playbooks upfront wastes thousands of tokens and
        causes instruction interference. Progressive disclosure loads only the
        skill needed for the current task.
    - question: How do Agent Skills complement MCP or tool calling?
      options:
        - >-
          Tools/MCP provide raw capabilities, while Skills teach the agent *how*
          and *when* to combine them for a workflow
        - Skills replace all network protocols
        - Skills encrypt tool arguments
        - Skills automatically bypass human-in-the-loop approvals
      answer: 0
      explanation: >-
        Tools expose actions (like `run_sql` or `git_diff`); skills provide the
        domain SOP—naming conventions, edge-case checks, and helper scripts—to
        use those tools well.
  intermediate:
    - question: >-
        In a progressive-disclosure skill system, what is typically included in
        the initial system prompt?
      options:
        - The full source code of every helper script and every reference doc
        - >-
          Only a compact index (skill name and short trigger description) so the
          agent knows when to load the full skill
        - Raw binary executables
        - Every past user conversation
      answer: 1
      explanation: >-
        Keeping only lightweight metadata (name + description) in the base
        prompt preserves prefix caching while letting the agent fetch the full
        `SKILL.md` and scripts only when triggered.
    - question: >-
        How does loading a skill dynamically affect LLM prefix caching if not
        structured carefully?
      options:
        - It has zero effect regardless of where text is inserted
        - It doubles the cache TTL automatically
        - >-
          Inserting skill text into the middle of the system prompt invalidates
          the KV prefix cache; appending it as a tool result or late message
          preserves the static prefix
        - It forces the model to switch tokenizers
      answer: 2
      explanation: >-
        To protect prompt caching (`cache-friendly-prompt-order`), keep the base
        system prompt and tool definitions static, and load full skill bodies as
        tool outputs or appended user/developer messages.
    - question: >-
        What security risk arises if an agent executes scripts bundled inside
        third-party or user-contributed skills?
      options:
        - Streaming SSE connections close prematurely
        - Cosine similarity drops to zero
        - Tokenization becomes non-deterministic
        - >-
          Arbitrary code execution and prompt injection if skills are not
          reviewed and sandboxed
      answer: 3
      explanation: >-
        Skills often include runnable scripts and high-priority instructions;
        untrusted skills must be audited, version-pinned, and executed inside
        sandboxed environments (`tool-sandboxing`).
scenario:
  prompt: |
    Your internal engineering assistant has grown to support 18 workflows:
    Terraform reviews, SQL migrations, Kubernetes debugging, incident
    postmortems, React accessibility audits, and more. Putting all 18 playbooks
    into the main system prompt pushed the base prompt to 22,000 tokens, spiked
    cost, and caused the model to confuse rules across workflows.

    Redesign the instruction architecture using Agent Skills with progressive
    disclosure.
  hints:
    - Keep only a tiny skill catalog in the static system prompt.
    - Preserve prefix caching when loading a skill mid-conversation.
  answer: |
    1. **Package each workflow as a self-contained Skill directory:** Each skill
       contains a `SKILL.md` (trigger conditions, step-by-step SOP, checklists)
       plus optional deterministic helper scripts and reference templates.
    2. **Put only a lightweight index in the static system prompt:** List the
       18 skill names and 1-line "when to use" descriptions (~600 tokens total).
    3. **Load on demand via a `load_skill(name)` tool:** When the user asks to
       review a SQL migration, the agent calls `load_skill("sql-migrations")`,
       which returns the full `SKILL.md` as a tool result. Because the static
       system prompt never changes, prefix caching remains intact.
    4. **Sandbox bundled scripts:** Run any skill helper scripts inside an
       isolated container with read-only repo mounts and review skill changes in
       Git PRs.
---

## Beginner

**Agent Skills** are modular, reusable packages of domain instructions, checklists, reference files, and optional helper scripts that an agent loads on demand when a task matches that domain. Instead of cramming every company playbook into one massive system prompt, you organize knowledge into focused skills that are fetched only when needed.

**Analogy:** A hospital emergency doctor does not memorize every rare surgical manual word-for-word before walking into work. They keep a quick mental index of specialties and pull the exact procedure binder off the shelf only when a matching case arrives.

```mermaid
flowchart TD
  Base["Static Prompt: Skill Index (~500 tokens)"] --> Turn["User asks for SQL migration review"]
  Turn --> Match["Agent calls load_skill('sql-migrations')"]
  Match --> Skill["Skill Package: SKILL.md + lint script + checklist"]
  Skill --> Exec["Agent follows SOP and runs helper script"]
  Exec --> Reply["Accurate, domain-compliant review"]
```

### When to use Agent Skills
- **Many distinct workflows:** Coding, DevOps, finance, or support agents that handle 5–30+ specialized procedures.
- **Reusable team standards:** Encoding your team's exact SQL naming conventions, PR review rubric, or incident template once in Git so every agent run follows it.
- **Bundled deterministic helpers:** Pairing markdown instructions with small Python/bash scripts so the agent runs verified checks instead of improvising.

### When not to use Agent Skills
- **Single-purpose bots:** If your agent only does one job, a clean, concise system prompt is simpler.
- **Live, frequently changing data:** Use RAG or database tools for live inventory or docs; use skills for stable *procedures* and *how-to* knowledge.

## Intermediate

Agent Skills implement **progressive disclosure** for context engineering (`context-engineering`). They trade **one extra tool call (or router step) to load a skill** for **leaner prompts, higher instruction compliance, and clean modularity**.

### Trade-offs and failure modes
- **Prefix cache invalidation if mutated in-place:** Never splice a loaded skill into the top of the system prompt mid-session; that breaks KV prefix caching (`cache-friendly-prompt-order`). Load the skill as a tool-call result or appended message so the leading prefix stays identical across turns.
- **Poor trigger descriptions:** If two skills have vague descriptions ("helps with data" vs. "helps with analytics"), the agent loads the wrong skill or fails to load either. Write crisp, mutually exclusive trigger criteria.
- **Skill bloat:** Stuffing 10,000 tokens of reference docs inside `SKILL.md` recreates context bloat. Keep `SKILL.md` concise and link to smaller sub-files loaded only if needed.
- **Untrusted skill execution:** Third-party skills containing prompt instructions and runnable scripts are a prime vector for prompt injection and code execution if not pinned and sandboxed.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Skill index entry size | `15–40` tokens per skill | Keeps static base prompt compact |
| `SKILL.md` body size | `300–1,500` tokens | Balances thorough SOPs against context budget |
| Max skills loaded per turn | `1–3` | Prevents agent from loading half the library at once |
| Script execution environment | Sandboxed container | Isolates helper scripts from host secrets |

### Common mistakes
- **Duplicating tool schemas inside `SKILL.md`:** Let tool definitions handle parameter schemas; use `SKILL.md` for workflow order, gotchas, and domain rules.
- **Skipping versioning:** Store skills in Git and pin versions in production so a teammate's edit does not silently break an automated pipeline.

## Worked Example

This Python snippet shows a lightweight skill registry using progressive disclosure: only the index goes into the system prompt, and `load_skill` returns the full `SKILL.md` as a tool message to preserve prefix caching.

```python
from pathlib import Path

SKILLS_DIR = Path("skills")

SKILL_INDEX = {
    "sql-migrations": "Review or author backward-compatible PostgreSQL migrations.",
    "incident-postmortem": "Draft blameless postmortems from timeline and metrics.",
}


def build_system_prompt() -> str:
    index_lines = "\n".join(f"- {name}: {desc}" for name, desc in SKILL_INDEX.items())
    return (
        "You are an engineering assistant. Before starting a specialized task, "
        "call `load_skill(name)` to read the team's required procedure.\n\n"
        f"Available skills:\n{index_lines}"
    )


def load_skill(name: str) -> str:
    if name not in SKILL_INDEX:
        return f"Unknown skill '{name}'. Valid options: {list(SKILL_INDEX)}"
    skill_path = (SKILLS_DIR / name / "SKILL.md").resolve()
    if not skill_path.is_relative_to(SKILLS_DIR.resolve()):
        raise ValueError("Invalid skill path")
    return skill_path.read_text(encoding="utf-8")
```
