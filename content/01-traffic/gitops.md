---
slug: gitops
number: 390
title: GitOps
track: traffic
summary: >-
  Managing declarative infrastructure and Kubernetes deployments through Git as
  the single source of truth with automated pull-based reconciliation loops.
prerequisites:
  - ci-cd
  - kubernetes
  - infrastructure-as-code
related:
  - kubernetes
  - ci-cd
  - infrastructure-as-code
  - rollbacks
quiz:
  beginner:
    - question: What is the core principle of GitOps?
      options:
        - Engineers SSH into servers and edit YAML directly
        - >-
          Git is the single source of truth for desired declarative state, and
          an automated agent continuously reconciles live infrastructure to
          match Git
        - CI servers delete Git history on deploy
        - Kubernetes clusters ignore Git commits
      answer: 1
      explanation: >-
        Every production change happens via reviewed Git commits/PRs, creating
        an auditable history and instant `git revert` rollbacks.
    - question: >-
        How does pull-based GitOps (e.g., Argo CD / Flux) differ from
        push-based CI deploys?
      options:
        - Pull-based agents run inside the cluster and pull signed manifests from Git without handing cluster admin keys to external CI runners
        - Pull-based GitOps requires manual FTP uploads
        - Push-based CI cannot run unit tests
        - Pull-based GitOps disables TLS
      answer: 0
      explanation: >-
        Keeping cluster-admin credentials inside the cluster shrinks the CI
        runner blast radius and enables continuous drift correction.
    - question: >-
        What is 'configuration drift' that GitOps reconciliation detects and
        fixes automatically?
      options:
        - Clock skew between NTP servers
        - >-
          Manual hotfixes (`kubectl edit`) that leave live cluster state out of
          sync with declared manifests in Git
        - Memory leaks in Go binaries
        - DNS TTL expiration
      answer: 1
      explanation: >-
        Because reconciliation runs continuously in a loop, unauthorized or
        forgotten manual edits are flagged or self-healed back to Git state.
  intermediate:
    - question: >-
        Why should raw plaintext secrets NEVER be committed to a GitOps
        repository?
      options:
        - Git cannot store ASCII characters
        - >-
          Everyone with repo read access (plus permanent Git commit history)
          would gain plaintext credentials; use External Secrets / Sealed
          Secrets / KMS references instead
        - Kubernetes refuses to read base64 YAML
        - Secrets break YAML indentation
      answer: 1
      explanation: >-
        Git history is persistent; commit only encrypted envelopes or external
        vault references fetched dynamically inside the cluster.
    - question: >-
        How do GitOps workflows cleanly separate Continuous Integration (CI)
        from Continuous Deployment (CD)?
      options:
        - CI pushes directly via SSH while CD compiles TypeScript
        - >-
          CI builds, tests, scans, and pushes an immutable container tag +
          updates the environment Git manifest; the CD controller reconciles
          the cluster to that new Git commit
        - CI and CD run in browser tabs
        - Neither uses container digests
      answer: 1
      explanation: >-
        Decoupling image build (CI) from declarative state reconciliation (CD)
        makes promotion across staging/prod a clean PR diff.
    - question: >-
        What happens if a GitOps auto-sync controller tries to reconcile a
        broken deployment when Git itself is unreachable or misconfigured?
      options:
        - The cluster deletes all running workloads
        - >-
          Running pods continue operating on last-known state while alerts
          fire on sync/degraded status; progressive rollouts and health checks
          block bad syncs from completing
        - DNS redirects users to GitHub
        - Databases drop indexes automatically
      answer: 1
      explanation: >-
        Healthy GitOps controllers preserve last-known-good workloads during
        repo outages and use health checks/canary progressive delivery to stop
        bad commits.
scenario:
  prompt: >
    Your platform team currently deploys to 4 Kubernetes clusters from GitHub
    Actions using `kubectl apply` with long-lived admin kubeconfigs stored in
    CI secrets. Twice this month, an engineer ran `kubectl edit` during an
    incident and forgot to update the repo, causing the next deploy to revert a
    critical limit fix unexpectedly.


    Design a pull-based GitOps workflow to eliminate drift and reduce CI
    credential exposure.
  hints:
    - >-
      Introduce an in-cluster GitOps controller (Argo CD / Flux) watching a
      config repo with environment overlays (`dev`/`staging`/`prod`).
    - >-
      Keep secrets out of Git via External Secrets Operator / Vault and protect
      `main` with PR reviews + automated manifest validation.
  answer: >
    1. **Split App CI from Environment CD:** Keep app repos building immutable
    signed image digests (`sha256:...`). Have CI open/merge an automated bump PR
    into a declarative `infra-config` Git repo (using Kustomize/Helm overlays
    for `staging` and `prod`).

    2. **In-Cluster Pull Reconciliation:** Deploy Argo CD or Flux inside each
    cluster watching `infra-config` with self-heal/drift alerts enabled—removing
    admin kubeconfigs from GitHub Actions completely.

    3. **Secrets & Rollback:** Store only `ExternalSecret` references in Git
    (synced at runtime from KMS/Vault). Any bad rollout is reverted via a
    single `git revert` PR.
tradeoff:
  constraint: >-
    Push-based `kubectl` scripts scatter cluster-admin credentials across CI
    runners and allow silent configuration drift when engineers make manual
    emergency edits.
  decision: >-
    Store desired infrastructure declaratively in Git and run in-cluster
    pull-based reconciliation controllers (GitOps) to sync and self-heal live
    state.
  tradeoffAccepted: >-
    Extra repository/PR ceremony for emergencies (must commit or pause auto-sync
    before manual hotfixes), plus managing secret-reference tooling (External
    Secrets) instead of raw secret manifests.
  flipCondition: >-
    For tiny single-node apps or simple PaaS deploys without Kubernetes fleets,
    direct push-based deploys are faster and simpler.
---

## Beginner

**GitOps** applies software engineering's favorite workflow—Git pull requests, reviews, and version history—to operations and deployments. Instead of CI scripts pushing imperative commands into servers, an agent *inside* your environment continuously pulls desired state from Git and makes reality match it.

**Analogy:** Push-based deployment is texting a contractor a list of one-off instructions every time something changes (and forgetting what they actually installed). GitOps is framing an up-to-date blueprint on the wall while a site inspector continuously checks the building against the blueprint and fixes any mismatch.

```mermaid
flowchart LR
  Dev["Developer PR"] --> AppCI["CI: Test, Scan, Push Immutable Image"]
  AppCI --> EnvRepo["Config Git Repo (Single Source of Truth)"]
  Controller["In-Cluster GitOps Agent (Argo CD / Flux)"] -- "Pull & Reconcile Drift" --> EnvRepo
  Controller --> Cluster["Live Kubernetes Workloads"]
```

### Four GitOps pillars
1. **Declarative:** Describe *what* state you want (`replicas: 4`, pinned image digest), not imperative step-by-step scripts.
2. **Versioned & Immutable:** Git commits give a full audit log and trivial `git revert` rollbacks.
3. **Pulled Automatically:** In-cluster agents pull state instead of giving external CI runners admin keys.
4. **Continuously Reconciled:** Drift between Git and production is surfaced and healed automatically.

## Intermediate

### Push CI vs. Pull GitOps

| Dimension | Push-Based CI (`kubectl apply`) | Pull-Based GitOps (Argo CD / Flux) |
| :--- | :--- | :--- |
| **Cluster credentials** | Stored in external CI secrets (wide blast radius) | Stay inside cluster; CI only needs Git write/PR access |
| **Drift detection** | None—live edits stay invisible until next deploy | Continuous reconciliation detects or heals `kubectl edit` drift |
| **Audit & Rollback** | Scattered across CI job logs | Every change is a reviewed Git commit (`git revert`) |
| **Emergency hotfix UX** | Fast direct `kubectl edit` | Must pause sync or merge fast-track PR to avoid auto-revert |

### Guardrails for production GitOps
- **Pin image digests (`@sha256:...`):** Never deploy mutable `:latest` tags; immutable digests make every environment promotion reproducible and auditable.
- **Keep secrets out of Git:** Use External Secrets Operator or KMS-encrypted Sealed Secrets so plaintext credentials never enter Git history.
- **Progressive delivery:** Pair GitOps controllers with Argo Rollouts or Flagger so syncing a bad commit still halts at the 5% canary gate before hitting 100% of pods.
- **Prevent Git-loop blast radius:** Separate application source repos from environment config repos, enforce branch protection and schema/policy checks (`kubeconform`, OPA/Kyverno) on PRs, and configure explicit sync windows or manual-sync gates for sensitive production clusters.
