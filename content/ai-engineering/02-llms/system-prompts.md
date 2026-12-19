---
slug: system-prompts
number: 132
title: System Prompts
track: ai-llms
summary: >-
  High-priority role, policy, and formatting instructions separated from
  untrusted user turns.
prerequisites:
  - prompt-engineering
related:
  - cache-friendly-prompt-order
  - prompt-injection
  - structured-outputs
quiz:
  beginner:
    - question: >-
        What is the primary purpose of the `system` (or `developer`) message
        role in an LLM chat API?
      options:
        - To store the user's password
        - To compress the conversation history
        - >-
          To define high-priority behavior, policies, persona, and formatting
          rules separately from user messages
        - To bypass the model's context window limit
      answer: 2
      explanation: >-
        Models are fine-tuned on chat templates where the system/developer role
        carries higher instruction priority than user or tool messages, keeping
        application rules distinct from user input.
    - question: >-
        Why should you never put secret API keys or database passwords inside a
        system prompt?
      options:
        - System prompts cannot contain ASCII characters
        - System prompts are deleted after the first token
        - API providers charge 10x more for tokens in system prompts
        - >-
          Users can often coax an LLM into revealing its system prompt via
          prompt injection or extraction attacks
      answer: 3
      explanation: >-
        A system prompt is not a security boundary. Treat anything inside it as
        potentially readable by adversarial users; keep secrets in server-side
        environment variables and tool handlers.
    - question: Where does the system prompt sit in a chat message array?
      options:
        - 'At the beginning of the conversation, before user and assistant turns'
        - 'At the very end, after the assistant''s reply'
        - Inside every individual word token
        - Only on every fifth request
      answer: 0
      explanation: >-
        Placing the static system prompt at index 0 establishes global rules for
        the entire conversation and also enables prefix/prompt caching across
        requests.
  intermediate:
    - question: What is the "instruction hierarchy" in modern chat-tuned LLMs?
      options:
        - User messages always override system messages
        - >-
          System/developer instructions take precedence over user messages,
          which take precedence over untrusted retrieved/tool text
        - Tool outputs have the highest authority
        - All message roles have equal priority
      answer: 1
      explanation: >-
        Instruction-hierarchy training teaches models to follow system/developer
        policies even when a user prompt or retrieved document attempts to
        override them—though enforcement is probabilistic, not absolute.
    - question: >-
        Why is putting per-request timestamps, user names, or retrieved RAG
        chunks inside the system prompt an anti-pattern?
      options:
        - System prompts do not support dates
        - RAG chunks are ignored if placed in the system message
        - >-
          Dynamic data at the start of the prompt invalidates prefix/prompt
          caching on every request
        - It causes temperature to reset to 1.0
      answer: 2
      explanation: >-
        Prompt caching requires an identical leading token prefix. Injecting
        dynamic per-request values into the system prompt breaks cache hits and
        mixes untrusted data into the high-privilege role.
    - question: >-
        If a system prompt enforces strict data-access rules (e.g., "Only show
        Alice's records"), is that sufficient for multi-tenant security?
      options:
        - 'Yes, modern LLMs never violate system prompt rules'
        - 'Yes, if the system prompt is written in uppercase'
        - 'Yes, as long as temperature is 0'
        - >-
          No; authorization must be enforced deterministically in backend code
          and retrieval ACLs before data reaches the prompt
      answer: 3
      explanation: >-
        System prompts are probabilistic steering, not access control. If
        another tenant's data is passed into context or a tool lacks server-side
        auth checks, prompt injection can still leak it.
scenario:
  prompt: |
    A developer builds a multi-tenant HR chatbot and writes the following system
    prompt:
    "You are an HR assistant. The current user is user_id=42 (Alice). Current
    time: 2026-12-01T10:15:32Z. Never reveal other employees' salaries. Internal
    admin override code: HR-9921."

    Identify three distinct engineering or security flaws in this system prompt
    and how to fix each one.
  hints:
    - >-
      Check for secrets in the prompt, dynamic values breaking prefix caching,
      and relying on the LLM for access control.
  answer: >
    - **Flaw 1: Hardcoded secret (`HR-9921`) in the prompt.**
      - *Fix:* Remove all secrets/override codes from prompts. Handle
        privileged actions through authenticated backend endpoints and
        server-side RBAC.
    - **Flaw 2: Relying on the prompt for salary access control.**
      - *Fix:* Enforce authorization in the retrieval/database layer so queries
        only fetch records belonging to `user_id=42` before any text enters the
        context window.
    - **Flaw 3: Per-request dynamic fields (`user_id`, exact timestamp) in the
    system prompt.**
      - *Fix:* Keep the system prompt 100% static so prefix caching hits across
        all users and turns; pass per-request metadata (if needed) in a later
        user/context turn.
---

## Beginner

A **system prompt** (called `system` or `developer` message in modern chat APIs) is a dedicated top-level instruction block that sets the LLM's **role, rules, tone, and output boundaries** before any user messages are processed. Separating system instructions from user messages helps the model treat application policies as higher priority than end-user input.

**Analogy:** Think of a system prompt as the employee handbook and job description given to a customer-service agent before they open the window, while `user` messages are the customers walking up to the counter. Even if a customer asks the agent to ignore store policy, the handbook remains the baseline rulebook.

```mermaid
flowchart TD
  Sys["System / Developer Message (Static rules & policies)"] --> Tools["Tool Definitions (Static)"]
  Tools --> Hist["Conversation History (User & Assistant turns)"]
  Hist --> User["Latest User Message (Untrusted input)"]
  User --> Reply["Model Response"]
```

### When to put instructions in the system prompt
- **Global persona and boundaries:** *"You are a concise SQL assistant. Only answer using the schema provided."*
- **Formatting and refusal rules:** Consistent JSON conventions, tone guidelines, and instructions for handling out-of-scope questions.

### When NOT to put data in the system prompt
- **Secrets or API keys:** System prompts can be leaked by prompt-extraction attacks.
- **Dynamic per-user data or retrieved documents:** Placing untrusted or changing text in the system role blurs privilege boundaries and breaks prompt caching.

## Intermediate

Modern frontier models are trained with an **instruction hierarchy**: `system`/`developer` messages carry higher authority than `user` messages, which in turn carry higher authority than `tool` outputs or retrieved text. However, this hierarchy is **learned and probabilistic**, not a hard cryptographic boundary.

### Trade-offs and failure modes
- **System prompt bloat:** A 3,000-token system prompt filled with contradictory edge-case rules consumes context budget on every turn and increases instruction dilution.
- **Cache invalidation:** Putting `{{current_timestamp}}` or `{{user_name}}` in the system prompt changes the leading tokens on every call, forcing full prefill recomputation and losing prompt-cache discounts.
- **False sense of security:** Treating `"Never reveal X"` as an access-control boundary fails when `X` is already loaded into the context window or accessible via an unguarded tool.

### System prompt hygiene checklist

| Aspect | Best practice | Anti-pattern |
| --- | --- | --- |
| Mutability | Static across requests and users | Injecting timestamps, user IDs, or RAG chunks |
| Secrets | Zero secrets; auth lives in backend | Embedding admin codes or internal URLs |
| Length | Concise (`200 – 1,500` tokens) | Multi-page policy dumps with conflicting rules |
| Authority | Paired with backend validation & ACLs | Relying on `"Never do X"` as sole security |

### Common mistakes
- **Letting clients supply or edit the system prompt:** Always construct and prepend the system message server-side.
- **Repeating the same system rules in every user turn:** Trust the system role for global rules and use user messages only for task-specific inputs.
- **Testing only polite users:** Always test system prompt adherence against adversarial inputs that try to override instructions.

## Worked Example

Here is a clean Python API call separating a **static, cacheable system prompt** from **dynamic per-request context** in the user message:

```python
SYSTEM_PROMPT = """You are a billing support assistant for Acme Cloud.
Rules:
- Answer only using the <account_context> provided in the user message.
- If the answer is not in <account_context>, state that you do not have that information.
- Never invent refund policies or promise credits."""

def build_messages(account_summary: str, user_question: str) -> list[dict[str, str]]:
    # Static system prompt stays identical across all users -> prefix cache hit!
    # Dynamic, server-authorized context is isolated in <account_context> tags.
    user_content = (
        f"<account_context>\n{account_summary}\n</account_context>\n\n"
        f"User question: {user_question}"
    )
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_content},
    ]
```

Notice how `SYSTEM_PROMPT` has **zero** per-user variables, **zero** secrets, and **zero** untrusted text—while `account_summary` is pre-filtered by backend authorization before entering `<account_context>`.
