---
slug: attack-surface
number: 321
title: Attack Surface
track: security-engineering
summary: >-
  The sum of exposed entry points, APIs, identities, and dependencies an
  attacker can probe to reach sensitive systems.
prerequisites: []
related:
  - threat-modeling
  - network-segmentation
  - container-security
quiz:
  beginner:
    - question: What is a system's attack surface?
      options:
        - >-
          The collection of potential entry points and exposed components an
          attacker could use to compromise a system
        - A single CVE in an open-source library
        - The total number of CPU cores in a cluster
        - Only the public HTML marketing pages
      answer: 0
      explanation: >-
        Attack surface encompasses all reachable entry points—public APIs, open
        ports, identities, cloud resources, dependencies, and admin interfaces.
    - question: How does attack surface differ from a vulnerability?
      options:
        - They are identical terms
        - >-
          Attack surface is what can be attacked (exposure); a vulnerability is a
          weakness that may be exploited through that surface
        - A vulnerability is always external, while attack surface is internal
        - Attack surface only applies to physical hardware
      answer: 1
      explanation: >-
        Reducing attack surface removes unnecessary exposure even before a
        specific vulnerability is discovered.
    - question: Which action directly reduces an EKS cluster's attack surface?
      options:
        - Making the Kubernetes API endpoint public to 0.0.0.0/0
        - >-
          Removing unused public ingress routes, disabling unnecessary ports,
          and stripping unused tools from container images
        - Adding more admin users to the cluster-admin role
        - Enabling verbose stack traces in production responses
      answer: 1
      explanation: >-
        Eliminating unused endpoints, ports, identities, and packages shrinks
        the reachable surface an attacker can probe.
  intermediate:
    - question: >-
        Why does Shadow IT or unmanaged cloud drift increase attack surface
        risk?
      options:
        - It slows down DNS resolution
        - >-
          Untracked endpoints, buckets, or test instances often lack standard
          patching, monitoring, and authentication controls
        - It automatically enables mTLS everywhere
        - It reduces cloud billing alerts
      answer: 1
      explanation: >-
        You cannot defend or patch assets you do not know exist; continuous
        asset discovery and CSPM are essential to detect shadow exposure.
    - question: >-
        Which combination of controls best manages attack surface in a cloud
        environment?
      options:
        - Annual manual spreadsheet audits only
        - >-
          Continuous asset discovery, CSPM, vulnerability scanning, external
          attack surface monitoring (EASM), and network egress/ingress controls
        - Disabling all logging to save storage
        - Relying solely on a corporate VPN without IAM checks
      answer: 1
      explanation: >-
        Combining external and internal visibility (EASM, CSPM, vulnerability
        scanners) with network and identity restrictions keeps exposure minimal
        over time.
    - question: >-
        Why is removing curl, bash, and package managers from production
        containers an attack-surface reduction?
      options:
        - It increases image size
        - >-
          It removes living-off-the-land binaries that attackers use for
          post-exploitation reconnaissance and payload fetching
        - It disables Linux namespaces
        - It encrypts environment variables automatically
      answer: 1
      explanation: >-
        Distroless or minimal base images reduce both CVE count and attacker
        utility if a process is compromised.
scenario:
  prompt: >
    During an acquisition, your security team inherits an AWS account running
    several EKS clusters, EC2 instances, and S3 buckets with no up-to-date
    architecture documentation.

    How do you map, shrink, and continuously monitor the inherited attack
    surface?
  hints:
    - >-
      Think about asset discovery (AWS Config, EASM, DNS/certificate logs),
      network exposure (public IPs, Security Groups, K8s Ingress), and
      identity/supply-chain exposure.
  answer: >
    1. **Discover Assets:** Inventory all public IPs, DNS records, TLS
    certificates, S3 buckets, IAM principals, and EKS Ingresses using AWS
    Config, Cloud Asset Inventory/CSPM, and external attack surface monitoring
    (EASM).

    2. **Identify High-Risk Exposure:** Flag `0.0.0.0/0` security group rules on
    non-HTTP ports (SSH, databases, K8s API), public S3 buckets, unauthenticated
    admin UIs, and stale IAM access keys.

    3. **Shrink Exposure:** Move internal services behind private subnets/VPN or
    identity-aware proxies, restrict K8s API access to private/allowlisted CIDRs,
    delete unused resources, and switch to minimal distroless images.

    4. **Continuous Monitoring:** Enable CSPM drift alerts, automated external
    port scanning, and CI/CD gates that block overly permissive ingress or
    security group changes.
---

## Beginner

The **attack surface** is the sum of all potential entry points and exposed components an attacker can probe or interact with to compromise a system. It spans public APIs, open network ports, web applications, human and machine identities, cloud storage buckets, third-party dependencies, and administrative interfaces.

It is important to distinguish between **attack surface** and **vulnerability**:
- **Attack surface** is *what can be reached or attacked* (e.g., a public SSH port or an exposed `/admin` API).
- **Vulnerability** is *a weakness* that might be exploited through that surface (e.g., an outdated OpenSSH version or a broken authorization check).

Even if a service has no known vulnerabilities today, minimizing unnecessary exposure shrinks the paths an attacker can use when the next zero-day is disclosed.

```mermaid
flowchart TD
  Internet["Internet / Untrusted Actors"] --> Edge["Public APIs, Load Balancers, DNS"]
  Internet --> Cloud["Exposed S3, Public K8s API, Admin UIs"]
  Edge --> App["App Endpoints, Auth Flows, Dependencies"]
  App --> Identity["IAM Roles, Service Accounts, API Keys"]
  style Cloud fill:#fef2f2,stroke:#dc2626
```

## Intermediate

In modern cloud-native environments, the attack surface is dynamic—every new microservice, Terraform module, S3 bucket, or npm dependency can silently expand exposure. My objective as a security engineer is to **minimize unnecessary exposure**, **understand how reachable assets connect to sensitive systems**, and **continuously monitor for new attack paths**.

### Dimensions of Attack Surface

| Surface Layer | Common Exposures | Reduction Controls |
| --- | --- | --- |
| **Network & Edge** | Open security groups (`0.0.0.0/0`), public databases, exposed K8s API | Private subnets, WAF, strict ingress allowlists, identity-aware proxies |
| **Application & API** | Deprecated API versions, debug endpoints, verbose errors | API gateway inventory, deprecation lifecycle, schema validation |
| **Identity & Access** | Unused IAM users, static keys, over-privileged service accounts | Automated credential pruning, IRSA/Pod Identity, least privilege |
| **Software & Runtime** | Bloated base images, unmaintained libraries, shell tools in pods | Distroless images, SBOMs, vulnerability & dependency scanning |

### Common Mistakes
- **Focusing only on perimeter IPs:** Stolen developer tokens, third-party SaaS webhooks, and compromised CI/CD runners are part of your attack surface even if no firewall port is open.
- **One-time pentests without continuous discovery:** Shadow buckets and temporary debug ingresses frequently appear between annual audits.

## Worked Example

For an **AWS EKS** cluster, an unhardened deployment often exposes public ingress endpoints, a public Kubernetes API server, bloated container images, misconfigured S3 buckets, and privileged service accounts.

You can audit and shrink that surface systematically:

```bash
# 1. Check for Services accidentally exposed via LoadBalancer or NodePort
kubectl get svc --all-namespaces -o wide | grep -E "LoadBalancer|NodePort"

# 2. Find pods running with privileged securityContext or hostNetwork
kubectl get pods --all-namespaces -o json | jq -r '
  .items[] | select(
    .spec.hostNetwork == true or
    (.spec.containers[]? | .securityContext.privileged == true)
  ) | "\(.metadata.namespace)/\(.metadata.name)"
'
```

Pair these checks with **CSPM** (e.g., AWS Security Hub / Wiz / Prowler), **External Attack Surface Monitoring (EASM)** for public DNS/IP drift, and **CI/CD policy-as-code** (OPA/Conftest) so public exposures are blocked before merge.
