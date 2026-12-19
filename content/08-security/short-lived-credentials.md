---
slug: short-lived-credentials
number: 331
title: Short-Lived Credentials
track: security-engineering
summary: >-
  Dynamically issued, automatically expiring credentials (such as AWS STS
  tokens) that shrink the attacker exposure window.
prerequisites:
  - iam
related:
  - iam-roles-vs-static-keys
  - key-rotation
  - blast-radius
quiz:
  beginner:
    - question: What is the primary security benefit of short-lived credentials?
      options:
        - >-
          They expire automatically after a limited period, reducing the time an
          attacker can use them if stolen
        - They never require authentication
        - They bypass IAM permission checks
        - They can be safely committed to public GitHub repos
      answer: 0
      explanation: >-
        Short lifetimes cap the exposure window if a token or temporary
        credential is leaked.
    - question: >-
        How does an application running in AWS EKS obtain short-lived AWS
        credentials without static access keys?
      options:
        - Hardcoding an `AKIA...` key in the Dockerfile
        - >-
          Using workload identity (IRSA or EKS Pod Identity) to exchange a
          projected identity token for temporary AWS STS credentials
        - Storing the AWS root password in a ConfigMap
        - Disabling IAM completely
      answer: 1
      explanation: >-
        AWS STS dynamically issues temporary, auto-refreshing credentials bound
        to the pod's workload identity.
    - question: >-
        Do short-lived credentials prevent an attacker from misusing them while
        they are still valid?
      options:
        - Yes, attackers cannot use temporary tokens
        - Yes, STS tokens only work from localhost
        - >-
          No; short lifetimes only shrink the window, so you still need least
          privilege, auditing, and revocation controls
        - Yes, STS tokens cannot read S3
      answer: 2
      explanation: >-
        A 15-minute admin token can still do massive damage in 15 minutes;
        short lifetimes must be paired with scoped permissions and monitoring.
  intermediate:
    - question: >-
        How can an organization use short-lived credentials in CI/CD pipelines
        (e.g., GitHub Actions deploying to AWS)?
      options:
        - Store long-lived IAM user keys in repository variables
        - >-
          Use OIDC federation between GitHub Actions and AWS IAM so each job
          receives a scoped, temporary STS token without static secrets
        - Run deployments from a developer's laptop
        - Disable branch protection
      answer: 1
      explanation: >-
          OIDC federation eliminates static cloud keys in CI/CD and allows
          scoping trust policies to specific repos and branches (e.g., `main`).
    - question: >-
        If a temporary AWS STS credential is stolen from a compromised pod, what
        must you do beyond waiting for it to expire?
      options:
        - Nothing, just wait an hour
        - >-
          Attach a `DateLessThan` / `aws:TokenIssueTime` revocation policy to
          the role, terminate the compromised pod, and audit CloudTrail activity
        - Delete the entire AWS account
        - Reboot the developer's laptop
      answer: 1
      explanation: >-
        IAM roles can revoke already-issued STS sessions immediately by
        attaching a `RevokeOlderSessions` condition (`aws:TokenIssueTime`).
    - question: >-
        What operational failure occurs if a workload's credential TTL is set too
        short without proper refresh handling?
      options:
        - Tokens become permanent
        - >-
          Long-running jobs or stale SDK clients may fail with `ExpiredToken`
          errors if they do not refresh credentials before expiry
        - CPU usage drops to zero
        - DNS stops resolving
      answer: 1
      explanation: >-
          Use standard cloud SDK credential providers that automatically refresh
          temporary tokens before expiration.
scenario:
  prompt: >
    Your CI/CD pipeline currently deploys to AWS using a static IAM user access
    key (`AKIA...`) stored as a GitHub Actions secret, and your EKS pods read
    another static IAM key from a Kubernetes Secret.

    Design a migration to short-lived credentials for both CI/CD and EKS
    workloads, and explain how you would handle an emergency revocation.
  hints:
    - >-
      Use GitHub OIDC -> AWS STS for CI/CD, EKS Pod Identity / IRSA for pods,
      and `aws:TokenIssueTime` for immediate STS session revocation.
  answer: >
    1. **CI/CD (GitHub Actions):** Configure an AWS IAM OIDC Identity Provider
    for `token.actions.githubusercontent.com`. Create a deploy role whose trust
    policy restricts `sub` to your exact repo and `refs/heads/main`. Remove the
    static `AKIA...` secret.

    2. **EKS Workloads:** Enable EKS Pod Identity (or IRSA) so each pod's
    ServiceAccount exchanges its projected token for temporary STS credentials
    via the AWS SDK. Delete the static keys from Kubernetes Secrets.

    3. **Emergency Revocation & Validation:** If a temporary credential is
    compromised, attach an inline deny policy using `aws:TokenIssueTime` before
    the current timestamp to immediately invalidate active STS sessions, kill the
    compromised pod, and audit CloudTrail. Validate by checking CloudTrail
    `AssumeRoleWithWebIdentity` events and confirming old static keys are
    deactivated.
---

## Beginner

**Short-lived credentials** are temporary tokens or certificates that expire automatically after a limited lifetime (minutes or hours). Instead of embedding persistent passwords or static API keys that remain valid until someone remembers to rotate them, workloads and engineers request temporary, scoped credentials dynamically.

```mermaid
flowchart LR
  Pod["EKS Pod / CI Job"] -->|"1. Present OIDC / Workload Token"| STS["AWS STS / Vault"]
  STS -->|"2. Issue Temporary Scoped Creds (15m–1h)"| Pod
  Pod -->|"3. Access S3 / Secrets"| AWS["AWS Resource"]
```

For example, an application in **AWS EKS** uses workload identity to obtain temporary AWS credentials from **AWS STS**. There are no long-term AWS access keys stored in the container image, environment variables, or Kubernetes Secrets. Credentials expire automatically after a short window and are refreshed transparently by the AWS SDK through the authorized identity flow, eliminating manual key distribution and reducing the risk of accidental leaks in source control, CI logs, or container images.

## Intermediate

Short-lived credentials dramatically reduce the exposure window of stolen secrets, but they are **not a silver bullet**:
- **They do not prevent misuse while valid:** An attacker who steals a 1-hour `AdministratorAccess` STS token can still delete production data in seconds. Pair short lifetimes with **least privilege**, **auditing**, and **revocation controls**.
- **Refresh handling matters:** Always use official SDK credential chains that refresh tokens asynchronously before expiration so long-running jobs do not fail mid-flight.
- **Trust policy scoping is critical:** OIDC federation for CI/CD or Kubernetes must restrict both `aud` and `sub` (repo/branch or namespace/ServiceAccount) so untrusted workloads cannot request tokens.

### Where to Apply Short-Lived Credentials

| Context | Static Pattern (Avoid) | Short-Lived Pattern (Prefer) |
| --- | --- | --- |
| **CI/CD Pipelines** | Static `AWS_ACCESS_KEY_ID` in CI secrets | OIDC federation -> temporary STS role |
| **Kubernetes Pods** | Static keys in K8s `Secret` | EKS Pod Identity / IRSA |
| **Human Prod Access** | Permanent IAM user keys | SSO + FIDO2 MFA -> time-bound role assumption |
| **Internal mTLS** | Multi-year shared certs | Short-lived SPIFFE/cert-manager certs (hours/days) |

### Validation
Verify in CloudTrail that workloads and CI runners authenticate via `AssumeRoleWithWebIdentity` or EKS Pod Identity rather than static `AKIA...` IAM user keys, and test emergency STS revocation via `aws:TokenIssueTime` in staging.

## Worked Example

To restrict CI/CD short-lived credentials to a specific repository and branch using GitHub Actions OIDC and AWS IAM:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:acme/payments-svc:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

If a temporary STS session is ever compromised, attach an IAM deny statement with `DateLessThan: { "aws:TokenIssueTime": "<current-utc-timestamp>" }` to revoke all previously issued tokens immediately.
