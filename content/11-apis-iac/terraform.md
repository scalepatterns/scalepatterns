---
slug: terraform
number: 105
title: Terraform
track: apis-iac
summary: >-
  Terraform uses providers and modules to define resources, calculates an
  execution plan, and tracks managed infrastructure in state.
prerequisites:
  - infrastructure-as-code
related:
  - helm-charts
  - secrets-management
  - ci-cd
quiz:
  beginner:
    - question: What is the purpose of the Terraform state file (`terraform.tfstate`)?
      options:
        - >-
          To map your HCL configuration to real-world cloud resource IDs and
          track metadata/dependencies
        - To store application unit test results
        - To replace Git for source code
        - To compile Go binaries
      answer: 0
      explanation: >-
        Terraform state records which real cloud resources correspond to your
        `.tf` blocks so `plan` can compute diffs, updates, and deletions
        accurately.
    - question: What does `terraform plan` do?
      options:
        - Immediately deletes and recreates all cloud resources
        - >-
          Compares desired HCL config against state and live cloud APIs to
          preview what will be created, updated, or destroyed
        - Uploads Docker images to a registry
        - Rotates IAM access keys
      answer: 1
      explanation: >-
        `terraform plan` is a dry-run diff showing exact actions (`+ create`, `~
        update`, `- destroy`) before any real infrastructure changes occur.
    - question: >-
        Why should `terraform.tfstate` NEVER be stored locally on a developer
        laptop or committed to Git?
      options:
        - Because `.tfstate` files are unreadable JSON
        - Because Terraform refuses to run if `.tfstate` is in Git
        - >-
          Because team members will overwrite each other's changes, and state
          files often contain sensitive values in plaintext
        - Because local disks cannot store JSON
      answer: 2
      explanation: >-
        Shared teams need a remote, encrypted backend with locking so two
        applies never race and secrets in state are protected by IAM.
  intermediate:
    - question: >-
        What happens if two CI jobs run `terraform apply` against the same state
        simultaneously WITHOUT state locking?
      options:
        - Terraform merges both plans automatically
        - Only the smaller change is applied
        - The cloud provider pauses one job for 24 hours
        - >-
          Both runs read stale state, race to create/modify the same resources,
          and can corrupt the state file
      answer: 3
      explanation: >-
        Without a distributed lock (e.g., S3 lockfile/DynamoDB or Terraform
        Cloud locking), concurrent applies corrupt state and leave orphaned or
        conflicting resources.
    - question: What is the purpose of a Terraform module?
      options:
        - >-
          To package reusable, opinionated groups of resources (e.g., a standard
          VPC or service) with clean input variables and outputs
        - To disable provider authentication
        - To bypass `terraform init`
        - To run SQL migrations
      answer: 0
      explanation: >-
        Modules encapsulate best-practice defaults (encryption, tagging, IAM) so
        product teams compose infrastructure safely without copy-pasting
        hundreds of lines.
    - question: >-
        When you rename a resource block in HCL (e.g., `aws_s3_bucket.logs` ->
        `aws_s3_bucket.audit_logs`), what will Terraform plan by default?
      options:
        - 'Nothing, it detects the rename automatically'
        - >-
          Destroy the old bucket and create a new one, unless you use a `moved`
          block or `terraform state mv`
        - Rename the bucket in place with zero downtime
        - Ignore the new block
      answer: 1
      explanation: >-
        Terraform keys resources by their HCL address; renaming the block looks
        like deleting the old resource and creating a new one unless you declare
        a `moved` block.
scenario:
  prompt: >
    Two engineers merge separate Terraform PRs within 10 seconds of each other,
    triggering two parallel CI `terraform apply` runs on the same production
    state stored in S3 without locking.

    Shortly after, `terraform plan` fails with resource-already-exists errors
    and missing state entries.

    Additionally, another engineer refactored `module.app` to
    `module.payments_app` and is about to merge a plan showing `- destroy` and
    `+ create` on the production RDS database.


    Explain how to fix both problems safely.
  hints:
    - Address remote state locking and CI concurrency.
    - >-
      Use `moved` blocks (or `state mv`) for refactoring without destroying
      stateful resources.
  answer: >
    1. **Enable remote state locking + encryption:** Configure an encrypted
    remote backend with locking (e.g., S3 with `use_lockfile = true` or DynamoDB
    lock table, or GCS/Terraform Cloud) AND add a CI concurrency group
    (`concurrency: prod-tf-apply`) so applies serialize cleanly.

    2. **Recover corrupted/diverged state:** Inspect the state
    backups/versioning in S3, `terraform import` any created-but-untracked
    resources, and run `terraform plan` until the diff is clean.

    3. **Prevent accidental RDS destruction on refactor:** Reject the PR showing
    `destroy` on RDS. Add a declarative `moved { from = module.app to =
    module.payments_app }` block in HCL, re-run `terraform plan`, and verify it
    shows **0 destroyed, 0 created** (only state address moves). Also add
    `lifecycle { prevent_destroy = true }` to stateful databases.
---

## Beginner

**Terraform** is an open-source Infrastructure as Code tool that uses a declarative language called **HCL** (HashiCorp Configuration Language) to provision and manage cloud resources across AWS, GCP, Azure, Kubernetes, DNS, and SaaS providers.

**Analogy:** Terraform is like an architect's blueprint paired with a site inspector. The **HCL files** are the blueprint, the **state file** is the inspector's ledger of what has already been built, and **`terraform plan`** is the punch list of work needed to match the blueprint.

```mermaid
flowchart TD
  HCL["HCL Config (.tf files)"] --> Init["terraform init (download providers/modules)"]
  Init --> Plan["terraform plan (compare HCL + state + cloud)"]
  Plan -->|"Human or CI review"| Lock["Acquire remote state lock"]
  Lock --> Apply["terraform apply (execute API calls)"]
  Apply --> State["Update encrypted remote state and release lock"]
```

### Core Terraform building blocks
- **Providers:** Plugins that talk to APIs (`aws`, `google`, `kubernetes`, `cloudflare`).
- **Resources & Data Sources:** `resource` creates/manages an object; `data` reads an existing object without owning it.
- **Modules:** Reusable bundles of resources with defined `variables` (inputs) and `outputs`.
- **State:** JSON mapping HCL resource addresses to real cloud IDs.

## Intermediate

Mastering Terraform in teams is mostly about **state hygiene, module boundaries, and blast-radius control**.

### Trade-offs and failure modes
- **State locking failures:** Concurrent `apply` runs corrupt state. Always use a remote backend with locking and serialize CI runs per workspace.
- **Refactoring destroys stateful resources:** Renaming a resource or moving it into a module changes its state address. Without a `moved {}` block, Terraform plans a **destroy + recreate**.
- **Provider & module version drift:** Unpinned providers (`>= 4.0`) can pull a breaking provider release overnight. Pin both Terraform CLI version (`required_version`) and provider constraints (`~> 5.0`), and commit `.terraform.lock.hcl`.
- **Huge blast-radius state:** A single root state with 1,500 resources takes minutes per `plan`, hits API rate limits, and risks everything on one bad apply. Split state by lifecycle and ownership.

### Essential Terraform guardrails

| Guardrail | How to configure | Protects against |
| --- | --- | --- |
| Remote state + locking | S3 + `encrypt = true` + lock | Concurrent apply corruption and leaked secrets |
| Version pinning | `.terraform.lock.hcl` + `~>` | Surprise breaking provider upgrades |
| Refactoring safety | `moved { from = ... to = ... }` | Accidental destroy/recreate on renames |
| Deletion protection | `lifecycle { prevent_destroy = true }` | Accidental DB/bucket deletion |

### Common mistakes
- **Using `count` instead of `for_each` for lists of resources:** Removing item `0` from a `count` list shifts indexes `1..N`, forcing Terraform to destroy and recreate every subsequent resource. Use `for_each` with stable map keys.
- **Running `-target` regularly:** Targeted applies leave partial state and hide dependency issues; reserve `-target` for emergency recovery only.
- **Passing secrets via plain variables without `sensitive = true`:** Marks values redacted in CLI plan output (though they still exist in state).

## Worked Example

Below is a reusable Terraform module structure with a remote encrypted S3 backend and state locking.

### Remote backend & provider pinning (`versions.tf`)

```hcl
terraform {
  required_version = "~> 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }

  backend "s3" {
    bucket         = "company-terraform-state-prod"
    key            = "payments/service/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "terraform-state-locks"
  }
}
```

### Calling a reusable module (`main.tf`) with `for_each` and `moved`

```hcl
variable "queues" {
  type    = set(string)
  default = ["orders-events", "orders-dlq"]
}

resource "aws_sqs_queue" "service_queues" {
  for_each                  = var.queues
  name                      = "prod-${each.key}"
  message_retention_seconds = 1209600 # 14 days
  kms_master_key_id         = "alias/aws/sqs"
}

# Safe refactor if you previously named this resource "aws_sqs_queue.legacy"
moved {
  from = aws_sqs_queue.legacy
  to   = aws_sqs_queue.service_queues["orders-events"]
}
```
