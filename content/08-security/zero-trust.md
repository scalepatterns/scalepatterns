---
slug: zero-trust
number: 338
title: Zero Trust
track: security-engineering
summary: >-
  Removing implicit network trust and explicitly verifying identity, device
  posture, context, and authorization on every request.
prerequisites:
  - trust-boundaries
related:
  - network-segmentation
  - mfa
  - least-privilege
quiz:
  beginner:
    - question: What is the core principle of a Zero Trust architecture?
      options:
        - Trusting no one, even after authentication
        - >-
          Never trusting a user, device, or workload solely because of its
          network location; explicitly verifying every access request
        - Blocking all internet traffic completely
        - Removing all firewalls and VPNs without replacement
      answer: 1
      explanation: >-
        Zero Trust removes implicit trust based on being "inside the corporate
        network" and enforces explicit verification on every request.
    - question: >-
        Which signals are typically evaluated before granting access in a Zero
        Trust system?
      options:
        - Only the source IP address
        - >-
          User/workload identity, phishing-resistant MFA, device compliance,
          role permissions, target resource, and contextual risk signals
        - Only the browser User-Agent string
        - Only the time of day
      answer: 1
      explanation: >-
        Zero Trust combines strong identity, device health, least-privilege
        policy, and continuous risk evaluation.
    - question: >-
        How does Zero Trust differ from traditional perimeter (castle-and-moat)
        security?
      options:
        - Traditional perimeters grant broad implicit trust once inside the VPN
        - Zero Trust only works for physical offices
        - Traditional perimeters use mTLS everywhere
        - There is no difference
      answer: 0
      explanation: >-
        In castle-and-moat models, a compromised laptop on the VPN can often
        reach internal tools; Zero Trust authenticates and authorizes every
        application/service access individually.
  intermediate:
    - question: >-
        How does Zero Trust apply to service-to-service communication inside a
        Kubernetes cluster?
      options:
        - Allow all pods in `10.0.0.0/8` to call each other over HTTP
        - >-
          Issue cryptographic workload identities (e.g., SPIFFE/mTLS via service
          mesh) and enforce per-service authorization policies alongside
          NetworkPolicies
        - Share one static API key across all pods
        - Disable DNS inside the cluster
      answer: 1
      explanation: >-
        Zero Trust for workloads means every service authenticates its peer via
        mTLS and checks explicit authorization policies rather than trusting
        cluster IPs.
    - question: >-
        What is continuous risk evaluation in Zero Trust?
      options:
        - Checking a password once per year
        - >-
          Re-evaluating session risk dynamically (e.g., device compliance
          change, impossible travel, anomalous API behavior) and revoking or
          stepping up auth when risk rises
        - Running `ping` every second
        - Restarting servers every hour
      answer: 1
      explanation: >-
        Trust is not static for an entire 8-hour shift; if a device becomes
        uncompliant or shows anomalous behavior, access is revoked or re-verified.
    - question: >-
        Why does Zero Trust still use network segmentation?
      options:
        - It doesn't; Zero Trust deletes all firewalls
        - >-
          Segmentation shrinks lateral movement paths and complements explicit
          identity-based verification (defense in depth)
        - Network segmentation replaces MFA
        - Only routers can enforce Zero Trust
      answer: 1
      explanation: >-
        Network segmentation reduces reachability, while Zero Trust ensures
        reachable endpoints still verify identity and context.
scenario:
  prompt: >
    Your company currently uses a single flat corporate VPN: once an engineer
    connects to the VPN, they can SSH to production servers, access internal
    Grafana/Jenkins dashboards without SSO, and query staging/prod databases.

    Design a Zero Trust migration for workforce production access without
    crippling developer velocity.
  hints:
    - >-
      Replace flat VPN access with an Identity-Aware Proxy (IAP), SSO +
      FIDO2 MFA, device posture checks, and just-in-time (JIT) scoped
      production access (e.g., AWS SSM / short-lived SSH certs).
  answer: >
    1. **Eliminate Flat Network Trust:** Put internal tools (Grafana, Jenkins,
    admin UIs) behind an **Identity-Aware Proxy (IAP)** integrated with
    corporate SSO, requiring **phishing-resistant MFA (FIDO2)** and **managed
    device compliance** (disk encryption, EDR healthy, OS patched).

    2. **Replace Direct SSH & DB Access:** Disable port 22 on servers; use
    **AWS SSM Session Manager** or short-lived, audited SSH certificates tied to
    SSO identity and JIT approval tickets. Require IAM/SSO database auth with
    least-privilege roles.

    3. **Workload & Network Isolation:** Enforce mTLS + authorization policies
    between microservices and apply VPC/Kubernetes segmentation so even
    authenticated endpoints only reach permitted targets.

    4. **Validate:** Test access from an unmanaged device (must be denied),
    verify JIT privileges auto-expire, and audit all access decisions in
    centralized logs.
---

## Beginner

**Zero Trust** is a security architecture built on one core rule: **never trust a user, device, or workload solely because of its network location.**

Traditional "castle-and-moat" security assumed everything outside the corporate firewall was hostile and everything inside the VPN or VPC was safe. In modern cloud environments, that assumption fails: a single phished laptop on a VPN or a single SSRF bug in a Kubernetes pod gives attackers free rein inside the perimeter.

```mermaid
flowchart LR
  Req["User / Workload Request"] --> Policy["Policy Decision Point"]
  Policy -->|"Verify: Identity + MFA"| P1["SSO / mTLS"]
  Policy -->|"Verify: Device Posture"| P2["EDR / OS Compliance"]
  Policy -->|"Verify: Least Privilege"| P3["Scoped Role + Resource"]
  P1 & P2 & P3 -->|"Explicitly Verified"| Allow["Grant Scoped Access"]
```

Zero Trust does **not** mean "trusting nothing"—it means **removing implicit trust** and explicitly verifying every access request using identity, device posture, context, and authorization signals. Whether an engineer is working from an office, a home network, or a coffee shop, or a pod is calling another service inside EKS, every request is authenticated and authorized on its own merits.

## Intermediate

Moving to Zero Trust requires replacing broad network-level assumptions with explicit identity-aware policies across both human workforce access and machine-to-machine workloads.

| Dimension | Legacy Perimeter Model | Zero Trust Model |
| --- | --- | --- |
| **Workforce Access** | Broad VPN subnet access | Identity-Aware Proxy + SSO + FIDO2 MFA + device posture |
| **Service-to-Service** | Plain HTTP inside VPC | mTLS workload identity (SPIFFE) + explicit authz policies |
| **Privileges** | Standing admin roles | Just-in-Time (JIT), time-bound, least-privilege elevation |
| **Session Trust** | Valid until logout | Continuous evaluation (revoke if device posture or risk changes) |

### Common Mistakes and Validation
- **Buying a "Zero Trust" VPN and changing nothing else:** Moving the VPN to the cloud without per-app authorization, MFA, and device posture checks is still perimeter security.
- **Ignoring service-to-service traffic:** Zero Trust applies equally to machine-to-machine calls inside EKS and AWS VPCs.
- **Relying on static signals:** Device compliance and user risk can change mid-session; integrate EDR/MDM posture checks with your IdP.
- **Validation:** Attempt access to internal admin tools from an unmanaged device or unauthenticated pod in staging and confirm the proxy and service mesh deny the request.

## Worked Example

An Istio/Kubernetes `AuthorizationPolicy` enforcing Zero Trust workload identity (mTLS + explicit caller identity + HTTP method) instead of trusting pod IPs:

```yaml
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: ledger-allow-payments-only
  namespace: finance
spec:
  selector:
    matchLabels:
      app: ledger-service
  action: ALLOW
  rules:
    - from:
        - source:
            principals: ["cluster.local/ns/payments/sa/payments-api"]
      to:
        - operation:
            methods: ["POST"]
            paths: ["/v1/entries"]
```
