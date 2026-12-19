---
slug: iam-roles-vs-static-keys
number: 332
title: IAM Roles vs Static Keys
track: security-engineering
summary: >-
  Replacing long-lived static access keys with IAM roles and workload identity
  (IRSA / EKS Pod Identity) for cloud workloads.
prerequisites:
  - iam
related:
  - short-lived-credentials
  - least-privilege
  - secrets-management
quiz:
  beginner:
    - question: >-
        Why are IAM roles preferred over static IAM user access keys for cloud
        workloads?
      options:
        - IAM roles do not have permissions
        - >-
          IAM roles issue temporary credentials dynamically and eliminate the
          need to store, distribute, and manually rotate long-lived static keys
        - Static keys cannot access S3
        - IAM roles disable CloudTrail logging
      answer: 1
      explanation: >-
        Static keys (`AKIA...`) are long-lived secrets that frequently leak in
        code, logs, or container images; IAM roles provide short-lived STS
        credentials.
    - question: >-
        In AWS EKS, what mechanisms let a specific Kubernetes pod assume an IAM
        role without static keys?
      options:
        - Putting the root key in a ConfigMap
        - EKS Pod Identity or IAM Roles for Service Accounts (IRSA)
        - Sharing the EC2 node's admin profile with every pod on the node
        - Disabling RBAC
      answer: 1
      explanation: >-
        EKS Pod Identity and IRSA bind a Kubernetes ServiceAccount to a specific
        IAM role, isolating permissions per workload.
    - question: Are IAM roles automatically least-privileged?
      options:
        - Yes, AWS restricts all IAM roles to read-only by default
        - >-
          No; their permission policies and trust relationships must still be
          explicitly scoped to least privilege
        - Yes, roles cannot use wildcards
        - Yes, roles expire after 1 second
      answer: 1
      explanation: >-
        An IAM role with `AdministratorAccess` or a `Principal: "*"` trust
        policy is still dangerous; both trust and permission policies matter.
  intermediate:
    - question: >-
        Why is relying on the underlying EC2 worker node's IAM Instance Profile
        for all pods on an EKS node risky?
      options:
        - EC2 instance profiles cannot access DynamoDB
        - >-
          Every pod on that node can query IMDS and inherit the union of all
          permissions needed by any pod on the node
        - Instance profiles are slower than static keys
        - Instance profiles only work in us-east-1
      answer: 1
      explanation: >-
        Sharing the node role violates pod-level least privilege; use IRSA or
        EKS Pod Identity and set IMDSv2 hop limit to 1 so pods cannot reach the
        node's IMDS.
    - question: >-
        What is a "confused deputy" risk in an IAM role trust policy, and how do
        you prevent it?
      options:
        - >-
          Allowing an external service or cross-account principal to assume a
          role without scoping `aws:SourceArn`, `aws:SourceAccount`, or an
          `ExternalId`
        - Rotating keys every 30 days
        - Using KMS encryption on EBS volumes
        - Enabling CloudTrail multi-region logging
      answer: 0
      explanation: >-
        Without `SourceArn`/`SourceAccount` or `ExternalId` conditions, an
        attacker could trick a multi-tenant service into assuming your role.
    - question: >-
        When might a static API key still be unavoidable, and how should you
        manage it?
      options:
        - Never; delete all third-party integrations
        - >-
          For external legacy SaaS/vendors that lack OIDC/role federation—store
          it in a secrets manager, scope its permissions, rotate regularly, and
          alert on anomalous use
        - Commit it to a private Git repo
        - Store it in a browser cookie
      answer: 1
      explanation: >-
        When third-party vendors do not support OIDC or workload federation,
        manage static keys in a controlled secrets manager with rotation and
        auditing.
scenario:
  prompt: >
    Your EKS cluster has 15 microservices. Currently, 10 of them share the EC2
    worker node IAM role (which has broad S3, SQS, and RDS permissions), and the
    other 5 use static IAM user keys stored in Kubernetes Secrets.

    Explain how to migrate all 15 services to per-workload IAM roles and prevent
    pods from accessing the node's IMDS credentials.
  hints:
    - >-
      Use EKS Pod Identity or IRSA with scoped trust policies (`sub` /
      ServiceAccount) and set `http-put-response-hop-limit=1` with IMDSv2.
  answer: >
    1. **Enable Workload Identity:** Configure EKS Pod Identity (or IRSA) so
    each of the 15 microservices has its own Kubernetes `ServiceAccount` mapped
    to a dedicated, least-privilege IAM role.

    2. **Eliminate Static Keys:** Remove the 5 static IAM user keys from
    Kubernetes Secrets, verify pods pick up temporary STS credentials via the
    AWS SDK, and deactivate/delete the old IAM users.

    3. **Block Node Role Inheritance:** Enforce **IMDSv2** (`http-tokens:
    required`) with `http-put-response-hop-limit: 1` on all EKS worker node
    launch templates so containers cannot reach the EC2 node's instance
    profile, and strip application permissions from the node role.

    4. **Validate:** Run a test pod to confirm `169.254.169.254` is unreachable
    and verify in CloudTrail that each microservice authenticates under its own
    dedicated role ARN.
---

## Beginner

In cloud environments, workloads need credentials to call APIs like S3, Secrets Manager, or KMS. There are two fundamentally different approaches:
- **Static access keys:** Long-lived `AccessKeyId` + `SecretAccessKey` pairs tied to an IAM user. They must be stored, distributed, and rotated manually, and if leaked in Git or logs, they stay valid until revoked.
- **IAM roles:** Identities that provide **temporary, automatically rotated credentials** via AWS STS when assumed by an authorized principal (such as an EKS pod, EC2 instance, or GitHub Actions job).

```mermaid
flowchart LR
  Static["Static IAM User Keys"] -->|"Stored in .env / K8s Secret"| Leak["Long-lived if leaked"]
  Role["IAM Role (Workload Identity)"] -->|"Short-lived token exchange"| Temp["Scoped, auto-expiring creds"]
```

For cloud workloads, **IAM roles and workload identity** are strongly preferred because they eliminate secret distribution risks, expire automatically, and support centrally managed permissions and detailed auditing in CloudTrail across every service, cluster, and environment.

## Intermediate

Switching from static keys to IAM roles does **not** automatically make a workload secure. You must still harden both sides of the role:
1. **Permission Policy:** What actions and resources the role can access (least privilege).
2. **Trust Policy:** *Who* is allowed to assume the role (and under what conditions, such as `aws:SourceArn` or exact OIDC `sub`).

### Comparing Workload Identity Options on AWS EKS

| Pattern | How It Works | Security Notes |
| --- | --- | --- |
| **EC2 Node Instance Profile** | All pods on the node share the node's role via IMDS | Avoid for apps; violates pod isolation |
| **IRSA (OIDC)** | ServiceAccount JWT exchanged with STS via OIDC provider | Scope trust policy to exact `namespace:serviceaccount` |
| **EKS Pod Identity** | EKS agent delivers scoped credentials to mapped ServiceAccount | Simpler cross-cluster management, supports session tags |

### Common Mistakes and Validation
- **Overly broad trust policies:** Allowing `system:serviceaccount:*:*` in an IRSA trust policy lets *any* pod in the cluster assume the role.
- **Leaving IMDSv1 or hop-limit 2 enabled on EKS nodes:** Even with IRSA configured, a pod with SSRF or shell access can fall back to querying `169.254.169.254` to steal the node's IAM role unless `hop-limit=1` and IMDSv2 are enforced.
- **Validation:** Audit IAM Access Analyzer for active static keys, verify `http-put-response-hop-limit=1` on node groups, and confirm pods cannot assume roles belonging to other namespaces.

## Worked Example

A scoped IRSA trust policy ensures **only** the `payments-api` ServiceAccount in the `payments` namespace can assume the role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::123456789012:oidc-provider/oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE123"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE123:aud": "sts.amazonaws.com",
          "oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE123:sub": "system:serviceaccount:payments:payments-api"
        }
      }
    }
  ]
}
```

Pair this with `http-tokens: required` and `http-put-response-hop-limit: 1` on EKS node groups, and validate in CI that no `aws_iam_access_key` resources exist in Terraform.
