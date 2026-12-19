---
slug: least-privilege
number: 323
title: Least Privilege
track: security-engineering
summary: >-
  Granting users, services, and workloads only the exact permissions required
  for their task and only for as long as needed.
prerequisites:
  - iam
related:
  - iam-roles-vs-static-keys
  - short-lived-credentials
  - blast-radius
quiz:
  beginner:
    - question: What is the principle of least privilege?
      options:
        - >-
          Users, services, and workloads receive only the permissions needed to
          perform their specific functions, for only as long as necessary
        - All engineers receive admin access on day one to move faster
        - Permissions are granted once and never reviewed
        - Every microservice shares one root IAM role
      answer: 0
      explanation: >-
        Least privilege minimizes the damage possible when an identity or
        workload is compromised by restricting both scope and duration.
    - question: >-
        An application only reads objects from one S3 bucket `app-assets`.
        Which IAM permission follows least privilege?
      options:
        - "`s3:*` on `*`"
        - "`s3:GetObject` on `arn:aws:s3:::app-assets/*`"
        - "`AdministratorAccess` with an explicit deny on EC2"
        - "`s3:PutObject` and `s3:DeleteBucket` on all buckets"
      answer: 1
      explanation: >-
        Scoping both the action (`s3:GetObject`) and the resource ARN prevents a
        compromised workload from modifying, deleting, or reading other buckets.
    - question: >-
        How does least privilege apply to Kubernetes ServiceAccounts?
      options:
        - Bind every ServiceAccount to `cluster-admin`
        - >-
          Grant each ServiceAccount only the specific namespace, API groups,
          resources, and verbs it genuinely needs, and disable token auto-mount
          when not needed
        - Store AWS root keys inside the ServiceAccount annotations
        - Share the `default` ServiceAccount across all workloads
      answer: 1
      explanation: >-
        Dedicated, narrowly scoped ServiceAccounts with `automountServiceAccountToken: false`
        where API access isn't needed prevent lateral movement via the K8s API.
  intermediate:
    - question: >-
        Why does time-bound (just-in-time) access matter in addition to
        resource scoping?
      options:
        - It makes IAM policies shorter to write
        - >-
          Standing privileges remain exposed 24/7; temporary elevation limits
          the window in which a compromised account can cause damage
        - It eliminates the need for audit logs
        - It disables MFA requirements
      answer: 1
      explanation: >-
        Least privilege covers both *what* you can access and *for how long*;
        JIT elevation removes standing administrative permissions.
    - question: How do you validate least privilege in an existing cloud estate?
      options:
        - Assume developers only use the permissions they asked for
        - >-
          Use IAM Access Analyzer, CloudTrail last-accessed data, automated
          policy linters in CI, and periodic entitlement reviews to prune unused
          permissions
        - Wait for an incident to reveal over-privileged roles
        - Grant wildcard permissions in staging and production
      answer: 1
      explanation: >-
        Comparing granted permissions against actual CloudTrail usage reveals
        unused wildcard permissions that can be safely tightened.
    - question: >-
        What is a common risk when granting `iam:PassRole` with a wildcard
        resource?
      options:
        - It only affects billing reports
        - >-
          A principal can pass a higher-privileged IAM role to a compute service
          (like EC2 or Lambda) and escalate privileges
        - It blocks STS token generation
        - It automatically enables encryption at rest
      answer: 1
      explanation: >-
        Unrestricted `iam:PassRole` is a classic cloud privilege-escalation path
        because it lets an attacker attach an admin role to a new workload.
scenario:
  prompt: >
    A billing microservice running on EKS currently uses a single shared IAM
    role with `s3:*`, `dynamodb:*`, and `secretsmanager:GetSecretValue` on `*`,
    and its Kubernetes ServiceAccount is bound to `cluster-admin`.

    How do you refactor this to enforce least privilege without breaking
    production?
  hints:
    - >-
      Consider observing actual API calls first (CloudTrail / IAM Access
      Analyzer) before tightening policies, and separating K8s RBAC from cloud
      IAM.
  answer: >
    1. **Audit Actual Usage:** Review CloudTrail and IAM Access Analyzer
    last-accessed reports for the billing role, and audit Kubernetes API calls
    from the billing ServiceAccount.

    2. **Scope Cloud IAM:** Replace the shared role with a dedicated role bound
    via EKS Pod Identity/IRSA. Restrict actions to exact operations (e.g.,
    `dynamodb:GetItem`, `dynamodb:PutItem`) and exact resource ARNs (specific
    table, bucket prefix, and billing secret ARN).

    3. **Scope Kubernetes RBAC:** Remove the `cluster-admin` binding. Create a
    dedicated ServiceAccount with only the namespace-scoped `Role` permissions
    required (or `automountServiceAccountToken: false` if it doesn't call the
    K8s API).

    4. **Validate & Prevent Regression:** Test in staging, roll out with canary
    monitoring for `AccessDenied` errors, and add CI policy checks that reject
    `*` resources or `cluster-admin` bindings.
---

## Beginner

The **principle of least privilege** means that users, services, and workloads receive only the minimum permissions needed to perform their specific functions, and only for as long as necessary.

If an application only needs to read objects from one S3 bucket, it should have `s3:GetObject` scoped to that bucket—not `s3:*` across all buckets. Similarly, in Kubernetes, a pod that never talks to the Kubernetes API should not even mount a ServiceAccount token, and one that does should have a namespace-scoped `Role` rather than `cluster-admin`.

```mermaid
flowchart LR
  Over["Over-Privileged: s3:* on *"] -->|"Pod compromised"| Breach["Reads/deletes ALL buckets"]
  Least["Least Privilege: s3:GetObject on arn:.../invoices/*"] -->|"Pod compromised"| Contained["Blast radius limited to invoice reads"]
```

**Key takeaway:** Least privilege does not stop every initial compromise, but it dramatically reduces the damage an attacker can do once an identity is compromised. Whether an attacker steals an employee's laptop session, exploits a vulnerable container, or extracts a CI/CD token, strict permission boundaries ensure they cannot pivot to unrelated production databases or cloud accounts.

## Intermediate

Implementing least privilege at scale requires combining **granular scoping**, **temporary access**, and **continuous entitlement hygiene**:

- **Granular IAM & RBAC:** Scope policies by exact action, exact resource ARN, and IAM condition keys (e.g., `aws:PrincipalTag`, `kms:ViaService`, `aws:RequestedRegion`).
- **Just-in-Time (JIT) Access:** Engineers should not hold standing production `Admin` or `kubectl` write access. Use temporary role assumption with approval and MFA for break-glass or operational tasks, with automatic expiration.
- **Periodic Entitlement Reviews:** Permissions accumulate over time ("privilege creep") as engineers change teams and services evolve. Use cloud last-accessed telemetry and automated reviews to prune unused permissions.

### Common Mistakes and Validation
- **Using `*` in `Resource` or `Action` for convenience:** Developers often ship `Resource: "*"` to unblock a build and never tighten it.
- **Ignoring indirect escalation permissions:** Permissions like `iam:PassRole`, `iam:CreatePolicyVersion`, or Kubernetes `pods/exec` and `secrets` read access can silently grant full admin control.
- **Sharing one role across multiple microservices:** If service A and service B share a role, a bug in A exposes all of B's data.
- **Validation:** Run AWS IAM Access Analyzer, `kubectl auth can-i --list`, and CI policy-as-code checks (OPA/Conftest) to reject wildcard permissions before deployment.

## Worked Example

Compare an overly broad IAM policy with a least-privilege policy for an EKS billing workload, plus a hardened Kubernetes ServiceAccount:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadOnlyInvoicesBucket",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::prod-billing-invoices/*"
    },
    {
      "Sid": "ReadBillingDbSecretOnly",
      "Effect": "Allow",
      "Action": ["secretsmanager:GetSecretValue"],
      "Resource": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/billing/db-*"
    }
  ]
}
```

In Kubernetes, pair this with `automountServiceAccountToken: false` if the pod does not need to call the Kubernetes API, and validate policies in CI using IAM Access Analyzer before deployment.
