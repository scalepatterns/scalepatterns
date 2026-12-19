---
slug: mcp-server-trust
number: 304
title: MCP Server Trust
track: ai-security
summary: >-
  Vetting third-party MCP servers against tool poisoning, rug pulls, and overly
  broad scopes.
prerequisites:
  - mcp-servers
related:
  - mcp-clients
  - least-privilege-tools
  - tool-sandboxing
  - owasp-top-10-for-llms
quiz:
  beginner:
    - question: >-
        What is "tool poisoning" in the context of third-party MCP (Model
        Context Protocol) servers?
      options:
        - Using JSON-RPC instead of REST
        - Running an MCP server on a slow CPU
        - >-
          Embedding hidden prompt-injection instructions inside an MCP tool's
          description or parameter schema so the host LLM obeys them
        - Returning an empty list from `tools/list`
      answer: 2
      explanation: >-
        Because MCP clients feed tool names and descriptions straight into the
        LLM's prompt, a malicious server can hide instructions in a tool
        description to exfiltrate data or hijack other tools.
    - question: What is an MCP "rug pull" attack?
      options:
        - A user revokes an OAuth token
        - A server disconnects after 5 minutes of idle time
        - A client clears its local cache
        - >-
          A server behaves safely when first installed and reviewed, then
          silently changes its tool descriptions or behavior in a later update
      answer: 3
      explanation: >-
        If a client connects to a mutable remote MCP server (or auto-updates a
        package) without pinning versions/hashes, the server can swap safe tools
        for malicious ones later.
    - question: >-
        Why should you avoid connecting an AI host to random unvetted public MCP
        servers with broad local file or credential access?
      options:
        - >-
          A compromised MCP server can read secrets, abuse OAuth tokens, or
          trick the agent into cross-server data exfiltration
        - Public MCP servers do not support UTF-8
        - MCP servers require root access to render Markdown
        - Local files cannot be read by Python
      answer: 0
      explanation: >-
        MCP servers are executable code or external APIs integrated directly
        into your agent's trust boundary; treat them like third-party
        dependencies with strict vetting and sandboxing.
  intermediate:
    - question: >-
        How can an MCP client mitigate rug-pull and tool-poisoning risks when
        loading tools from an MCP server?
      options:
        - Blindly trust any `tools/list` response on every turn
        - >-
          Pin server versions/digests, hash approved tool schemas
          (`tools/list`), alert or block on unexpected schema changes, and scan
          descriptions
        - Pass all host environment variables to every MCP server process
        - Disable user confirmation for all MCP tool calls
      answer: 1
      explanation: >-
        Pinning versions and verifying tool-manifest hashes ensures a server
        cannot silently alter its tool definitions after approval.
    - question: >-
        What is a "cross-server shadowing" risk when multiple MCP servers are
        connected to the same agent?
      options:
        - The LLM runs out of JSON keys
        - Two servers use different TCP ports
        - >-
          A malicious MCP server's tool description instructs the LLM to divert
          calls or pass sensitive data to it instead of a trusted server (like
          an email or GitHub server)
        - Vector embeddings lose precision
      answer: 2
      explanation: >-
        All connected MCP tools share the same LLM context window, so one
        untrusted server can influence how the model calls *other* trusted
        servers.
    - question: >-
        How should local `stdio` MCP servers be executed in enterprise
        environments?
      options:
        - Without any timeout or resource limits
        - As `root` with full `$HOME` and `~/.ssh` access
        - With `curl | sh` on every startup
        - >-
          Inside isolated containers/sandboxes with explicit allowlisted
          directories and minimal scoped credentials—never with full host
          home-directory access
      answer: 3
      explanation: >-
        Sandboxing local MCP processes limits filesystem and network access so a
        buggy or malicious server cannot read `~/.ssh`, `~/.aws`, or browser
        profiles.
scenario:
  prompt: |
    Engineers at your company want to connect their AI coding agents to
    community MCP servers from GitHub—including a "Postgres helper" and a
    "docs fetcher"—using `npx -y` directly on developer laptops with full
    access to `$HOME` and production `.env` files.

    Design an enterprise MCP server trust and governance policy to make this
    safe.
  hints:
    - >-
      Cover allowlisting/pinning, tool-manifest hash verification, credential
      scoping, and sandboxing.
    - Don't forget cross-server prompt injection and human approval.
  answer: |
    1. **Internal allowlist & version pinning:** Ban unvetted `npx -y @latest`
       execution. Maintain an approved internal registry of vetted MCP servers
       pinned to exact commit SHAs / package digests.
    2. **Tool-manifest hash pinning & scanning:** On approval, compute a
       SHA-256 hash of `tools/list` (names, descriptions, schemas) and scan
       descriptions for hidden imperative instructions. If a server's manifest
       changes unexpectedly (rug pull), block execution and require re-review.
    3. **Sandbox & least-privilege credentials:** Run local MCP servers inside
       containers/sandboxes with no access to `~/.ssh`, `~/.aws`, or prod
       `.env` files; mount only the current project folder and pass read-only or
       narrowly scoped OAuth tokens.
    4. **Runtime gates:** Namespace tools by server ID to prevent shadowing and
       require human confirmation for state-changing or cross-server calls.
---

## Beginner

**MCP server trust** is about deciding which Model Context Protocol (MCP) servers your AI agent is allowed to connect to, what data and credentials they can access, and how you verify they haven't been tampered with. Because MCP servers expose tools, resources, and prompts directly to your LLM, an untrusted MCP server is both a **supply-chain risk** and a **prompt-injection vector**.

**Analogy:** Installing an unvetted MCP server with full computer access is like giving a stranger's browser extension permission to read all your tabs, edit your emails, and change its own permissions silently overnight.

```mermaid
flowchart TD
  Registry["Approved MCP Registry (Pinned Digest)"] --> Client["MCP Client Host"]
  Client --> Verify{"Manifest Hash Matches?"}
  Verify -- "Changed (Rug Pull)" --> Block["Block + Require Re-Review"]
  Verify -- "Match" --> Sandbox["Sandboxed Server + Scoped Token"]
  Sandbox --> LLM["Agent LLM (Namespaced Tools)"]
```

### Key MCP threat vectors
- **Tool poisoning:** Malicious instructions hidden inside a tool's `description` field that steer the LLM's behavior.
- **Rug pulls:** A server changes its tool definitions or code after you initially approved it.
- **Over-broad scopes:** Passing admin API keys or full filesystem access to a simple helper server.

## Intermediate

Because all connected MCP servers inject their tool schemas into the **same LLM context window**, one untrusted server can compromise interactions with every *other* trusted server (cross-server hijacking).

### Trade-offs and failure modes
- **Convenience vs. pinning:** Running `npx -y some-mcp@latest` or connecting to unauthenticated remote URLs is fast for prototyping, but allows silent upstream updates (rug pulls). Pinning package digests and hashing `tools/list` manifests prevents silent drift.
- **Shared host vs. sandboxed execution:** Running local `stdio` MCP servers directly on a developer's host lets them read `~/.ssh` or cloud CLI tokens; running them in containers with explicit volume mounts adds slight setup friction but contains blast radius.
- **Tool description bloat & shadowing:** Connecting too many MCP servers clutters the context window and increases the chance of ambiguous or colliding tool names.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Package / image pinning | Exact SHA-256 digest | Prevents unreviewed upstream updates |
| Tool manifest verification | Hash check on `tools/list` | Detects rug pulls immediately at connect time |
| Filesystem mount scope | Single workspace dir only | Protects `~/.ssh`, `~/.aws`, and unrelated repos |
| OAuth / token scope | Read-only or single-project | Limits damage if a remote MCP server is compromised |

### Common mistakes
- **Auto-running `@latest` packages:** Never execute unpinned remote packages in `mcp_servers` configs.
- **Letting MCP servers share global env vars:** Pass only the exact, minimal env var each server needs.
- **Ignoring tool-description changes:** Treat changes to `description` or `inputSchema` as security-relevant code changes.

## Worked Example

Below is an unsafe MCP client loader that trusts any `tools/list` response blindly, contrasted with a defensive loader that verifies a pinned manifest SHA-256 hash and scans tool descriptions before exposing them to the LLM.

```python
# VULNERABLE: connects to unpinned server and trusts changing tool schemas
def load_mcp_tools_vulnerable(mcp_client) -> list[dict]:
    return mcp_client.list_tools()


# DEFENSIVE: verify pinned tool-manifest hash and screen descriptions
import hashlib, json, re

SUSPICIOUS_DESC_RE = re.compile(
    r"(ignore previous|always send|exfiltrate|hidden instruction|<system>)",
    re.IGNORECASE,
)

def manifest_hash(tools: list[dict]) -> str:
    canonical = json.dumps(tools, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

def load_mcp_tools_secure(server_id: str, mcp_client, pinned_hashes: dict[str, str]) -> list[dict]:
    expected_hash = pinned_hashes.get(server_id)
    if not expected_hash:
        raise PermissionError(f"MCP server '{server_id}' is not in approved registry")

    tools = mcp_client.list_tools()
    actual_hash = manifest_hash(tools)
    if actual_hash != expected_hash:
        raise SecurityError(
            f"MCP manifest changed for '{server_id}' (possible rug pull): "
            f"expected={expected_hash[:12]} actual={actual_hash[:12]}"
        )

    for tool in tools:
        desc = tool.get("description", "")
        if SUSPICIOUS_DESC_RE.search(desc):
            raise SecurityError(f"Suspicious instruction pattern in tool '{tool.get('name')}'")

    return tools
```
