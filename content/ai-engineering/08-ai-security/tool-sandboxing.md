---
slug: tool-sandboxing
number: 302
title: Tool Sandboxing
track: ai-security
summary: >-
  Isolating code-execution and browser tools in ephemeral containers with
  restricted network egress.
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 1918: Address Allocation for Private Internets"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc1918.txt"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "OWASP Top 10 for LLM Applications"
    org: "OWASP"
    url: "https://genai.owasp.org/llm-top-10/"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "Use IMDSv2 (Amazon EC2 Instance Metadata Service)"
    org: "AWS"
    url: "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html"
    type: "official-doc"
    verifiedAt: "2026-12-04"
prerequisites:
  - least-privilege-tools
related:
  - authorization-for-agents
  - prompt-injection
  - owasp-top-10-for-llms
  - mcp-server-trust
quiz:
  beginner:
    - question: >-
        Why should an AI agent's code-execution tool NEVER run with Python
        `exec()` or `subprocess` directly on the main API server?
      options:
        - Containers cannot run Python
        - Python `exec()` does not support loops
        - >-
          Model-generated code could read server secrets, modify databases, or
          pivot into internal networks
        - '`subprocess` disables JSON parsing'
      answer: 2
      explanation: >-
        Running LLM-generated code in the same process or host as your API
        server gives untrusted code direct access to environment variables,
        files, and internal VPC services.
    - question: What does "ephemeral" mean for a tool sandbox?
      options:
        - The sandbox shares `/tmp` across all tenants forever
        - The sandbox has unlimited disk space
        - The sandbox runs on the user's browser without TLS
        - >-
          Each task runs in a fresh, disposable environment that is destroyed
          afterward so nothing persists between users or runs
      answer: 3
      explanation: >-
        Destroying the container or microVM after each session prevents one
        user's malicious files or background processes from affecting another
        user.
    - question: >-
        Why must a code-execution or browser sandbox block access to cloud
        metadata IPs (like `169.254.169.254`) and internal RFC1918 networks?
      options:
        - >-
          To prevent Server-Side Request Forgery (SSRF) from stealing cloud IAM
          credentials or probing internal services
        - To make DNS lookups slower
        - Because IPv4 addresses cannot be routed in Docker
        - To increase GPU VRAM
      answer: 0
      explanation: >-
        Without egress controls, a sandboxed browser or Python script can fetch
        cloud instance metadata tokens or scan internal admin dashboards.
  intermediate:
    - question: >-
        Why are standard Docker containers with default settings often
        considered weaker isolation than microVMs (like Firecracker) or gVisor
        for untrusted LLM code?
      options:
        - Docker containers cannot limit CPU or memory
        - >-
          Standard containers share the host Linux kernel, increasing
          kernel-exploit escape surface compared to microVM or user-space kernel
          isolation
        - MicroVMs cannot run Python packages
        - Docker disables stdout
      answer: 1
      explanation: >-
        Untrusted AI-generated code is adversarial-grade input; microVMs or
        gVisor add a stronger isolation boundary around the host kernel.
    - question: >-
        Which resource limits (`cgroups` / quotas) are essential on every tool
        sandbox?
      options:
        - Only a character limit on print statements
        - Unlimited RAM and 24-hour timeouts
        - >-
          Wall-clock timeout, CPU/memory caps, PID/process limits (fork-bomb
          protection), and ephemeral disk size cap
        - Disabling stderr output
      answer: 2
      explanation: >-
        Without strict CPU, memory, PID, and timeout limits, a simple infinite
        loop or fork bomb in generated code can exhaust host resources.
    - question: >-
        How should a sandboxed code tool access user-approved input files
        without exposing host secrets?
      options:
        - Share one persistent `/workspace` volume across all users
        - Mount the entire host `/` filesystem as read-write
        - Pass all production `.env` variables into the sandbox
        - >-
          Copy only the specific input files into a clean workspace directory
          inside the sandbox with zero host env vars mounted
      answer: 3
      explanation: >-
        Explicitly staging only the required input artifacts and stripping host
        credentials ensures sandboxed code sees nothing beyond the task.
scenario:
  prompt: |
    You are adding a "Data Analyst" feature where an LLM writes and runs Python
    (`pandas`, `matplotlib`) on user-uploaded CSVs to generate charts. A
    prototype uses `exec(code)` inside your FastAPI worker container.

    List the exact risks of that prototype and design a production-grade
    sandboxed execution architecture.
  hints:
    - >-
      Cover process/kernel isolation, secret isolation, network egress (SSRF),
      resource quotas, and ephemeral lifecycle.
    - Consider how input CSVs enter and chart PNGs exit safely.
  answer: >
    1. **Risks of `exec(code)` on the API worker:** Untrusted code (or prompt
       injection via CSV cells) can read `os.environ` (DB/LLM keys), probe
       internal VPC services or `169.254.169.254`, fork-bomb the worker, or
       corrupt other users' requests.
    2. **Isolated ephemeral compute:** Run generated code in a dedicated
       ephemeral microVM (e.g., Firecracker) or hardened gVisor/rootless
       container pool—never on the API host. Destroy or reset after each task.
    3. **Zero secrets & strict egress:** Strip all host environment variables,
       mount no host volumes, run as a non-root UID with a read-only rootfs, and
       block all network egress (or allow only an explicit package-proxy if
       needed, blocking RFC1918 + `169.254.169.254`).
    4. **Resource quotas & safe I/O:** Enforce wall-clock timeout (e.g., 15–30
    s),
       512 MB–1 GB RAM cap, CPU quota, PID limit, and max output file size.
       Stage only the sanitized CSV into `/workspace/in.csv` and validate output
       images (magic bytes/size) before returning.
---

## Beginner

**Tool sandboxing** isolates high-risk agent tools—like Python code interpreters, shell runners, and headless browsers—inside disposable, locked-down environments. Even if an LLM generates buggy code or is tricked by prompt injection, the sandbox prevents it from reading server secrets, touching other users' data, or attacking internal networks.

**Analogy:** When a bomb squad inspects a suspicious package, they don't open it on the office kitchen table—they place it inside a reinforced blast chamber. If anything goes wrong, the chamber absorbs the impact and nothing outside is harmed.

```mermaid
flowchart LR
  Agent["Agent Generates Code"] --> Broker["Sandbox Broker"]
  Broker --> VM["Ephemeral MicroVM / Hardened Container"]
  subgraph Sandbox ["Isolated Sandbox"]
    VM --> Limits["CPU / RAM / PID / 15s Timeout"]
    VM --> Net["Network Egress Blocked (No VPC / Metadata)"]
    VM --> Files["Only Staged Input Files (No Host Env)"]
  end
  VM --> Out["Validated Output Artifact"]
```

### When sandboxing is mandatory
- **Code execution:** Python data analysis, coding assistants, or SQL/bash runners.
- **Headless browsers:** Agents that open arbitrary URLs, run JavaScript, or take screenshots.
- **Untrusted file parsing:** Converting complex PDFs, archives, or Office docs with native C/C++ libraries.

## Intermediate

Sandboxing is a balance between **isolation strength**, **cold-start latency**, and **developer ergonomics**.

### Trade-offs and failure modes
- **Container vs. microVM isolation:** Standard Docker containers share the host kernel; for arbitrary untrusted code, prefer microVMs (Firecracker, Kata) or user-space kernels (gVisor) plus seccomp/AppArmor, non-root user, and read-only root filesystems.
- **Warm pools vs. cold starts:** Booting a fresh microVM per tool call adds 100–500 ms; keeping a pre-warmed pool of clean sandboxes cuts latency while still destroying each instance after single-user use.
- **SSRF in browser/fetch tools:** A sandboxed browser with full VPC network access can still hit `http://169.254.169.254/latest/meta-data/` or internal admin panels. Enforce network policies that drop private IP ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Execution timeout | `10–30` seconds | Kills infinite loops cleanly |
| Memory limit | `512 MB–2 GB` | Prevents OOM crashes on the host node |
| PID / process limit | `32–128` processes | Stops fork bombs |
| Network egress | Disabled (or allowlist proxy) | Blocks SSRF and data exfiltration |

### Common mistakes
- **Passing host `os.environ` into the sandbox:** Even a single leaked `DATABASE_URL` or `OPENAI_API_KEY` defeats the sandbox.
- **Reusing containers across different users:** Residual files in `/tmp` or background processes leak data between tenants.
- **Validating URLs only before redirects:** In browser or fetch tools, check resolved IPs *after* DNS resolution and on every HTTP redirect to block DNS rebinding and redirect-based SSRF.

## Worked Example

Below is an unsafe `exec()` call on the API host, contrasted with a hardened container/sandbox runner config that drops capabilities, disables networking, strips env vars, and enforces memory, PID, and timeout limits.

```python
# VULNERABLE: runs model-generated Python directly in the API process
def run_analysis_vulnerable(code: str) -> dict:
    local_ns = {}
    exec(code, {}, local_ns)  # Can read os.environ, open files, or call internal APIs!
    return local_ns


# DEFENSIVE: run inside an isolated ephemeral sandbox with strict quotas & no network
import subprocess
import tempfile
from pathlib import Path

def run_analysis_sandboxed(code: str, input_csv_bytes: bytes) -> str:
    with tempfile.TemporaryDirectory() as tmpdir:
        work = Path(tmpdir)
        (work / "script.py").write_text(code, encoding="utf-8")
        (work / "data.csv").write_bytes(input_csv_bytes)

        cmd = [
            "docker", "run", "--rm",
            "--network=none",              # Block all network egress / SSRF
            "--read-only",                 # Immutable root filesystem
            "--cap-drop=ALL",              # Drop all Linux capabilities
            "--security-opt=no-new-privileges:true",
            "--user=65534:65534",          # Unprivileged nobody user
            "--memory=512m",               # Hard RAM cap
            "--cpus=1.0",                  # CPU cap
            "--pids-limit=64",             # Fork-bomb protection
            "-v", f"{work}:/workspace:rw", # Mount ONLY task workspace, zero host env
            "-w", "/workspace",
            "python:3.12-slim",
            "python", "/workspace/script.py",
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        if result.returncode != 0:
            raise RuntimeError(f"Sandbox execution failed: {result.stderr[:300]}")
        return result.stdout[:10_000]
```
