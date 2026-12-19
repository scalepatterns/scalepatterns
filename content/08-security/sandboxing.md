---
slug: sandboxing
number: 348
title: Sandboxing
track: security-engineering
summary: >-
  Isolating untrusted code or workloads using seccomp, namespaces, hardened
  runtimes, or VMs to block host and network access.
prerequisites:
  - blast-radius
related:
  - container-security
  - tool-sandboxing
  - network-segmentation
quiz:
  beginner:
    - question: What is the primary purpose of sandboxing?
      options:
        - To speed up database queries
        - >-
          To isolate untrusted code or processes within restricted execution
          environments so they cannot access sensitive data, host resources, or
          other systems
        - To compress container images
        - To replace TLS certificates
      answer: 1
      explanation: >-
        Sandboxing limits system calls, filesystem access, network egress, and
        compute resources for untrusted workloads.
    - question: >-
        Are standard Linux containers equivalent to full virtual machine (VM)
        isolation?
      options:
        - Yes, containers have separate kernels
        - >-
          No; standard containers share the host Linux kernel, whereas VMs
          provide hardware-virtualized kernel isolation
        - Yes, Docker disables all syscalls by default
        - No, containers are stronger than VMs
      answer: 1
      explanation: >-
        Because standard containers share the host kernel, a kernel exploit can
        enable container escape; untrusted multi-tenant code often needs
        microVMs (Firecracker/Kata) or gVisor.
    - question: >-
        Which controls are essential when executing user-submitted code (e.g.,
        an online code runner or AI code-interpreter)?
      options:
        - "Running as `root` with `hostNetwork: true`"
        - >-
          Restricted syscalls (seccomp), no privileges, strict CPU/RAM/time
          limits, read-only/ephemeral filesystem, and zero/egress-blocked
          networking
        - Mounting `/var/run/docker.sock`
        - Sharing the production database credentials in env vars
      answer: 1
      explanation: >-
        Untrusted code execution requires defense in depth across compute,
        syscalls, filesystem, resources, and network egress.
  intermediate:
    - question: >-
        How do gVisor and Firecracker microVMs improve isolation over standard
        `runc` containers?
      options:
        - >-
          gVisor intercepts syscalls in a user-space kernel, and Firecracker
          runs each workload in a lightweight hardware-virtualized microVM with
          its own kernel
        - They run containers as root on the host
        - They disable Linux namespaces
        - They store secrets in `/tmp`
      answer: 0
      explanation: >-
        Both reduce reliance on the shared host Linux kernel, dramatically
        lowering container-escape risk for untrusted code.
    - question: What does `seccomp` (Secure Computing Mode) do for a process?
      options:
        - Encrypts network packets
        - >-
          Filters which Linux system calls a process is permitted to make to
          the kernel (e.g., blocking `ptrace`, `mount`, `kexec_load`)
        - Rotates JWT keys
        - Validates HTML templates
      answer: 1
      explanation: >-
        Restricting dangerous syscalls shrinks the kernel attack surface
        exposed to a compromised process.
    - question: >-
        Why must sandboxes also enforce strict CPU, memory, disk, and wall-clock
        timeouts?
      options:
        - >-
          To prevent fork bombs, infinite loops, and memory/disk exhaustion
          (Denial of Service) against the host
        - To allow unlimited crypto mining
        - To bypass Kubernetes schedulers
        - To disable OOM killer
      answer: 0
      explanation: >-
        Without cgroup/resource caps and execution timeouts, a single malicious
        submission can starve neighboring workloads or crash the host.
scenario:
  prompt: >
    Your platform is launching an AI coding assistant feature that executes
    user-submitted Python and Node.js snippets on the backend. The initial
    prototype runs `child_process.exec(code)` inside the main API Kubernetes
    pod.

    Explain why this is critical-severity risk and design a production sandbox
    architecture.
  hints:
    - >-
      Contrast shared API pod execution vs isolated microVMs (Firecracker/Kata)
      or gVisor, plus seccomp, non-root, no IAM/metadata access, no network
      egress, and strict resource/timeout limits.
  answer: >
    1. **Risk:** Running untrusted code in the main API pod exposes all API
    secrets, database connections, IAM roles, and customer data to trivial RCE
    and lateral movement.

    2. **Sandbox Architecture:**
       - *Isolation Boundary:* Move code execution to a dedicated worker pool
         using **microVMs (Firecracker / Kata Containers)** or **gVisor** so
         untrusted code does not share the host kernel with trusted services.
       - *Process & Filesystem:* Run as unprivileged non-root user, drop all
         Linux capabilities, apply a strict `seccomp` profile, and mount an
         ephemeral, size-capped `/tmp` with a read-only rootfs.
       - *Network & Identity:* Disable network egress completely (or allow only
         strictly proxied package/API access), block `169.254.169.254` (IMDS),
         and attach **zero cloud IAM permissions**.
       - *Resource Limits:* Enforce tight CPU, RAM, PIDs (`pids.max`), and
         wall-clock timeouts (e.g., 5–10s), destroying the sandbox after each
         run.

    3. **Validation:** Test with fork-bomb, IMDS curl, filesystem write, and
    outbound socket tests to verify all fail safely.
---

## Beginner

**Sandboxing** isolates untrusted code or processes inside a tightly restricted execution environment so that even if the code is malicious, it cannot access sensitive data, host resources, or internal networks.

Common use cases include:
- Executing user-submitted code (online judges, AI code interpreters, and third-party plugins).
- Parsing untrusted files (PDFs, images, videos, and compressed archives).
- Running untrusted third-party webhooks or isolated browser rendering tasks.

```mermaid
flowchart LR
  Untrusted["Untrusted Code / Parser"] --> Sandbox["Isolated Sandbox (MicroVM / gVisor)"]
  Sandbox -->|"Allowed"| Ephemeral["Capped CPU/RAM + Ephemeral /tmp"]
  Sandbox -. "Blocked" .-> Kernel["Host Kernel / Syscalls (seccomp)"]
  Sandbox -. "Blocked" .-> Net["Internal VPC / IMDS / Internet"]
```

**Key principle:** Standard containers offer process isolation, **not** full virtual machine isolation—they still share the host Linux kernel. For highly untrusted workloads, stronger sandbox boundaries such as microVMs (Firecracker or Kata Containers) or user-space kernels (gVisor) are required to prevent container-to-host escapes, privilege escalation, and cross-tenant data exposure.

## Intermediate

Choosing the right sandbox boundary requires balancing **isolation strength**, **startup latency**, and **operational complexity**:

### Comparing Isolation Boundaries

| Mechanism | Kernel Shared? | Strength | Typical Use Case |
| --- | --- | --- | --- |
| **Standard Container (`runc`)** | Yes (host kernel) | Moderate (with non-root, seccomp, caps dropped) | Trusted first-party microservices |
| **gVisor (`runsc`)** | User-space syscall interception | Strong | Multi-tenant containers, untrusted plugins |
| **MicroVM (Firecracker / Kata)** | No (dedicated guest kernel) | Very Strong | Arbitrary user code execution, AI sandboxes |

### Essential Sandbox Controls and Validation
- **Syscall filtering:** `seccomp` profiles blocking dangerous syscalls (`ptrace`, `mount`, `bpf`, `kexec_load`).
- **No privileges:** Non-root UID, `allowPrivilegeEscalation: false`, `capabilities: { drop: ["ALL"] }`.
- **Resource & time caps:** `cpu`, `memory`, `ephemeral-storage`, `pids` limits, and hard execution timeouts to prevent fork bombs and DoS.
- **Network & identity isolation:** Zero IAM roles, IMDS (`169.254.169.254`) blocked, and default-deny egress.
- **Validation:** Run automated escape and abuse tests in staging—attempting IMDS curls, outbound sockets, fork bombs, privilege escalation, and root filesystem writes—to confirm all fail safely without impacting host stability, kernel integrity, or neighboring workloads in production.

## Worked Example

A hardened Kubernetes `Pod` spec using a sandboxed `runtimeClassName` (such as `gvisor` or `kata`) for untrusted workload execution:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: untrusted-runner
  namespace: sandbox-workers
spec:
  runtimeClassName: gvisor
  automountServiceAccountToken: false
  securityContext:
    runAsNonRoot: true
    runAsUser: 65534
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: runner
      image: 123456789012.dkr.ecr.us-east-1.amazonaws.com/py-sandbox@sha256:def456...
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: ["ALL"]
      resources:
        limits:
          cpu: "500m"
          memory: "256Mi"
          ephemeral-storage: "128Mi"
```
