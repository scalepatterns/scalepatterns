---
slug: blast-radius
number: 342
title: Blast Radius
track: security-engineering
summary: >-
  Limiting the maximum damage a single compromised identity, pod, or service can
  cause through isolation and scoped permissions.
prerequisites:
  - least-privilege
related:
  - network-segmentation
  - iam-roles-vs-static-keys
  - defense-in-depth
quiz:
  beginner:
    - question: What does "blast radius" mean in security engineering?
      options:
        - The physical size of a data center fire
        - >-
          The extent of damage or disruption that can result from a single
          failure or compromise
        - The latency of a database query
        - The number of lines in a Terraform file
      answer: 1
      explanation: >-
        Minimizing blast radius ensures that compromising one component cannot
        easily cascade into unrelated systems or customer data.
    - question: >-
        What is the best design question to ask when evaluating blast radius for
        a microservice?
      options:
        - "How fast is the CPU?"
        - "If this component is compromised, what else can the attacker reach?"
        - "What programming language does it use?"
        - "How many unit tests does it have?"
      answer: 1
      explanation: >-
        Tracing reachable secrets, IAM roles, network endpoints, and data stores
        from a single compromised component reveals its true blast radius.
    - question: >-
        Which practice directly reduces blast radius across cloud environments?
      options:
        - Running dev, staging, and production in the same AWS account and VPC
        - >-
          Separating accounts/environments, scoping per-service IAM roles, and
          enforcing network segmentation
        - Using one shared admin database password for all services
        - Mounting Docker socket into every Kubernetes pod
      answer: 1
      explanation: >-
        Account, network, and identity isolation prevent a compromise in a
        low-trust dev service from reaching production data.
  intermediate:
    - question: >-
        If one Kubernetes pod is compromised via an RCE vulnerability, which
        controls prevent it from compromising other workloads in the cluster?
      options:
        - >-
          Non-root/unprivileged securityContext, read-only rootfs, dedicated
          ServiceAccount with minimal RBAC, per-pod IAM role (IRSA/Pod
          Identity), and NetworkPolicies
        - Placing all pods in the `default` namespace with `cluster-admin`
        - Sharing `/var/run/docker.sock` across pods
        - Disabling resource limits
      answer: 0
      explanation: >-
        Hardened pod security contexts block host escape, while scoped RBAC,
        IRSA, and NetworkPolicies block lateral movement across APIs and
        network.
    - question: >-
        Why do organizations use separate AWS accounts (e.g., AWS Organizations
        with dev, staging, prod, and security-archive accounts)?
      options:
        - To make billing harder
        - >-
          AWS accounts provide strong IAM, billing, API-quota, and network
          isolation boundaries that contain blast radius far better than tags or
          namespaces alone
        - Because IAM roles cannot exist in a single account
        - To disable CloudTrail
      answer: 1
      explanation: >-
        A wildcard IAM mistake or compromised admin in a dev account cannot
        touch production resources when accounts are separated and governed by
        SCPs.
    - question: >-
        How does multi-tenant data isolation reduce blast radius in SaaS
        databases?
      options:
        - >-
          By enforcing tenant-scoped credentials/row-level security (or
          per-tenant encryption keys/schemas) so a bug in one request cannot
          dump all tenants
        - By storing all tenants' data in public S3 buckets
        - By using sequential integer IDs
        - By caching responses without tenant keys
      answer: 0
      explanation: >-
        Database-level tenant isolation (like Postgres RLS or per-tenant KMS
        keys) contains the impact of application-layer bugs.
scenario:
  prompt: >
    Your company runs staging and production workloads in the same AWS account
    and the same EKS cluster, sharing a single RDS Postgres instance and a
    wildcard Secrets Manager policy. A staging debug pod is compromised via an
    exposed dev tool.

    Analyze the current blast radius and propose an architecture to isolate
    staging, production, and individual services.
  hints:
    - >-
      Address AWS account separation, EKS cluster/namespace isolation, per-app
      IAM roles & DB credentials, and NetworkPolicies.
  answer: >
    1. **Current Blast Radius:** Compromising a single staging pod gives the
    attacker potential access to production secrets, the shared RDS instance,
    and production pods in the same cluster—a total-environment compromise.

    2. **Account & Cluster Isolation:** Move staging and production into
    **separate AWS accounts** under AWS Organizations (with Service Control
    Policies) and separate EKS clusters + RDS instances.

    3. **Workload & Identity Isolation:** Give each microservice its own
    Kubernetes `ServiceAccount`, dedicated least-privilege IAM role (IRSA/Pod
    Identity) scoped to its own secret ARNs, and dedicated database user.

    4. **Network & Runtime Isolation:** Enforce `NetworkPolicy` default-deny,
    disable IMDSv1 (`hop-limit=1`), and run pods under `restricted` Pod Security
    Standards (non-root, no privilege escalation) so a single pod compromise
    stays contained.
---

## Beginner

**Blast radius** is the extent of damage or disruption that can result from a single failure or security compromise. In security engineering, minimizing blast radius ensures that if one identity, container, or service is compromised, the attacker cannot easily pivot to unrelated systems or sensitive data.

Whenever you review an architecture, ask:
**"If this component is compromised, what else can the attacker reach?"**

```mermaid
flowchart LR
  Pod["Compromised Pod"] -->|"Blocked"| OtherNS["Other Namespaces (NetworkPolicy + RBAC)"]
  Pod -->|"Blocked"| OtherIAM["Other Cloud Secrets (Per-Pod IRSA)"]
  Pod -->|"Blocked"| Host["Host Node (Non-root + No HostPath)"]
  Pod -->|"Contained"| Own["Only Own Scoped Resources"]
```

If one Kubernetes pod is compromised, blast-radius controls should prevent it from:
- Reading secrets or config maps belonging to other workloads.
- Assuming unrelated cloud IAM roles or accessing the underlying node's IMDS.
- Reaching unnecessary internal services or production databases over the network.
- Modifying other namespaces or escaping to the host node.

A useful design question is: **"If this component is compromised, what else can the attacker reach?"**

## Intermediate

Blast radius is reduced by stacking **structural boundaries** across every layer so no single flaw cascades into a full-environment compromise:

| Boundary Layer | Blast Radius Control | What It Contains |
| --- | --- | --- |
| **Cloud Organization** | Separate AWS accounts (dev / prod / security) + SCPs | Prevents staging compromise from touching prod |
| **Identity** | Per-service IAM roles, per-service DB users, short-lived tokens | Limits compromised credentials to one service |
| **Network** | VPC isolation, Security Groups, Kubernetes `NetworkPolicy` | Blocks lateral movement to unrelated services |
| **Compute** | Non-root containers, seccomp, `restricted` PSS, VMs for untrusted code | Prevents container-to-host escape |

### Common Mistakes and Validation
- **Using Kubernetes namespaces as a hard multi-tenant boundary without NetworkPolicies, RBAC, or PSS:** By default, namespaces only organize names—pods can still talk across namespaces and abuse shared node roles.
- **Sharing a single database superuser across all microservices:** Any SQL injection in one minor service exposes every service's tables.
- **Validation:** Perform assumed-compromise checks in staging (`kubectl auth can-i`, IMDS reachability tests, and cross-namespace network probes) to prove a compromised pod stays contained and cannot pivot laterally to other workloads.

## Worked Example

To verify blast radius from a pod's perspective, run an automated "assumed-compromise" audit in staging:

```bash
# 1. Check what Kubernetes API actions the pod's ServiceAccount can perform
kubectl auth can-i --list --as=system:serviceaccount:orders:orders-api -n orders

# 2. Verify the pod cannot access another namespace's secrets
kubectl auth can-i get secrets -n payments --as=system:serviceaccount:orders:orders-api
# Expected: no

# 3. Verify IMDSv1/host-role access is blocked from inside the pod
kubectl exec -n orders deploy/orders-api -- curl -s -m 2 http://169.254.169.254/latest/meta-data/
# Expected: timeout / blocked
```
