---
slug: human-in-the-loop
number: 208
title: Human in the Loop
track: ai-agents
summary: >-
  Pausing agent execution for explicit human approval before high-impact side
  effects.
prerequisites:
  - state-and-checkpoints
  - tool-execution-workflows
related:
  - human-approval-for-actions
  - langgraph
  - authorization-for-agents
quiz:
  beginner:
    - question: What is Human-in-the-Loop (HITL) in an AI agent system?
      options:
        - Running the agent without any tools
        - Replacing the LLM entirely with human customer support agents
        - >-
          Pausing the agent before sensitive actions so a person can approve,
          edit, or reject the proposed step
        - Training a model only on human-written poetry
      answer: 2
      explanation: >-
        HITL puts a human checkpoint in front of high-impact or irreversible
        actions (like payments, deletions, or external emails) while letting the
        agent automate the research and drafting.
    - question: >-
        Why shouldn't an approval pause simply hold an HTTP request open with
        `time.sleep()`?
      options:
        - Checkpoints only work if the browser stays open
        - Python does not have a `sleep` function
        - HTTP responses cannot return JSON after a pause
        - >-
          Humans may take minutes or hours to respond, which would exhaust
          server workers and time out HTTP connections
      answer: 3
      explanation: >-
        Durable HITL saves a checkpoint, returns a `pending_approval` status to
        the client, and frees the worker until the human submits a decision.
    - question: Which actions typically require human approval?
      options:
        - >-
          Irreversible writes, financial transfers, production deployments, or
          external communications
        - Read-only `GET` searches in public docs
        - Counting tokens in a prompt
        - Formatting a date string
      answer: 0
      explanation: >-
        Gate actions with high blast radius or irreversible side effects; keep
        low-risk read lookups automatic so users are not fatigued.
  intermediate:
    - question: 'What is "approval fatigue," and how does it undermine HITL security?'
      options:
        - Approving actions uses 100% of GPU memory
        - >-
          Asking humans to approve every trivial read action trains them to
          click "Approve" blindly without reading critical requests
        - Humans forget how to type JSON
        - Approval dialogs disable HTTPS
      answer: 1
      explanation: >-
        If users are bombarded with low-stakes confirmations, they rubber-stamp
        everything. Reserve HITL interrupts for high-risk mutations and show
        concise, diff-style summaries of what will happen.
    - question: >-
        When an agent resumes after human approval, why must the backend verify
        the approver's identity and role?
      options:
        - To skip database transactions
        - To make the LLM's temperature zero
        - >-
          To ensure an unauthorized user cannot approve their own privileged
          action or spoof another user's pending thread
        - To delete the audit log
      answer: 2
      explanation: >-
        The resume endpoint is a privileged API: it must verify authentication,
        authorization (e.g., manager role for refunds over $500), and that the
        approved payload matches what was proposed.
    - question: >-
        Besides binary Approve/Reject, what third HITL option makes agents much
        more useful in practice?
      options:
        - Retrying the exact same unedited call 10 times
        - Rebooting the database server
        - Deleting the user's account
        - >-
          Edit/modify parameters (or provide feedback text) before resuming
          execution
      answer: 3
      explanation: >-
        Letting a human tweak a draft email recipient, refund amount, or SQL
        filter before resuming turns HITL from a blunt blocker into a fast
        collaborative workflow.
scenario:
  prompt: >
    Your team added an AI assistant that triages customer tickets, looks up
    order history, and issues refunds or sends apology emails.

    Initially, the team required human confirmation for *every* tool
    call—including `get_order` and `search_kb`.

    Support agents complained about clicking "Approve" 6 times per ticket and
    started approving everything without reading, leading to an accidental
    $1,200 refund.


    Redesign the HITL policy and UX to fix both fatigue and safety.
  hints:
    - >-
      Classify tools by risk tier (auto-run reads vs. thresholded/irreversible
      writes).
    - >-
      Show clear action previews and enforce expiration/role checks on
      approvals.
  answer: >
    1. **Risk-tiered gating:** Auto-execute read-only tools (`get_order`,
    `search_kb`, `draft_email`) with no prompt. Require HITL approval only for
    external/irreversible side effects (`send_email`, `issue_refund`), or tiered
    rules (e.g., auto-approve refunds `<= $25`, agent approval `$25–$250`,
    manager approval `> $250`).

    2. **Clear action preview & editability:** Display a structured card showing
    exact impact (`Customer`, `Order ID`, `Refund Amount: $1,200`, `Reason`) and
    let the human edit the amount or reject with feedback.

    3. **Durable checkpoint & auth:** Persist the proposed tool call in a
    checkpoint, expire stale approvals after a TTL (e.g., 24 hours), verify the
    approver's role on the resume endpoint, and log `(approver_id, timestamp,
    decision)` for audit.
---

## Beginner

**Human-in-the-loop (HITL)** is a design pattern where an AI agent pauses before executing a high-impact action and asks a person to approve, edit, or reject it. Instead of choosing between "fully manual" and "fully autonomous," HITL lets the agent do the slow research and drafting while keeping humans in control of irreversible decisions.

**Analogy:** Modern airplane autopilot handles cruising and route adjustments automatically, but the pilot must explicitly confirm major runway changes or emergency overrides before the plane commits to them.

```mermaid
flowchart TD
  Agent["Agent proposes tool_call"] --> Risk{"High-impact or irreversible?"}
  Risk -- "No (read-only)" --> Run["Execute automatically"]
  Risk -- "Yes (write / send)" --> Save["Save checkpoint & pause"]
  Save --> UI["Show preview card to human"]
  UI --> Decision{"Approve, Edit, or Reject?"}
  Decision -- "Approve / Edit" --> Resume["Resume checkpoint & execute"]
  Decision -- "Reject" --> Feedback["Return rejection reason to agent"]
```

### When to use HITL
- **Financial or destructive actions:** Issuing refunds, deleting records, modifying production configs, or running database migrations.
- **External communications:** Sending emails, posting to public channels, or filing external tickets on a user's behalf.

### When to skip HITL
- **Low-risk read operations:** Searching docs, reading metrics, or drafting text that is only shown to the user in chat.

## Intermediate

Effective HITL is an **asynchronous checkpoint-and-resume architecture**, not a synchronous prompt. Because humans may respond in 10 seconds or 10 hours, the system must persist state cleanly and enforce strict authorization when resuming.

### Trade-offs and failure modes
- **Safety vs. approval fatigue:** Gating too many trivial actions trains reviewers to rubber-stamp approvals without reading. Tiered policies (auto-allow reads, threshold small actions, gate high-risk writes) keep human attention sharp where it matters.
- **Stale approvals:** If an approval sits in a queue for 12 hours while underlying inventory or account balances change, executing the stale plan blindly can cause errors. Attach a TTL and re-validate preconditions on resume.
- **Payload tampering:** Never trust the client to send back arbitrary modified tool arguments without re-validating schema, bounds, and user permissions.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Auto-approve threshold | Reads + low-value writes | Eliminates unnecessary prompts and approval fatigue |
| Approval TTL | `15 min – 24 hours` | Expires stale pending actions before world state drifts |
| Resume options | `Approve`, `Edit`, `Reject + note` | Lets humans steer the agent without restarting from scratch |
| Audit fields | `approver_id`, `diff`, `timestamp` | Provides compliance traceability for every executed action |

### Common mistakes
- **Holding worker threads open while waiting:** Always checkpoint and return `pending_approval` immediately.
- **Showing raw JSON to non-technical approvers:** Render a clean summary of *who, what, and how much* is affected.
- **No role check on the resume endpoint:** Any authenticated user could otherwise approve their own restricted action.

## Worked Example

This example shows a two-endpoint HITL flow using a checkpointed state store: the agent pauses when encountering a gated tool, and a separate `/approve` endpoint verifies role permissions before resuming.

```python
from datetime import datetime, timedelta, timezone
from pydantic import BaseModel

GATED_TOOLS = {"issue_refund", "send_customer_email"}

class PendingApproval(BaseModel):
    thread_id: str
    tool_name: str
    arguments: dict
    expires_at: datetime
    required_role: str

async def run_until_complete_or_pause(thread_id: str, state: dict) -> dict:
    call = await next_agent_tool_call(state)
    if call and call.name in GATED_TOOLS:
        required_role = "manager" if call.arguments.get("amount", 0) > 250 else "support_agent"
        approval = PendingApproval(
            thread_id=thread_id,
            tool_name=call.name,
            arguments=call.arguments,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=4),
            required_role=required_role,
        )
        await checkpoint_store.save_paused(thread_id, state=state, pending=approval)
        return {"status": "pending_approval", "proposal": approval.model_dump()}

    return {"status": "completed", "reply": await finish_turn(state, call)}

async def resume_with_decision(thread_id: str, actor_role: str, approved: bool, feedback: str = "") -> dict:
    saved = await checkpoint_store.load_paused(thread_id)
    if datetime.now(timezone.utc) > saved.pending.expires_at:
        return {"error": "Approval expired; please re-run the request."}
    if actor_role not in {saved.pending.required_role, "admin"}:
        return {"error": "Forbidden: insufficient role to approve this action."}

    if approved:
        result = await execute_tool(saved.pending.tool_name, saved.pending.arguments)
    else:
        result = f"Action rejected by reviewer: {feedback or 'No reason given.'}"

    saved.state["messages"].append({"role": "tool", "content": result})
    return await run_until_complete_or_pause(thread_id, saved.state)
```
