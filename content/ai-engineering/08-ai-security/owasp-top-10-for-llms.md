---
slug: owasp-top-10-for-llms
number: 297
title: OWASP Top 10 for LLMs
track: ai-security
summary: >-
  Industry taxonomy of critical LLM application risks from prompt injection to
  unbounded consumption.
prerequisites:
  - prompt-injection
related:
  - output-validation
  - data-poisoning
  - least-privilege-tools
  - red-teaming
quiz:
  beginner:
    - question: >-
        Which risk sits at #1 (LLM01) in the OWASP Top 10 for LLM Applications
        2025?
      options:
        - Prompt Injection
        - Unbounded Consumption
        - Misinformation
        - Supply Chain
      answer: 0
      explanation: >-
        LLM01:2025 is Prompt Injection, covering both direct user overrides and
        indirect instructions embedded in retrieved external content.
    - question: What does "Improper Output Handling" (LLM05) warn engineers about?
      options:
        - Generating responses slower than 10 tokens per second
        - >-
          Passing unvalidated LLM outputs directly into browsers, SQL engines,
          shells, or downstream APIs
        - Using temperature 0.0 in production
        - Caching static CSS files on a CDN
      answer: 1
      explanation: >-
        Treating LLM output as trusted code or markup can lead to XSS, SQL
        injection, command execution, or SSRF in downstream components.
    - question: What does "Excessive Agency" (LLM06) describe?
      options:
        - Using a model with more than 7 billion parameters
        - Paying too much for cloud load balancers
        - >-
          Granting an LLM-based agent overly broad tools, permissions, or
          autonomy without human gates
        - Writing long system prompts
      answer: 2
      explanation: >-
        Excessive Agency occurs when an agent has unnecessary functions,
        excessive permissions (read/write/delete), or can execute impactful
        actions without approval.
  intermediate:
    - question: >-
        In OWASP LLM Top 10 (2025), what does "Unbounded Consumption" (LLM10)
        cover beyond classic network DoS?
      options:
        - Expired TLS certificates
        - Only SYN-flood packets on port 443
        - Missing SQL foreign-key indexes
        - >-
          Denial of Wallet (runaway token/API spend), context-window flooding,
          and model extraction via high-volume querying
      answer: 3
      explanation: >-
        Unbounded Consumption highlights AI-specific resource abuse: expensive
        reasoning/agent loops, giant prompts spiking GPU cost, and automated
        scraping of model behavior.
    - question: >-
        How does "Vector and Embedding Weaknesses" (LLM08:2025) affect RAG
        applications?
      options:
        - >-
          Missing tenant/ACL isolation, data poisoning in vector stores, and
          inversion risks in shared embeddings
        - Vectors having floating-point precision
        - Using cosine similarity instead of dot product
        - Storing embeddings in PostgreSQL
      answer: 0
      explanation: >-
        LLM08:2025 focuses on RAG-specific flaws such as cross-tenant retrieval
        leaks, poisoned documents injected into vector indexes, and weak access
        controls.
    - question: Why is the OWASP LLM Top 10 useful during system design reviews?
      options:
        - It replaces all unit tests and penetration tests
        - >-
          It gives teams a shared threat-modeling checklist covering prompts,
          RAG data, supply chain, tools, outputs, and cost bounds
        - It automatically blocks prompt injection at the firewall
        - It certifies models for medical use
      answer: 1
      explanation: >-
        Using the OWASP taxonomy as a design-review checklist ensures teams
        don't focus solely on prompt wording while ignoring output handling, RAG
        ACLs, and tool permissions.
scenario:
  prompt: |
    Before launching a new internal RAG + agent assistant, your security team
    asks for a threat model mapped to the OWASP Top 10 for LLM Applications
    (2025). Your app:
    - Fetches external vendor PDFs into a shared vector DB
    - Sends prompts to a third-party API
    - Lets the agent run Python code and send Slack messages
    - Renders Markdown replies in a web dashboard

    Map at least 5 concrete OWASP LLM Top 10 risks to specific mitigations for
    this architecture.
  hints:
    - >-
      Match each app capability (PDFs, shared vector DB, Python/Slack tools,
      Markdown UI, external API) to an OWASP LLM category.
    - Keep mitigations concrete and engineering-focused.
  answer: |
    1. **LLM01 Prompt Injection (Indirect):** Vendor PDFs may contain hidden
       instructions. *Mitigation:* Sanitize PDFs at ingestion, wrap retrieved
       text as untrusted data, and isolate tool execution.
    2. **LLM02 Sensitive Information Disclosure:** Private internal docs or PII
       may leak to the third-party API or other users. *Mitigation:* Redact PII
       before egress and enforce Zero Data Retention (ZDR).
    3. **LLM05 Improper Output Handling:** Web dashboard renders model
       Markdown. *Mitigation:* Disable raw HTML, sanitize Markdown, and block
       unapproved external image URLs to prevent XSS/exfiltration.
    4. **LLM06 Excessive Agency:** Agent can run Python and post to Slack.
       *Mitigation:* Run Python in an ephemeral network-restricted sandbox,
       scope Slack tool to approved channels, and require human approval before
       posting.
    5. **LLM08 Vector and Embedding Weaknesses:** Shared vector DB across
       departments. *Mitigation:* Enforce mandatory `tenant_id` / `acl_principals`
       pre-filtering at query time.
    6. **LLM10 Unbounded Consumption:** Runaway agent loops or huge PDFs.
       *Mitigation:* Enforce per-user rate limits, max turns, token budgets, and
       hard timeouts.
verifiedAt: "2026-12-02"
sources:
  - title: "OWASP Top 10 for Large Language Model Applications (2025)"
    org: "OWASP"
    url: "https://genai.owasp.org/llm-top-10/"
    type: "standard"
    verifiedAt: "2026-12-02"
  - title: "NIST AI Risk Management Framework & Generative AI Profile (AI 600-1)"
    org: "NIST"
    url: "https://airc.nist.gov/"
    type: "standard"
    verifiedAt: "2026-12-02"
---

## Beginner

The **OWASP Top 10 for LLM Applications** is a widely adopted, vendor-neutral checklist of the most critical security risks in AI systems. Just as the classic OWASP Top 10 helped web developers systematically prevent SQL injection and XSS, the LLM Top 10 gives AI engineers a common vocabulary for threat modeling prompts, RAG pipelines, models, and agents.

**Analogy:** Before a new commercial building opens, inspectors walk through a standardized fire-and-safety checklist—exits, sprinklers, wiring, load limits—so no critical hazard gets overlooked because everyone only focused on the front door lock.

```mermaid
flowchart TD
  In["LLM01: Prompt Injection"] --> App["LLM Application"]
  Data["LLM04 & LLM08: Data Poisoning / RAG ACLs"] --> App
  Supply["LLM03: Supply Chain (Models, MCP, Plugins)"] --> App
  App --> Agency["LLM06: Excessive Agency (Tools)"]
  App --> Out["LLM05: Improper Output Handling"]
  App --> Leak["LLM02: Sensitive Info Disclosure"]
  App --> Cost["LLM10: Unbounded Consumption"]
```

### OWASP Top 10 for LLM Applications (2025) at a glance
- **LLM01 Prompt Injection:** Direct or indirect instructions hijacking model behavior.
- **LLM02 Sensitive Information Disclosure:** Leaking PII, secrets, or proprietary data via outputs or caches.
- **LLM03 Supply Chain:** Compromised third-party models, LoRA adapters, datasets, or MCP servers.
- **LLM04 Data and Model Poisoning:** Corrupted training, fine-tuning, or RAG corpora.
- **LLM05 Improper Output Handling:** Passing unvalidated model output into browsers (XSS), SQL, or shells.
- **LLM06 Excessive Agency:** Over-privileged tools and missing human approval gates.
- **LLM07 System Prompt Leakage:** Exposing sensitive instructions or embedded rules from prompts.
- **LLM08 Vector and Embedding Weaknesses:** Missing RAG ACLs, cross-tenant leaks, or poisoned chunks.
- **LLM09 Misinformation:** Hallucinations or fabricated citations causing downstream harm.
- **LLM10 Unbounded Consumption:** Token/cost exhaustion ("Denial of Wallet") and runaway loops.

## Intermediate

Threat modeling with the OWASP LLM Top 10 shifts teams away from "prompt-only" thinking toward **system-level controls** across ingestion, retrieval, inference, tools, and UI rendering.

### Trade-offs and failure modes
- **Security vs. capability:** Eliminating *Excessive Agency* (LLM06) by restricting tools and requiring approvals trades away some autonomous speed in exchange for safety.
- **Cost of full coverage:** Addressing all 10 categories requires engineering effort across multiple layers (guardrails, sandboxes, RAG ACLs, budgets, CI red-teaming), so prioritize based on whether your app is read-only chat, RAG over private data, or a tool-executing agent.
- **Supply chain blind spots (LLM03):** Pulling unverified Hugging Face weights (`pickle` serialization risks) or unvetted MCP servers introduces classic code-execution risks alongside AI-specific risks.

### Threat-to-control mapping

| OWASP Risk | Primary Engineering Control | Verification Method |
| --- | --- | --- |
| LLM01 Prompt Injection | Role separation + tool AuthZ + guardrails | Adversarial red-team evals |
| LLM02 Info Disclosure | PII redaction + ZDR + scoped caches | Output secret scanning |
| LLM05 Output Handling | Strict Pydantic schemas + Markdown sanitization | XSS / SQLi fuzz tests |
| LLM06 Excessive Agency | Least-privilege tools + HITL + sandboxing | Tool-policy unit tests |
| LLM10 Unbounded Consumption | Token budgets + max turns + rate limits | Load & loop-cap tests |

### Common mistakes
- **Treating OWASP as a compliance checkbox:** Simply naming the categories without building automated CI tests leaves gaps as prompts and tools evolve.
- **Ignoring LLM05 (Output Handling):** Teams secure the LLM prompt but still pass raw model SQL or HTML straight into `execute()` or `innerHTML`.
- **Putting secrets in system prompts (LLM07):** Never store credentials or sole-source business logic inside prompt text.

## Worked Example

Below is a compact Python design-review gate that enforces multiple OWASP LLM controls—input bounds (LLM10), schema validation (LLM05), tool allowlisting (LLM06), and secret scanning (LLM02)—in one request wrapper.

```python
# VULNERABLE: no length cap, no output schema, arbitrary tool dispatch
def handle_agent_vulnerable(user_input: str, llm, tools: dict):
    resp = llm.invoke(user_input)  # LLM10: unbounded input/output
    if resp.get("tool"):
        return tools[resp["tool"]](**resp["args"])  # LLM06: unrestricted tool call
    return resp["text"]  # LLM05/LLM02: unvalidated output


# DEFENSIVE: enforces OWASP LLM10, LLM06, LLM05, and LLM02 boundaries
import re
from pydantic import BaseModel, Field

SECRET_RE = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})")
ALLOWED_READ_TOOLS = {"get_order_status", "search_kb"}

class AgentDecision(BaseModel):
    reply: str = Field(max_length=2000)
    tool_name: str | None = None
    tool_args: dict = Field(default_factory=dict)

def handle_agent_secure(user_input: str, llm, tools: dict) -> str:
    if len(user_input) > 4000:  # LLM10: bound input consumption
        raise ValueError("Input exceeds character budget")

    raw = llm.invoke(user_input, max_tokens=600)
    decision = AgentDecision.model_validate(raw)  # LLM05: strict output schema

    if decision.tool_name:
        if decision.tool_name not in ALLOWED_READ_TOOLS:  # LLM06: tool allowlist
            raise PermissionError(f"Tool {decision.tool_name} requires approval")
        return str(tools[decision.tool_name](**decision.tool_args))

    if SECRET_RE.search(decision.reply):  # LLM02: prevent secret disclosure
        return "Response blocked due to sensitive data policy."
    return decision.reply
```
