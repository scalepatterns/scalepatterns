---
slug: patch-management
number: 347
title: Patch Management
track: security-engineering
summary: >-
  Risk-based identification, testing, rollout, and runtime verification to
  ensure vulnerable processes and images are actually replaced.
prerequisites:
  - cvss-scores
related:
  - sboms
  - container-security
  - dependency-pinning
quiz:
  beginner:
    - question: What are the key stages of effective patch management?
      options:
        - >-
          Identify affected assets, confirm exposure/priority, test, deploy
          via controlled rollout, and verify the vulnerable version is no
          longer running
        - Run `apt upgrade` directly on production nodes without testing
        - Only patch once per year
        - Ignore patches if a WAF is present
      answer: 0
      explanation: >-
        Patch management is an end-to-end lifecycle—especially verifying that
        running processes and containers were actually replaced.
    - question: >-
        Why does installing a patch on a Linux host or rebuilding a Docker image
        NOT guarantee remediation?
      options:
        - Patches only work on Mondays
        - >-
          Long-running processes, un-restarted Kubernetes pods, or cached older
          container images may still execute the old vulnerable library in
          memory
        - TLS certificates block patches
        - Package managers delete the kernel
      answer: 1
      explanation: >-
        Until the process/pod is restarted or the node/container is replaced with
        the new immutable image, the vulnerable code remains active in memory.
    - question: >-
        In immutable infrastructure (like EKS containers), how should patches be
        applied?
      options:
        - SSH into running pods and run `apt-get upgrade`
        - >-
          Update the base image / dependency in Git, rebuild and scan in CI, and
          perform a rolling deployment of the new immutable image
        - Edit `/usr/lib` inside a running container
        - Disable liveness probes
      answer: 1
      explanation: >-
        Modifying running containers creates drift and disappears on pod
        restart; always patch via CI/CD image rebuilds and rolling deploys.
  intermediate:
    - question: >-
        What is a "virtual patch," and when is it appropriate?
      options:
        - >-
          A temporary compensating control (e.g., WAF rule or NetworkPolicy)
          deployed to block exploitation while a proper code/image patch is
          tested and rolled out
        - Editing version numbers in `package.json` without upgrading
        - Turning off the vulnerability scanner
        - Running an unpatched server in a DMZ permanently
      answer: 0
      explanation: >-
        Virtual patching buys time for safe testing and canary rollout without
        leaving an actively exploited endpoint exposed.
    - question: >-
        How do you verify remediation across a fleet of 500 EKS pods after
        releasing a patched OpenSSL base image?
      options:
        - Check that the PR was merged in GitHub
        - >-
          Query the Kubernetes API and runtime vulnerability inventory for all
          running pod image digests/SBOMs to confirm zero pods remain on the
          vulnerable digest
        - Ask engineers in Slack if they deployed
        - Check `git log`
      answer: 1
      explanation: >-
        A merged PR does not mean every deployment, CronJob, or DaemonSet rolled
        out successfully; always verify live runtime digests.
    - question: >-
        What is a key operational risk of emergency patching, and how do you
        mitigate it?
      options:
        - >-
          Regressions or breaking changes causing outages; mitigated by automated
          CI tests, canary/progressive rollouts, and fast rollback readiness
        - Lower CPU usage
        - Faster DNS resolution
        - Too much disk space
      answer: 0
      explanation: >-
        Even urgent security patches should pass automated smoke tests and
        canary stages so security fixes don't cause self-inflicted outages.
scenario:
  prompt: >
    A critical vulnerability in `openssl` is disclosed in your base Alpine
    container image. Your team rebuilds the base image and merges a PR updating
    `Dockerfile` in the `orders-api` repo, then closes the security ticket.
    Three days later, an audit finds `orders-api` in production is still
    running the vulnerable OpenSSL version.

    Explain why this happened and design an end-to-end patch management and
    verification workflow.
  hints:
    - >-
      Consider un-triggered downstream rebuilds, failed/paused ArgoCD or
      rolling deployments, stale `:latest` tags, and lack of runtime digest
      verification.
  answer: >
    1. **Why It Stayed Vulnerable:** Updating a base image or merging a PR does
    not guarantee production pods were replaced—CI/CD may not have rebuilt
    downstream images, a deployment may have stalled on a failed readiness
    probe, or pods may be pinned to an old digest/tag.

    2. **End-to-End Patch Workflow:**
       - *Identify:* Query SBOM/runtime inventory to list every service and
         DaemonSet/CronJob running the affected OpenSSL version.
       - *Prioritize:* Rank by internet exposure + KEV/EPSS.
       - *Build & Test:* Rebuild immutable images in CI, run automated tests and
         image/SBOM scans to confirm the new digest is clean.
       - *Deploy Safely:* Roll out via canary/rolling deployment with health
         checks and rollback readiness (and apply a temporary WAF rule if
         actively exploited).
       - *Verify Runtime:* Query Kubernetes API / CSPM runtime inventory to
         confirm **zero running pods** use the old image digest before closing
         the ticket.
---

## Beginner

**Patch management** is the end-to-end process of identifying, prioritizing, testing, deploying, and verifying updates that fix security vulnerabilities.

In modern cloud-native environments, patching follows two golden rules:
1. **Use risk-based prioritization** (exposure + active exploitation + criticality), not blind CVSS sorting.
2. **Never SSH into containers or hosts to patch in place.** Rebuild immutable images/AMIs in CI/CD and roll them out cleanly.

```mermaid
flowchart LR
  Detect["1. Identify via SBOM / Scanner"] --> Triage["2. Risk-Based Triage"]
  Triage --> Test["3. Rebuild & Test in CI"]
  Test --> Rollout["4. Canary / Rolling Deploy"]
  Rollout --> Verify["5. Verify Running Digests in Prod"]
```

**Critical insight:** Merging a patch PR or installing a package **is not the same as confirming remediation**. Running processes, long-lived pods, CronJobs, DaemonSets, or un-restarted worker nodes may still execute the old vulnerable code in memory until they are cleanly replaced and verified against live runtime telemetry across every cluster.

## Intermediate

Risk-based patch management connects **asset inventory**, **CI/CD rebuilds**, **progressive rollouts**, and **runtime verification** so security fixes land reliably without causing self-inflicted outages.

### Patching Strategies by Layer

| Layer | Patching Mechanism | Verification Check |
| --- | --- | --- |
| **App Dependencies** | Renovate/Dependabot PR + `npm ci` + CI tests | New SBOM shows patched package version |
| **Container Base OS** | Rebuild base image + trigger downstream image rebuilds | Zero running pods on old `@sha256` digest |
| **EKS Worker Nodes** | Managed node group / Karpenter AMI rotation + cordon/drain | `kubectl get nodes -o wide` shows new OS/kernel |
| **Emergency Exposure** | Temporary WAF rule / `NetworkPolicy` (virtual patch) | Confirmed block in WAF/flow logs until deploy finishes |

### Common Mistakes and Validation
- **Closing tickets when the PR merges:** Always verify deployment completion across *all* namespaces, CronJobs, DaemonSets, and regions.
- **Skipping staging/canary checks during emergencies:** Rushing an untested major library bump into production can cause an outage worse than the vulnerability.
- **Forgetting node-level OS and container runtime patches:** Kernel and `containerd` vulnerabilities require rotating worker node AMIs, not just app containers.
- **Validation:** Query Kubernetes pod image digests and CSPM runtime inventories after rollout to prove zero vulnerable instances remain running, and monitor error/latency dashboards for regressions.

## Worked Example

Verify that no running Kubernetes pods in production still use an unpatched image digest before closing a remediation ticket:

```bash
# List any running pods still referencing an unpatched image tag/digest
kubectl get pods --all-namespaces -o json | jq -r '
  .items[] |
  .metadata.namespace as $ns |
  .metadata.name as $pod |
  .status.containerStatuses[]? |
  "\($ns)/\($pod) -> \(.image) (\(.imageID))"
' | grep "orders-api"
```

Combine this check with automated **Karpenter / EKS managed node group** AMI drift replacement so host OS and container runtime patches roll out continuously without manual intervention.
