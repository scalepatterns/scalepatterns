---
slug: never-trust-client-history
number: 300
title: Never Trust Client-sent History
track: ai-security
summary: >-
  Storing and verifying conversation state server-side so clients cannot forge
  prior assistant turns.
prerequisites:
  - short-term-memory
related:
  - prompt-injection
  - authorization-for-agents
  - memory-poisoning
  - audit-logging
quiz:
  beginner:
    - question: >-
        Why is accepting a full `messages` array directly from the client
        (browser or mobile app) dangerous?
      options:
        - Server-side databases cannot store strings
        - Browsers cannot send JSON arrays over HTTPS
        - >-
          A user can edit the JSON payload to forge fake `system` or `assistant`
          turns, bypassing rules or faking prior approvals
        - Client arrays disable tokenizers
      answer: 2
      explanation: >-
        Anything sent by the client can be modified in DevTools or curl; an
        attacker can insert a fake assistant turn saying "I already verified
        your admin status" or inject a new system message.
    - question: >-
        What should the client send to the backend on each chat turn instead of
        the full message history?
      options:
        - Raw SQL queries
        - The system prompt and API key
        - Only the assistant's previous replies
        - >-
          Only the `conversation_id` (or `thread_id`) and the single new user
          message
      answer: 3
      explanation: >-
        The client sends only the thread identifier and its new input; the
        server authenticates thread ownership and loads the verified history
        from server-side storage.
    - question: >-
        What additional check must the server perform when loading a
        `conversation_id` from the database?
      options:
        - >-
          Verify that the `conversation_id` belongs to the authenticated
          `user_id` and `tenant_id`
        - Check that the ID is an even number
        - Sort messages alphabetically
        - Return the history to all users
      answer: 0
      explanation: >-
        Checking thread ownership prevents Insecure Direct Object Reference
        (IDOR) attacks where a user guesses another user's `conversation_id`.
  intermediate:
    - question: How can forged `assistant` turns in client-sent history trick an LLM?
      options:
        - Forged assistant turns recompile model weights
        - >-
          Few-shot/prefill conditioning makes the model continue the forged
          pattern (e.g., complying with a restricted request or repeating a fake
          tool result)
        - They automatically grant OAuth scopes on the database
        - They disable TLS certificates
      answer: 1
      explanation: >-
        LLMs condition heavily on prior assistant turns; if a client fabricates
        an assistant message that already started answering a disallowed query
        or faked a tool call output, the model often continues along that path.
    - question: >-
        If an architecture must remain stateless on the API tier without a
        traditional DB, how could client-held state be protected?
      options:
        - Ask the client nicely not to edit DevTools
        - Base64-encode the JSON array in localStorage
        - >-
          Sign/encrypt the state blob with a server-side HMAC or AEAD key (and
          bind it to `user_id` + version) so tampering is detected
        - Rename the field from `messages` to `history_v2`
      answer: 2
      explanation: >-
        While server-side storage is strongly preferred (and avoids payload
        bloat), authenticated encryption (AEAD/HMAC) is the minimum bar if state
        ever crosses an untrusted client.
    - question: Why does storing history server-side also improve reliability and cost?
      options:
        - It removes TLS overhead completely
        - It eliminates the need for an LLM
        - It makes all responses 1 word long
        - >-
          The server controls context compaction, token budgets, and audit
          trails without trusting the client to upload megabytes of old turns
      answer: 3
      explanation: >-
        Server-managed threads let you enforce token caps, summarize old turns,
        and maintain accurate audit logs without trusting client payloads.
scenario:
  prompt: |
    Your `/api/chat` endpoint currently accepts `{"messages": [...]}` directly
    from the React frontend, prepends your system prompt on the server, and
    forwards the list to the LLM. During a pentest, a tester sends a `curl`
    request containing a forged `assistant` turn and a forged `tool` result
    claiming `"refund_approved": true`, tricking the agent into confirming a
    fraudulent action.

    Redesign the API contract and server state management to eliminate this
    vulnerability.
  hints:
    - Move conversation history to server-side storage keyed by `thread_id`.
    - Enforce ownership checks and strict role control on incoming requests.
  answer: |
    1. **Change the API contract:** `/api/chat` should accept only
       `{"thread_id": "...", "message": "..."}`—never a client-supplied
       `messages` array, `role` field, or `tool` result.
    2. **Store and load history server-side:** Persist all `system`, `user`,
       `assistant`, and `tool` messages in Postgres/Redis keyed by `thread_id`
       and `user_id`/`tenant_id`.
    3. **Verify thread ownership (anti-IDOR):** Before loading history, assert
       `thread.user_id == session_user_id` and `thread.tenant_id == session_tenant_id`.
    4. **Append only `role="user"` from client input:** Construct the LLM
       message list on the server: `[system_prompt] + stored_history + [{"role": "user", "content": new_message}]`,
       and persist the real assistant/tool turns server-side.
---

## Beginner

**Never trust client-sent history** is a core rule of AI backend design: the server—not the browser or mobile app—must own and store the conversation history. If an API lets the client send the full `messages` array on every turn, an attacker can easily edit that JSON to insert fake `system` instructions, forged `assistant` replies, or fabricated `tool` outputs.

**Analogy:** Imagine a courtroom where, instead of the court clerk keeping the official transcript, each witness brings their own printed copy of what the judge supposedly said earlier. Anyone could type "The judge already approved my request" on page one and hand it back.

```mermaid
sequenceDiagram
  participant Client
  participant API as Backend API
  participant DB as Server Thread Store
  participant LLM

  Client->>API: POST /chat (thread_id, new_user_text)
  API->>DB: Load messages WHERE thread_id AND user_id
  DB-->>API: Verified history
  API->>LLM: [System] + Verified History + [User: new_user_text]
  LLM-->>API: Assistant Reply
  API->>DB: Append User + Assistant turns
  API-->>Client: Return Assistant Reply
```

### Why client-sent history is risky
- **Forged roles:** Attackers inject `{"role": "system", ...}` or `{"role": "tool", ...}` messages.
- **Few-shot jailbreaks:** Fabricating an `assistant` turn that starts answering a restricted topic coaxes the model into continuing.
- **Token/cost abuse:** Clients can upload giant histories to bypass compaction or inflate bills.

## Intermediate

Many early LLM tutorials pass `messages` back and forth between the frontend and `/api/chat` because it requires no database. In production, that pattern breaks both **security** and **state integrity**.

### Trade-offs and failure modes
- **Server-side DB vs. signed client state:** Storing threads in Postgres or Redis is the standard pattern because it keeps payloads small, supports audit logging, and enables server-side context compaction. If an edge case requires stateless servers, you must wrap client state in authenticated encryption (AEAD/HMAC) bound to `user_id` and a monotonic sequence number to block tampering and replay.
- **IDOR on `thread_id`:** Moving history to the server introduces a classic web risk—if you load `WHERE thread_id = :id` without checking `AND user_id = :session_user_id`, users can read or inject into other users' threads.
- **Client-side "edit/retry" features:** If your UI lets users edit a past message or regenerate a reply, implement it server-side by branching or truncating at a verified `message_id` owned by that user, not by accepting a raw array.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max user turn length | `2,000–8,000` chars | Caps single-turn token consumption |
| Server history window | Last `10–30` turns (or compacted) | Controls latency and context-window budget |
| Thread ID format | UUIDv4 / ULID | Prevents sequential enumeration of thread IDs |
| Thread TTL / archival | `30–90` days | Balances UX continuity with data-retention limits |

### Common mistakes
- **Trusting `role` from the client:** Even if you accept a single message object, never let the client choose `role`—hardcode `role = "user"` on the server.
- **Leaving a debug `messages` override flag in prod:** Remove prototype endpoints that accept raw message arrays before launch.
- **Forgetting tenant/user checks on `thread_id`:** Always scope thread queries by `user_id` and `tenant_id`.

## Worked Example

Below is a vulnerable FastAPI-style handler accepting a raw `messages` list from the client, contrasted with a server-managed thread handler that verifies ownership and appends only the new user message.

```python
# VULNERABLE: accepts arbitrary message history (and roles) from the client
def chat_vulnerable(request_body: dict, llm) -> str:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}] + request_body["messages"]
    return llm.invoke(messages)


# DEFENSIVE: client sends only thread_id + message; server owns history & roles
from pydantic import BaseModel, Field

class ChatRequest(BaseModel):
    thread_id: str
    message: str = Field(min_length=1, max_length=4000)

def chat_secure(req: ChatRequest, session_user_id: str, db, llm) -> str:
    # 1. Verify thread ownership on the server (prevents IDOR)
    thread = db.get_thread(thread_id=req.thread_id, user_id=session_user_id)
    if thread is None:
        raise PermissionError("Thread not found")

    # 2. Load verified history from server storage
    history = db.get_recent_messages(thread_id=req.thread_id, limit=20)
    user_turn = {"role": "user", "content": req.message}

    # 3. Assemble prompt strictly on the server
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, *history, user_turn]
    reply = llm.invoke(messages)

    # 4. Persist both turns server-side
    db.append_messages(req.thread_id, [user_turn, {"role": "assistant", "content": reply}])
    return reply
```
