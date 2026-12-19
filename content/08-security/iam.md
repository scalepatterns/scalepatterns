---
slug: iam
number: 68
title: IAM
track: security
summary: >-
  Identity and access management defines who or what can perform specific
  actions on resources under least privilege.
prerequisites: []
related:
  - secrets-management
  - oauth
  - encryption-at-rest
quiz:
  beginner:
    - question: What does the principle of least privilege mean in IAM?
      options:
        - >-
          A principal is granted only the minimum permissions required to
          perform its task
        - Every user should have administrator access during business hours
        - Permissions are checked only when a user creates an account
        - All services share a single root credential for simplicity
      answer: 0
      explanation: >-
        Least privilege limits each user or service role to the exact actions
        and resources it needs, minimizing the damage if an identity is
        compromised.
    - question: >-
        In most cloud IAM systems, what happens if a principal has both an
        explicit Allow and an explicit Deny for the same action?
      options:
        - The Allow overrides the Deny
        - The explicit Deny always wins
        - The system prompts an administrator in real time
        - The most recently created policy wins
      answer: 1
      explanation: >-
        IAM evaluation follows default-deny, then explicit-deny-always-wins. An
        explicit Deny overrides any Allow across identity, resource, or
        organization policies.
    - question: >-
        Why should workloads use short-lived IAM roles instead of long-lived
        static access keys?
      options:
        - IAM roles bypass audit logging
        - Static keys cannot access object storage
        - >-
          Roles automatically issue temporary credentials that expire and do not
          need manual rotation
        - Roles allow anonymous public access
      answer: 2
      explanation: >-
        IAM roles vend short-lived STS tokens automatically, eliminating static
        keys on disk and limiting exposure if a token is leaked.
  intermediate:
    - question: What is the purpose of an IAM permission boundary?
      options:
        - To encrypt network packets between VPCs
        - To automatically scale database read replicas
        - To replace TLS certificates on load balancers
        - >-
          To cap the maximum permissions a delegated role can ever exercise,
          even if its attached policy grants more
      answer: 3
      explanation: >-
        A permission boundary sets an upper bound on effective permissions
        (intersection of identity policy and boundary), preventing privilege
        escalation when teams create their own roles.
    - question: >-
        How do Attribute-Based Access Control (ABAC) policies scale better than
        pure Role-Based Access Control (RBAC) in multi-tenant platforms?
      options:
        - >-
          ABAC uses resource and principal tags (e.g., team=billing) so one
          policy covers new resources without editing policies per tenant
        - ABAC disables authentication checks for internal traffic
        - ABAC stores all permissions in browser cookies
        - ABAC requires zero tag hygiene
      answer: 0
      explanation: >-
        ABAC evaluates attributes/tags dynamically, reducing policy
        sprawl—though it requires strict controls over who can modify tags.
    - question: What is a 'confused deputy' attack in cross-account IAM roles?
      options:
        - A DNS cache poisoning attack against an authoritative nameserver
        - >-
          A shared third-party service is tricked into using its own IAM
          permissions to access a victim's resources because it did not verify
          an ExternalId
        - A user forgetting their MFA device
        - A SQL injection inside a login form
      answer: 1
      explanation: >-
        Without an ExternalId or source-account condition, an attacker can point
        a multi-tenant SaaS service at another customer's ARN, abusing the SaaS
        service's trusted role.
scenario:
  prompt: >
    A developer asks for `Action: "*"` and `Resource: "*"` on the production
    `checkout-worker` IAM role because "it needs to read orders from S3, write
    to DynamoDB, and decrypt with KMS, and we're not sure of the exact action
    names yet."

    Explain the risks of granting wildcard admin access here and design a safe,
    least-privilege IAM setup for `checkout-worker`.
  hints:
    - >-
      Consider what an attacker could do if `checkout-worker` suffers an RCE or
      SSRF vulnerability.
    - >-
      Scope both the `Action` list and the `Resource` ARNs, and consider KMS
      conditions.
  answer: >
    - **Risk:** If `checkout-worker` is compromised (via dependency bug, SSRF,
    or RCE), `Action: "*"` on `Resource: "*"` lets the attacker read all
    buckets, delete databases, create backdoor IAM users, and disable audit
    logs.


    **Least-privilege design:**

    1. **Scope actions per service:** Grant only `s3:GetObject` (not `s3:*`),
    `dynamodb:PutItem` / `dynamodb:UpdateItem` (not `dynamodb:DeleteTable`), and
    `kms:Decrypt`.

    2. **Scope resources by ARN:** Restrict S3 to
    `arn:aws:s3:::prod-orders-bucket/incoming/*`, DynamoDB to
    `arn:aws:dynamodb:us-east-1:123456789012:table/Orders`, and KMS to the
    specific CMK ARN.

    3. **Add conditions:** Require `kms:ViaService` or `aws:ResourceTag/env =
    prod` so the role cannot decrypt unrelated data.

    4. **Use staging Access Analyzer / CloudTrail:** Run the worker in staging
    first and generate the exact action list from observed API calls rather than
    guessing with `*`.
---

## Beginner

**Identity and Access Management (IAM)** is the system that controls **authentication** (who or what you are—a human user, service account, or workload) and **authorization** (which actions you are allowed to perform on which specific resources).

**Analogy:** Think of a hospital badge system. A receptionist's badge opens the front lobby and scheduling desk, a surgeon's badge opens the operating room, and nobody's badge opens every door and safe in the building unless they have a specific, audited reason.

```mermaid
flowchart TD
  Req["Principal sends API request"] --> AuthN{"Valid identity?"}
  AuthN -- "No" --> Deny401["Deny: Unauthenticated"]
  AuthN -- "Yes" --> ExpDeny{"Explicit Deny in any policy?"}
  ExpDeny -- "Yes" --> Deny403["Deny: Explicit Deny"]
  ExpDeny -- "No" --> Allow{"Explicit Allow + Conditions match?"}
  Allow -- "No" --> DefaultDeny["Deny: Default Deny"]
  Allow -- "Yes" --> Permit["Allow + Log to Audit Trail"]
```

### When to use IAM
- **Every service-to-service or cloud API call:** Assign a dedicated role to each microservice rather than sharing credentials across services.
- **Human access to production:** Enforce MFA, short-lived federated sessions (SSO), and break-glass escalation for emergencies.

### When not to rely on IAM alone
- **End-user application logic:** Fine-grained rules like "User A can edit Document X" belong in your application's authorization layer (or a policy engine like OPA/Cedar), not thousands of cloud IAM policies.

## Intermediate

IAM policy evaluation is **default-deny**: an action is permitted only if at least one applicable policy explicitly allows it, all conditions evaluate to true, and no policy explicitly denies it.

### Trade-offs and failure modes
- **RBAC vs. ABAC:** Role-Based Access Control (RBAC) is easy to audit ("who has the `BillingAdmin` role?") but leads to role explosion in large orgs. Attribute-Based Access Control (ABAC) uses tags (`team`, `env`, `tenant`) to scale cleanly, but fails catastrophically if users can freely edit their own or a resource's tags.
- **Over-privileged blast radius:** Granting `s3:*` or `iam:PassRole` on `*` often creates hidden privilege-escalation paths where a compromised worker can attach an admin role to a new compute instance.
- **Confused deputy problem:** Cross-account roles without `sts:ExternalId` or `aws:SourceAccount` conditions allow an attacker to trick a third-party service into acting on a victim's resources.
- **Policy propagation delay:** IAM changes can take seconds to minutes to propagate globally; never assume a revoked role fails instantaneously across all regions without testing.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Session / STS token TTL | `15–60 minutes` (humans), `1–12 hours` (workloads) | Limits window of stolen temporary credentials |
| Unused permission review | `30–90 days` | Prunes stale permissions via access advisor logs |
| Break-glass role TTL | `1–4 hours` with paging alert | Enables emergency incident response with full auditability |
| MFA enforcement | Mandatory for human prod access | Blocks credential-stuffing and phished passwords |

### Common mistakes
- **Using `Action: "*"` or `Resource: "*"` in production:** Always scope both action verbs and resource ARNs.
- **Sharing one IAM role across multiple microservices:** A vulnerability in one low-risk service exposes the databases of every other service sharing that role.
- **Forgetting `iam:PassRole` restrictions:** Allowing a developer to pass *any* role lets them launch a container with an admin role and escalate privileges.

## Worked Example

Below is a least-privilege IAM policy for a `checkout-worker` service that only needs to read order payloads from one S3 prefix, write to one DynamoDB table, and decrypt using a specific KMS key via DynamoDB/S3.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadIncomingOrdersOnly",
      "Effect": "Allow",
      "Action": [
        "s3:GetObject"
      ],
      "Resource": "arn:aws:s3:::prod-orders-bucket/incoming/*"
    },
    {
      "Sid": "WriteOrdersTableOnly",
      "Effect": "Allow",
      "Action": [
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:GetItem"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:123456789012:table/Orders"
    },
    {
      "Sid": "DecryptWithOrdersKmsKeyOnly",
      "Effect": "Allow",
      "Action": [
        "kms:Decrypt"
      ],
      "Resource": "arn:aws:kms:us-east-1:123456789012:key/11112222-3333-4444-5555-666677778888",
      "Condition": {
        "StringEquals": {
          "kms:ViaService": [
            "s3.us-east-1.amazonaws.com",
            "dynamodb.us-east-1.amazonaws.com"
          ]
        }
      }
    }
  ]
}
```

1. **Action scoping:** Only `s3:GetObject` is allowed—no `s3:PutObject`, `s3:DeleteObject`, or `s3:ListBucket`.
2. **Prefix & table scoping:** Access is pinned to `/incoming/*` and the `Orders` table ARN, not `*`.
3. **KMS condition:** `kms:ViaService` ensures the role can only use the key through S3 and DynamoDB in `us-east-1`, preventing direct decryption of arbitrary ciphertexts.
