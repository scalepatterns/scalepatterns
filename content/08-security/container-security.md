---
slug: container-security
number: 349
title: Container Security
track: security-engineering
summary: >-
  Securing the full container lifecycle across minimal signed images, Pod
  Security Standards, non-root execution, and runtime detection.
prerequisites:
  - docker
related:
  - supply-chain-attacks
  - sandboxing
  - network-segmentation
quiz:
  beginner:
    - question: >-
        Which three phases make up the full container security lifecycle?
      options:
        - >-
          Build-time (images & supply chain), Deployment-time (Kubernetes config
          & admission), and Runtime (monitoring & detection)
        - Only scanning the Dockerfile once
        - Only setting a root password
        - Only configuring DNS
      answer: 0
      explanation: >-
        A secure container image does not guarantee a securely deployed
        workload—you must protect image, orchestrator, identity, host, and
        runtime.
    - question: >-
        Why should production containers run as a non-root user with a read-only
        root filesystem?
      options:
        - To make images larger
        - >-
          To limit what an attacker can modify or escalate to if the
          application process inside the container is compromised
        - Because Kubernetes forbids non-root users
        - To disable health checks
      answer: 1
      explanation: >-
        Running as non-root with `readOnlyRootFilesystem: true` blocks many
        post-exploitation persistence and privilege-escalation techniques.
    - question: >-
        What do Kubernetes Pod Security Standards (PSS) enforce at admission
        time?
      options:
        - Automatic TLS certificate issuance
        - >-
          Cluster-wide baselines/restrictions (such as blocking `privileged:
          true`, `hostNetwork`, `hostPath`, and root execution under the
          `restricted` profile)
        - Database indexing
        - CDN caching headers
      answer: 1
      explanation: >-
        Built-in Pod Security Admission (or Kyverno/OPA) blocks insecure pod
        specs before they ever schedule onto nodes.
  intermediate:
    - question: >-
        Why is `privileged: true` or mounting `/var/run/docker.sock` inside a
        pod almost equivalent to giving root access on the host node?
      options:
        - It slows down logging
        - >-
          Privileged containers disable namespace/capability isolation, and
          access to the container runtime socket lets a pod spawn a privileged
          host-mounted container to take over the node
        - It disables CoreDNS
        - It only affects Windows containers
      answer: 1
      explanation: >-
          Never run `privileged: true` or mount container sockets into
          application pods.
    - question: >-
        How do runtime security tools (e.g., Falco or GuardDuty EKS Runtime
        Monitoring) complement build-time image scanning?
      options:
        - >-
          They detect active post-exploitation behavior in live pods—such as
          unexpected `/bin/sh` spawns, crypto miners, credential reads, or
          unexpected outbound connections
        - They replace CI unit tests
        - They rebuild Dockerfiles automatically
        - They compress container logs
      answer: 0
      explanation: >-
        Image scanning catches known CVEs before deploy; runtime eBPF monitoring
        catches live zero-days and behavioral anomalies after deploy.
    - question: >-
        What is the advantage of distroless or minimal base images over full
        Ubuntu/Debian images in production?
      options:
        - Fewer packages means fewer CVEs to patch and no shell/curl binaries for attackers to abuse post-compromise
        - Distroless images include SSH servers by default
        - Distroless images bypass NetworkPolicies
        - Minimal images disable seccomp
      answer: 0
      explanation: >-
        Multi-stage builds copying only the compiled binary/runtime into a
        distroless base shrink both vulnerability noise and attacker utility.
scenario:
  prompt: >
    A security review of your production EKS cluster reveals pods running as
    `root` from `ubuntu:latest` images, no Pod Security Standards enabled, one
    monitoring pod using `privileged: true`, and no runtime threat detection.

    Design a comprehensive container security hardening plan across build,
    deployment, and runtime.
  hints:
    - >-
      Organize controls into Build-Time (distroless, Trivy/Grype, SBOM, Cosign),
      Deployment-Time (`restricted` PSS, non-root, readOnlyRootFilesystem, drop
      ALL caps, NetworkPolicy, IRSA), and Runtime (Falco/GuardDuty).
  answer: >
    1. **Build-Time Controls:** Switch to multi-stage builds with minimal or
    distroless base images pinned by `@sha256` digest. Run image/dependency
    scanning, generate SBOMs, and sign images with Cosign in CI.

    2. **Deployment-Time Controls:** Enforce Kubernetes **Pod Security
    Standards (`restricted`)** on production namespaces. Configure pods with
    `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`,
    `capabilities: { drop: ["ALL"] }`, resource limits, `NetworkPolicy`, and
    scoped IRSA/Pod Identity. Remove `privileged: true` (or isolate/replace
    monitoring agents with least-privilege eBPF/DaemonSet capabilities).

    3. **Runtime Controls & Validation:** Enable eBPF runtime detection (Falco
    or AWS GuardDuty EKS Runtime) to alert on shell execution, privilege
    escalation, or anomalous egress. Validate with Kyverno/Gatekeeper admission
    tests and purple-team pod checks.
---

## Beginner

**Container security** protects the entire container lifecycle—from building the container image and shipping it through CI/CD to running it inside an orchestrator like Kubernetes.

**Analogy:** Locking your suitcase before a flight does not help if you leave the hotel room door propped open with a master key inside. Both the package (the image) and the room it runs in (the host and orchestrator) must be secured.

A clean, vulnerability-free container image does **not** guarantee a secure workload. Even a clean image can compromise the underlying host machine if it is launched with admin permissions (`root` or `privileged: true`), unrestricted cluster permissions (`cluster-admin`), open network access to every other service, or no monitoring. Effective container security therefore combines minimal, signed build images with strict runtime permissions (non-root user, minimal network access, CPU/memory limits) and continuous runtime monitoring. Treating container security as a one-step Dockerfile scan leaves critical runtime gaps wide open.

```mermaid
flowchart LR
  Build["Build-Time: Minimal Image + Scan + SBOM + Sign"] --> Deploy["Deploy-Time: Non-Root + PSS + Drop Caps + NetworkPolicy"]
  Deploy --> Runtime["Runtime: eBPF Alerts + Process/Egress Monitoring"]
```

## Intermediate

Production Kubernetes clusters (such as AWS EKS) require defense in depth across **image integrity**, **orchestrator hardening**, **cloud identity**, and **runtime behavior**.

### Lifecycle Controls for Production EKS

| Phase | Essential Controls |
| --- | --- |
| **Build-Time** | Minimal/distroless base images, pinned `@sha256` digests, CVE & dependency scanning, SBOM generation, Cosign signing |
| **Deployment-Time** | `runAsNonRoot: true`, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `capabilities: { drop: ["ALL"] }`, `restricted` Pod Security Standards, resource limits, `NetworkPolicy`, scoped IRSA/Pod Identity |
| **Runtime** | Detect unexpected shell spawns (`/bin/sh`), privilege escalation, sensitive file reads, and anomalous outbound connections via eBPF (Falco / GuardDuty) |

### Common Mistakes and Validation
- **Scanning images once at build time and never again:** New CVEs are disclosed daily; continuously re-scan running image digests and SBOMs.
- **Using `privileged: true` or mounting `hostPath: /`:** Breaks container isolation and exposes the underlying worker node.
- **Validation:** Enforce `restricted` Pod Security Admission in staging and production, test that deploying a root or unsigned pod is rejected by admission control, and trigger a benign runtime alert in staging to verify telemetry reaches your SIEM reliably and quickly.

## Worked Example

A hardened Kubernetes `Deployment` securityContext aligned with the `restricted` Pod Security Standard:

```yaml
securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: api
    image: 123456789012.dkr.ecr.us-east-1.amazonaws.com/api@sha256:9f86d081...
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
    volumeMounts:
      - name: tmp
        mountPath: /tmp
volumes:
  - name: tmp
    emptyDir:
      sizeLimit: 64Mi
```
