---
slug: infrastructure-as-code
number: 104
title: Infrastructure as Code
track: apis-iac
summary: >-
  IaC defines infrastructure declaratively or programmatically in version
  control, enabling reviews, repeatability, and drift detection.
prerequisites:
  - ci-cd
related:
  - terraform
  - helm-charts
  - secrets-management
quiz:
  beginner:
    - question: >-
        What is the core benefit of Infrastructure as Code (IaC) over clicking
        in a cloud console?
      options:
        - It eliminates the need for cloud billing accounts
        - It guarantees zero latency across regions
        - >-
          Infrastructure changes are version-controlled, peer-reviewed,
          repeatable, and auditable
        - It removes the need for IAM permissions
      answer: 2
      explanation: >-
        Storing infrastructure definitions in Git lets teams review pull
        requests, reproduce identical staging/prod environments, and audit who
        changed what.
    - question: What is the difference between declarative IaC and imperative scripts?
      options:
        - There is no difference
        - >-
          Declarative IaC only works for databases; imperative scripts only work
          for DNS
        - Imperative scripts cannot be stored in Git
        - >-
          Declarative IaC describes the desired end state and lets the tool
          compute the diff; imperative scripts list step-by-step commands to run
      answer: 3
      explanation: >-
        Declarative tools (like Terraform or CloudFormation) compare desired
        state against actual state and converge idempotently, whereas imperative
        scripts must manually handle 'already exists' or partial failures.
    - question: What is 'configuration drift' in IaC?
      options:
        - >-
          When live cloud resources diverge from the IaC repository due to
          manual console edits or out-of-band scripts
        - When a server's clock is 10 ms fast
        - When a container image is compressed
        - When a DNS TTL expires
      answer: 0
      explanation: >-
        Manual hotfixes in the cloud console create drift—the live environment
        no longer matches Git, risking surprise overwrites on the next IaC
        apply.
  intermediate:
    - question: Why is idempotency critical for IaC tools?
      options:
        - So resources are deleted and recreated on every run
        - >-
          So running the same apply twice produces the exact same infrastructure
          without duplicating resources or failing
        - So secrets are printed in plain text
        - So CI pipelines can skip the plan step
      answer: 1
      explanation: >-
        Idempotency ensures re-running IaC after a partial failure or routine
        check converges cleanly without creating duplicate VPCs or failing on
        existing buckets.
    - question: >-
        What happens if an engineer modifies a security group rule directly in
        the AWS console ('ClickOps') during an incident and forgets to update
        Git?
      options:
        - Terraform automatically commits the console change back to Git
        - The cloud provider locks the repository
        - >-
          The next scheduled IaC apply will detect drift and revert the
          emergency rule, potentially re-triggering the incident
        - Nothing; IaC ignores security groups
      answer: 2
      explanation: >-
        Because declarative IaC treats Git as the source of truth, unrecorded
        console edits will be overwritten on the next apply unless imported or
        reconciled into code.
    - question: >-
        How should secrets (database passwords, API keys) be handled in an IaC
        repository?
      options:
        - Hardcoded in `terraform.tfvars` committed to Git
        - Base64-encoded in variables.tf
        - Stored in README.md
        - >-
          Referenced from a secret manager (e.g., KMS/Vault/AWS Secrets Manager)
          or injected at runtime, never committed in plaintext
      answer: 3
      explanation: >-
        Git history is permanent and Base64 is not encryption; secrets must live
        in a dedicated secret manager with IAM-controlled access.
scenario:
  prompt: >
    During a P1 incident, an on-call engineer opens the cloud console and
    manually adds an ingress rule to the production load balancer security group
    and bumps the RDS instance size from `db.r6g.large` to `db.r6g.xlarge`.

    Two days later, a routine CI/CD IaC deployment runs for an unrelated tag
    change—and suddenly reverts both the security group rule and the RDS
    instance size, causing a second outage.


    Explain why this happened and design an IaC workflow that handles both
    normal changes and emergency hotfixes safely.
  hints:
    - Think about configuration drift and why scheduled drift detection matters.
    - >-
      Consider how emergency changes should be reconciled into Git (and guarded
      with plan review).
  answer: >
    - **Why it happened:** The console edits created **configuration drift**
    between live cloud state and the Git IaC definitions. The next IaC apply saw
    the live resources didn't match Git and reverted them back to the declared
    state.


    **Safe IaC workflow**

    1. **Always run `plan` before `apply`:** Require PR-based `plan` output
    review (and block automated `apply` if unexpected destructive/modify diffs
    appear).

    2. **Scheduled drift detection:** Run a nightly `plan -detailed-exitcode`
    job that alerts the team whenever live infrastructure differs from Git.

    3. **Restrict console write access:** Make production console access
    read-only by default, with audited break-glass elevation for true
    emergencies.

    4. **Post-incident reconciliation:** As part of the incident closure
    checklist, immediately backport any break-glass console changes into IaC (or
    `import` them) and run `plan` to confirm zero diff before normal deploys
    resume.
---

## Beginner

**Infrastructure as Code (IaC)** is the practice of defining servers, networks, databases, DNS records, and permissions in machine-readable files stored in version control—rather than clicking through cloud web consoles.

**Analogy:** Instead of telling a chef verbally how to improvise a dish every night, you write down an exact recipe. Anyone can review the recipe, test it in a practice kitchen (staging), and bake the exact same dish in production.

```mermaid
flowchart LR
  Git["Git Repo: Desired State"] --> PR["Pull Request + Plan Diff"]
  PR -->|"Approved"| Apply["CI/CD Apply"]
  Apply --> Cloud["Live Cloud Resources"]
  Drift["Nightly Drift Check"] -->|"Compare"| Cloud
  Drift -->|"Alert if diff != 0"| Team["Reconcile Drift in Git"]
```

### Declarative vs. imperative IaC
- **Declarative (Terraform, CloudFormation, Kubernetes YAML):** You declare *what* you want ("3 replicas, 1 private subnet"). The engine figures out how to reach that state.
- **Imperative (bash scripts, raw SDK calls):** You write *how* to do it step by step ("create subnet, then attach gateway"). Hard to re-run safely if step 3 fails.
- **Configuration drift:** When someone manually edits live cloud settings in the web console, the live environment drifts away from what is declared in Git—causing the next IaC run to overwrite or conflict with those manual changes.

## Intermediate

IaC brings software engineering discipline to infrastructure, but it also introduces **blast-radius risks**: a two-line typo in an IaC PR can destroy a production database if not guarded by plan reviews and state protections.

### Trade-offs and failure modes
- **Configuration drift:** Manual console edits ("ClickOps") cause live state to diverge from Git. The next IaC apply silently reverts those edits unless detected and reconciled first.
- **Monolithic blast radius:** Putting VPCs, databases, and app ECS services in one giant IaC root means a typo in an app change can lock or accidentally recreate shared stateful resources. Split into layered stacks (Networking -> Data -> App).
- **Destructive replacements:** Changing certain attributes (like a subnet CIDR or RDS engine version) forces resource **destroy-and-recreate** rather than an in-place update. Always inspect `plan` output for `-/+` (destroy/replace).
- **Secret leakage in state/plan:** Even if you don't commit secrets to `.tf` files, IaC state files often store generated passwords or keys in plaintext—requiring encrypted remote state with strict IAM access.

### IaC operational practices

| Practice | Purpose | Typical implementation |
| --- | --- | --- |
| Layered state boundaries | Limits blast radius | Separate `network/`, `data/`, and `app/` stacks |
| PR `plan` comments | Catches unintended destroys | CI posts diff on every PR before merge |
| Drift detection | Catches manual console edits | Scheduled `plan` cron alerting on non-empty diff |
| Policy as Code | Enforces security guardrails | OPA/Conftest checks blocking `0.0.0.0/0` SSH or unencrypted buckets |

### Common mistakes
- **Running `apply` from laptops:** Local applies bypass peer review, use inconsistent tool versions, and leave unmerged changes on someone's machine. Run applies from CI/CD.
- **Sharing one state file for staging and production:** Always isolate environment state completely.
- **Ignoring `prevent_destroy` on stateful resources:** Databases and KMS keys should have lifecycle/deletion protections enabled.

## Worked Example

Below is a declarative IaC snippet alongside a CI drift-detection workflow that catches manual console changes before they cause a surprise revert.

### Declarative resource with deletion guardrail (`storage.tf`)

```hcl
resource "aws_s3_bucket" "audit_logs" {
  bucket = "company-prod-audit-logs"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "audit_logs" {
  bucket = aws_s3_bucket.audit_logs.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}
```

### Automated drift detection in CI (`.github/workflows/iac-drift.yml`)

```yaml
name: IaC Drift Detection
on:
  schedule:
    - cron: "0 6 * * 1-5" # Weekdays at 06:00 UTC

jobs:
  detect-drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Initialize IaC
        run: terraform init -input=false
      - name: Check for drift
        id: plan
        run: |
          # Exit code 0 = no diff, 1 = error, 2 = drift detected
          set +e
          terraform plan -detailed-exitcode -input=false -no-color > plan.txt
          EXIT_CODE=$?
          set -e
          echo "exit_code=${EXIT_CODE}" >> "$GITHUB_OUTPUT"
          if [ "$EXIT_CODE" -eq 1 ]; then exit 1; fi
      - name: Alert on drift
        if: steps.plan.outputs.exit_code == '2'
        run: |
          echo "DRIFT DETECTED: Live cloud resources differ from Git!"
          cat plan.txt
          exit 1
```
