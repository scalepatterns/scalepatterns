---
slug: cvss-scores
number: 346
title: CVSS Scores
track: security-engineering
summary: >-
  Using CVSS severity as one input alongside exploitability, exposure, business
  criticality, and CISA KEV for risk-based triage.
prerequisites:
  - attack-surface
related:
  - patch-management
  - sboms
  - threat-modeling
quiz:
  beginner:
    - question: What does CVSS stand for?
      options:
        - Container Virtualization Security Standard
        - Common Vulnerability Scoring System
        - Cloud Vendor Software Score
        - Critical Validation System Service
      answer: 1
      explanation: >-
        CVSS provides a standardized 0.0–10.0 score describing the technical
        severity characteristics of a vulnerability.
    - question: >-
        Should a security team always fix a CVSS 9.8 vulnerability before a
        CVSS 7.5 vulnerability?
      options:
        - Yes, the higher CVSS number always means higher real-world risk
        - >-
          No; CVSS Base score ignores your environment—a 7.5 on an
          internet-facing auth service with active exploits is higher risk than
          a 9.8 in an isolated, unreachable test box
        - Yes, CVSS automatically measures your firewall rules
        - No, always fix the lowest CVSS scores first
      answer: 1
      explanation: >-
        Actual remediation priority depends on exposure, exploitability,
        business criticality, and existing compensating controls.
    - question: What is the CISA KEV catalog used for in vulnerability triage?
      options:
        - Measuring network bandwidth
        - >-
          Identifying vulnerabilities with confirmed active exploitation in the
          wild so they can be prioritized urgently
        - Generating TLS certificates
        - Storing container images
      answer: 1
      explanation: >-
        CISA's Known Exploited Vulnerabilities (KEV) catalog highlights CVEs
        that attackers are actively exploiting right now.
  intermediate:
    - question: >-
        What are the four metric groups in CVSS v4.0?
      options:
        - >-
          Base, Threat, Environmental, and Supplemental
        - Network, Disk, CPU, and Memory
        - Spoofing, Tampering, Repudiation, and DoS
        - Build, Test, Deploy, and Monitor
      answer: 0
      explanation: >-
        CVSS v4.0 refines Base severity with Threat (exploit maturity),
        Environmental (your architecture/controls), and Supplemental context.
    - question: >-
        What is EPSS (Exploit Prediction Scoring System) and how does it
        complement CVSS?
      options:
        - >-
          EPSS estimates the probability (0–100%) that a CVE will be exploited
          in the wild in the next 30 days, helping separate theoretical flaws
          from likely attacks
        - EPSS replaces password hashing
        - EPSS is a container runtime
        - EPSS only scores Linux kernel bugs
      answer: 0
      explanation: >-
        Combining CVSS (impact/severity), EPSS/KEV (exploitation likelihood),
        and asset exposure prevents teams from drowning in non-exploitable
        Base 8.0+ alerts.
    - question: >-
        A container scanner flags a CVSS 9.1 vulnerability in an unused `curl`
        library inside a distroless/minimal build, or in a code path never
        called. How should you handle it?
      options:
        - Stop all production deploys for two weeks without checking reachability
        - >-
          Assess reachability/exposure (and VEX status), verify whether the
          component is actually invoked or exposed, and schedule removal/patching
          according to true contextual risk
        - Delete the scanner permanently
        - Mark every CVE as "Won't Fix" automatically
      answer: 1
      explanation: >-
        Contextual triage focuses engineering effort on reachable, exploitable
        vulnerabilities on critical assets while still cleaning up unused
        packages over time.
scenario:
  prompt: >
    Your vulnerability scanner reports 400 "High" and "Critical" CVEs across
    your EKS clusters this morning. Two stand out:
    - CVE-A (CVSS 9.8): In an internal-only batch job behind strict
      NetworkPolicies, with no known public exploit.
    - CVE-B (CVSS 7.8): In your internet-facing OIDC authentication gateway,
      listed in CISA KEV with active exploitation.

    Explain how you prioritize these two findings and design a repeatable
    contextual triage policy.
  hints:
    - >-
      Contrast raw CVSS Base score vs contextual risk (exposure + active
      exploitation via CISA KEV/EPSS + asset criticality).
  answer: >
    1. **Prioritization Decision:** Fix **CVE-B first** under an emergency SLA.
    Even though its Base score (7.8) is lower than CVE-A (9.8), it sits on an
    internet-facing, business-critical authentication boundary and is actively
    exploited (CISA KEV). CVE-A is isolated behind internal NetworkPolicies with
    no public exploit and can follow a standard remediation SLA.

    2. **Repeatable Triage Matrix:** Combine four signals:
       - **Exposure:** Internet-facing vs internal-only vs unreachable/unused.
       - **Exploitation:** CISA KEV inclusion and high EPSS probability.
       - **Criticality:** Crown-jewel data/auth services vs non-prod/sandbox.
       - **Compensating Controls:** WAF, NetworkPolicy, non-root isolation.

    3. **Validation:** Track SLA compliance by risk tier (e.g., 24–72h for
    KEV + internet-facing) and verify via runtime image/package inventory that
    patched versions actually replaced running pods.
---

## Beginner

**CVSS (Common Vulnerability Scoring System)** provides a standardized 0.0–10.0 score describing the technical characteristics and severity of a vulnerability (such as whether it is remotely exploitable over the network, requires privileges, or impacts confidentiality/integrity/availability).

However, **CVSS Base score is not risk**. It is only *one input* to prioritization. Real-world organizational risk depends on:
1. **Asset exposure:** Is the service internet-facing or buried in an isolated private subnet?
2. **Exploitability & threat intelligence:** Is there a public exploit or active exploitation in the wild (e.g., **CISA KEV**)?
3. **Business criticality:** Does it handle payments or authentication, or is it an ephemeral dev sandbox?
4. **Existing controls:** Do WAF rules, `NetworkPolicy`, or least privilege block or mitigate the attack path?

```mermaid
flowchart LR
  CVSS["CVSS Base Score"] --> Triage["Contextual Risk Triage"]
  Exposure["Internet Exposure"] --> Triage
  KEV["CISA KEV / EPSS"] --> Triage
  Crit["Asset Criticality"] --> Triage
  Triage --> SLA["Assign Remediation SLA"]
```

## Intermediate

**CVSS v4.0** organizes metrics into four groups: **Base** (intrinsic technical traits), **Threat** (exploit maturity), **Environmental** (your specific architecture and controls), and **Supplemental**.

Most automated scanners only display the **Base** score because they do not know your network topology or business criticality. Treating Base CVSS >= 7.0 as a flat, undifferentiated queue leads to alert fatigue and wasted engineering cycles.

### Contextual Prioritization Signals

| Signal | What It Answers | High-Priority Trigger |
| --- | --- | --- |
| **CISA KEV** | Are attackers exploiting this right now? | Listed in Known Exploited Vulnerabilities |
| **EPSS** | How likely is exploitation in the next 30 days? | High EPSS percentile (e.g., > 0.5) |
| **Reachability** | Is the vulnerable function/port actually reachable? | Exposed ingress + reachable code path |
| **Blast Radius** | What happens if compromised? | Auth gateway, payment DB, cluster control plane |

### Common Mistakes and Validation
- **Blindly sorting by CVSS Base score:** Fixing a CVSS 9.8 on an unreachable internal test server while an actively exploited CVSS 7.5 on a public API stays unpatched.
- **Ignoring compensating controls or VEX:** Document why a flagged CVE is mitigated or unreachable rather than leaving unreviewed exceptions.
- **Validation:** Audit vulnerability dashboards monthly to confirm CISA KEV and internet-facing high-risk findings meet their remediation SLAs.

## Worked Example

A simple risk-based SLA policy combining CVSS, CISA KEV, and exposure:

```yaml
triage_policy:
  - tier: P0_Emergency
    sla_hours: 48
    criteria: "in_cisa_kev == true AND (internet_facing == true OR tier1_critical == true)"
  - tier: P1_High
    sla_days: 7
    criteria: "cvss >= 8.0 AND internet_facing == true AND reachable == true"
  - tier: P2_Medium
    sla_days: 30
    criteria: "cvss >= 7.0 AND internal_only == true"
  - tier: P3_Low
    sla_days: 90
    criteria: "cvss < 7.0 OR unreachable_package == true"
```
