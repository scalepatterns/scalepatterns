---
slug: network-segmentation
number: 337
title: Network Segmentation
track: security-engineering
summary: >-
  Dividing infrastructure into isolated zones with subnets, security groups,
  and Kubernetes NetworkPolicies to block lateral movement.
prerequisites:
  - trust-boundaries
related:
  - zero-trust
  - blast-radius
  - defense-in-depth
quiz:
  beginner:
    - question: What is the primary security goal of network segmentation?
      options:
        - To increase public IP usage
        - >-
          To reduce unnecessary connectivity, prevent lateral movement, and
          contain the impact of compromised systems
        - To replace application authentication
        - To disable TLS encryption
      answer: 1
      explanation: >-
        Segmentation ensures that if one tier or workload is compromised, it
        cannot freely connect to unrelated databases or internal services.
    - question: >-
        In an AWS + EKS architecture, where should application pods and
        databases typically live?
      options:
        - Both in public subnets with `0.0.0.0/0` ingress
        - >-
          Public load balancers in public subnets; application workloads and
          databases in private subnets with strict Security Groups and
          NetworkPolicies
        - Databases in public subnets for faster queries
        - All workloads on the same flat subnet without firewalls
      answer: 1
      explanation: >-
        Private subnets prevent direct internet reachability, while Security
        Groups and NetworkPolicies restrict east-west traffic.
    - question: >-
        What happens in Kubernetes by default if no `NetworkPolicy` exists in a
        namespace?
      options:
        - All pod-to-pod traffic is blocked
        - >-
          All pods can communicate freely with all other pods across namespaces
        - Only HTTPS traffic is allowed
        - Pods cannot resolve DNS
      answer: 1
      explanation: >-
        Kubernetes defaults to a flat, open pod network; you must apply a
        default-deny `NetworkPolicy` and explicitly allow required paths.
  intermediate:
    - question: >-
        Why does Kubernetes `NetworkPolicy` enforcement depend on the cluster's
        CNI plugin?
      options:
        - >-
          The Kubernetes API stores `NetworkPolicy` objects, but a CNI plugin
          that supports policy enforcement (e.g., Cilium, Calico, AWS VPC CNI
          network policy) must actually program the data plane
        - NetworkPolicies only work on Windows nodes
        - NetworkPolicies require disabling CoreDNS
        - NetworkPolicies only filter HTTP headers
      answer: 0
      explanation: >-
          If your CNI does not enforce NetworkPolicies, applying the YAML
          silently has zero effect—always verify enforcement with connectivity
          tests.
    - question: >-
        Why should network segmentation complement identity-based authorization
        rather than replace it?
      options:
        - >-
          Network isolation shrinks reachable attack paths, while
          identity-based authz (mTLS/JWT/IAM) verifies *who* is calling even
          within allowed network paths
        - Network segmentation cannot block TCP ports
        - Identity-based authz does not work over TLS
        - They are mutually exclusive
      answer: 0
      explanation: >-
        Allowed paths (like API -> DB) still need strong identity and authz so
        compromised callers cannot exceed their intended permissions.
    - question: >-
        How do you validate that segmentation rules actually work in production?
      options:
        - Read the Terraform file once
        - >-
          Run automated connectivity tests (verifying denied paths time out/fail
          and allowed paths succeed) and monitor VPC Flow Logs / Hubble network
          telemetry
        - Disable all egress traffic including DNS
        - Ping google.com from a developer laptop
      answer: 1
      explanation: >-
        Testing negative (blocked) paths and inspecting flow logs proves rules
        are enforced by the CNI and security groups.
scenario:
  prompt: >
    In your EKS cluster, a compromised marketing-blog pod in the `web` namespace
    was able to open a TCP connection directly to the `payments-postgres` RDS
    instance on port 5432 and also query the `admin-internal` pod in the
    `finance` namespace.

    Design a network segmentation architecture across AWS VPC and Kubernetes to
    prevent this lateral movement, and explain how you would verify it.
  hints:
    - >-
      Combine AWS VPC private subnets + Security Groups (referencing SG IDs, not
      broad CIDRs) with Kubernetes default-deny `NetworkPolicy` (allowing DNS +
      explicit ingress/egress), and verify CNI enforcement.
  answer: >
    1. **AWS VPC & Security Groups:** Place EKS worker nodes and RDS in private
    subnets. Configure the `payments-postgres` Security Group to allow port 5432
    **only** from the dedicated `payments-eks-nodes` Security Group (or Pod
    Security Group), never from `10.0.0.0/8` or the `web` nodes.

    2. **Kubernetes NetworkPolicies:** Verify the CNI supports NetworkPolicy
    (e.g., Cilium or AWS VPC CNI Network Policy). Apply a **default-deny**
    ingress and egress `NetworkPolicy` in `web` and `finance`, then add explicit
    allow rules (e.g., CoreDNS UDP/TCP 53, and only ingress-controller -> `web`).

    3. **Egress Controls:** Block pod egress to `169.254.169.254/32` (IMDS) and
    restrict unnecessary internet egress.

    4. **Validation:** Test from a `web` pod that `nc -zv payments-postgres 5432`
    and `curl admin-internal.finance.svc` fail/time out, while legitimate traffic
    passes, and monitor VPC Flow Logs / CNI flow telemetry for blocked attempts.
---

## Beginner

**Network segmentation** divides infrastructure into isolated security zones and strictly controls which components can communicate with each other. Its primary purpose is to **reduce unnecessary connectivity**, **prevent lateral movement**, and **contain the blast radius** if a single workload is compromised.

In a typical AWS + Kubernetes environment:
- **Public load balancers** sit in public subnets.
- **Application workloads** run in private subnets.
- **Databases** run in isolated private subnets with no public IP or internet route.
- **Security Groups** and **Kubernetes `NetworkPolicy`** rules restrict east-west traffic between tiers.

```mermaid
flowchart LR
  ALB["Public ALB (Public Subnet)"] -->|"HTTPS 443"| Web["Web Pods (Private Subnet)"]
  Web -->|"gRPC 8443 (Allowed)"| API["Orders API"]
  API -->|"Postgres 5432 (Allowed)"| DB["RDS Postgres (Isolated Subnet)"]
  Web -. "Blocked by SG & NetworkPolicy" .-> DB
```

Without segmentation, any single compromised container or developer endpoint on a flat network can scan internal ports, probe admin panels, and connect directly to production databases. Segmentation turns a flat network into compartmentalized zones with explicit, auditable allowlists.

## Intermediate

Network isolation shrinks the reachable attack surface, **but it must complement—not replace—identity-based authorization** (mTLS, IAM, RBAC). Even along an allowed network path, the receiving service must verify the caller's identity and permissions.

### Key Segmentation Nuances
- **Kubernetes defaults to allow-all:** Without a `NetworkPolicy`, any pod in any namespace can talk to any other pod. Start with a **default-deny** policy per namespace and explicitly allow only required ingress/egress (don't forget CoreDNS on port 53!).
- **CNI dependency:** Kubernetes `NetworkPolicy` objects do nothing unless your CNI plugin (e.g., Cilium, Calico, AWS VPC CNI with network policy enabled) enforces them.
- **Egress filtering:** Limiting outbound internet access prevents compromised pods from downloading exploit payloads or exfiltrating data to arbitrary C2 servers, and blocks pod access to cloud metadata (`169.254.169.254/32`).

### Common Mistakes and Validation
- **Allowing entire VPC CIDRs (`10.0.0.0/8`) in database Security Groups:** Reference specific source Security Group IDs or Pod Security Groups instead.
- **Forgetting DNS egress in default-deny policies:** Blocking UDP/TCP 53 to `kube-dns` breaks service discovery immediately.
- **Validation:** Run automated connectivity probes in staging confirming denied cross-namespace and pod-to-DB paths time out, and monitor VPC Flow Logs or Cilium Hubble for blocked traffic.

## Worked Example

A default-deny ingress/egress `NetworkPolicy` paired with an explicit allow rule for the `payments-api` pods:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-all
  namespace: payments
spec:
  podSelector: {}
  policyTypes: ["Ingress", "Egress"]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-payments-api-egress
  namespace: payments
spec:
  podSelector:
    matchLabels:
      app: payments-api
  policyTypes: ["Egress"]
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - protocol: UDP
          port: 53
    - to:
        - ipBlock:
            cidr: 10.20.4.0/24 # Dedicated RDS subnet only
      ports:
        - protocol: TCP
          port: 5432
```
