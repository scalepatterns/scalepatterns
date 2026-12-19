---
slug: helm-charts
number: 106
title: Helm Charts
track: apis-iac
summary: >-
  Helm packages Kubernetes manifests as templates with configurable values and
  release history.
prerequisites:
  - kubernetes
  - infrastructure-as-code
related:
  - terraform
  - rollbacks
  - liveness-readiness-probes
quiz:
  beginner:
    - question: What problem do Helm charts solve in Kubernetes?
      options:
        - They replace the Linux kernel inside containers
        - They automatically write application unit tests
        - >-
          They package related Kubernetes YAML manifests into reusable,
          parameterized templates with versioned releases
        - They eliminate the need for container registries
      answer: 2
      explanation: >-
        Instead of copy-pasting Deployments, Services, and ConfigMaps across
        environments, Helm parameterizes them via `values.yaml` and tracks
        release revisions.
    - question: What is the purpose of `values.yaml` in a Helm chart?
      options:
        - It stores Docker layer caches
        - It lists Linux kernel modules
        - It encrypts Kubernetes etcd data
        - >-
          It provides default configuration values (replicas, image tags,
          resource limits) that can be overridden per environment
      answer: 3
      explanation: >-
        `values.yaml` separates environment-specific knobs (like `replicaCount:
        3` in prod vs `1` in dev) from the shared Kubernetes template structure.
    - question: >-
        Which Helm command lets you preview the exact rendered Kubernetes YAML
        before applying anything to the cluster?
      options:
        - helm template (or helm upgrade --dry-run)
        - helm delete
        - helm init
        - helm push
      answer: 0
      explanation: >-
        `helm template` renders all templates locally so you can lint, inspect,
        or diff the final Kubernetes manifests before touching a cluster.
  intermediate:
    - question: How does `helm rollback <release> <revision>` work?
      options:
        - It runs `git revert` on your repository
        - >-
          Helm stores each release revision as a Secret/ConfigMap in the cluster
          and reapplies the previous revision's rendered manifests
        - It deletes the namespace and recreates it
        - It restarts the Kubernetes API server
      answer: 1
      explanation: >-
        Helm records release history inside cluster Secrets; rolling back
        reapplies the prior manifest revision (though it does not automatically
        undo external database migrations).
    - question: >-
        Why can changing only a ConfigMap in a Helm chart fail to update running
        pods?
      options:
        - Because ConfigMaps are only read in staging
        - Because Helm ignores ConfigMap templates
        - >-
          Because Kubernetes does not restart Deployment pods when a referenced
          ConfigMap changes unless a pod annotation (e.g., checksum of the
          ConfigMap) also changes
        - Because ConfigMaps are immutable by default
      answer: 2
      explanation: >-
        Including a `checksum/config: {{ include ... | sha256sum }}` annotation
        in the Pod template forces a clean rolling restart whenever config
        values change.
    - question: What does `helm upgrade --install --atomic` guarantee?
      options:
        - It skips readiness probes to deploy faster
        - It deletes PVCs on failure
        - It deploys to all clusters globally at once
        - >-
          If the upgrade fails or pods do not become ready within `--timeout`,
          Helm automatically rolls back to the previous working release
      answer: 3
      explanation: >-
        `--atomic` (combined with `--wait` / `--timeout`) prevents broken
        half-deployed releases by automatically reverting to the last healthy
        revision if readiness probes fail.
scenario:
  prompt: >
    Your team uses a Helm chart to deploy `orders-api` to Kubernetes.

    Two issues happen during a release:

    1. An engineer updates a feature setting in `ConfigMap`, runs `helm
    upgrade`, and sees `REVISION: 14` succeed—but running pods still use the old
    config until manually killed.

    2. Later, a bad image tag causes CrashLoopBackOff, leaving the release stuck
    in a broken state until someone manually intervenes.


    Explain how to fix both issues in the Helm chart and CI/CD deploy command.
  hints:
    - >-
      Look at how Pod template annotations can trigger rolling restarts on
      ConfigMap changes.
    - 'Look at Helm''s `--atomic`, `--wait`, and `--timeout` flags.'
  answer: >
    1. **Auto-roll pods on ConfigMap/Secret changes:** Add a `checksum/config`
    annotation to `spec.template.metadata.annotations` in `deployment.yaml`
    using `{{ include (print $.Template.BasePath "/configmap.yaml") . |
    sha256sum }}`. When the ConfigMap changes, the Pod hash changes and
    Kubernetes triggers a rolling update automatically.

    2. **Prevent broken releases from sticking:** Use `helm upgrade --install
    orders-api ./chart -f values-prod.yaml --atomic --timeout 5m` (with proper
    `readinessProbe` configured). If new pods fail readiness or crash-loop
    within 5 minutes, Helm automatically rolls back to revision 13.
---

## Beginner

**Helm** is the standard package manager for Kubernetes. A **Helm chart** bundles related Kubernetes manifests (Deployments, Services, Ingresses, ConfigMaps) into parameterized Go templates driven by a `values.yaml` file.

**Analogy:** Instead of hand-writing 400 lines of YAML separately for `dev`, `staging`, and `prod`, a Helm chart is a form letter with blanks (`{{ .Values.replicaCount }}`) that get filled in differently for each environment.

```mermaid
flowchart LR
  Chart["Chart Templates + values.yaml"] --> Override["values-prod.yaml overrides"]
  Override --> Render["Helm renders final YAML"]
  Render -->|"helm upgrade --install --atomic"| K8s["Kubernetes API Server"]
  K8s -->|"Stores revision Secret"| History["Release History (v1, v2, v3)"]
```

### Core Helm concepts
- **Chart:** The directory or `.tgz` package containing `Chart.yaml`, `values.yaml`, and `templates/`.
- **Release:** A specific deployed instance of a chart in a Kubernetes namespace, with numbered revisions (`1`, `2`, `3`) that let you inspect history or roll back quickly.
- **Repository / OCI Registry:** Where versioned charts are published, signed, and pulled from during CI/CD deployments.

### When to use Helm
- **Multi-environment services:** When the same microservice deploys to dev, staging, and multiple production clusters with different replica counts and resource limits.
- **Packaging third-party software:** Installing databases, ingress controllers, or monitoring stacks maintained by upstream communities.

## Intermediate

Helm is powerful, but **unconstrained templating** and **untested upgrades** can make Kubernetes deployments hard to debug.

### Trade-offs and failure modes
- **Helm vs. Kustomize:** Helm excels at packaging distributable third-party or multi-team apps with rich parameterization; Kustomize excels at clean, template-free overlays on standard YAML. Mixing complex nested Go templates with whitespace sensitivity (`{{-` / `nindent`) can hurt readability.
- **Silent ConfigMap/Secret staleness:** Updating a ConfigMap does not restart pods unless the Deployment's Pod template changes (solved with a `checksum/config` annotation).
- **Release Secret bloat:** Helm keeps every revision in cluster Secrets by default. Set `--history-max 10` so `etcd` does not fill up with hundreds of old release snapshots.
- **CRD lifecycle trap:** Helm's `crds/` folder installs CustomResourceDefinitions on initial install but **does not upgrade or delete them** on `helm upgrade` to avoid wiping cluster-wide custom resources.

### Essential Helm flags & practices

| Practice / Flag | Typical setting | Purpose |
| --- | --- | --- |
| `--atomic --timeout 5m` | Always in CI/CD | Auto-rolls back if pods fail readiness probes |
| `--history-max 10` | `5–10` revisions | Prevents `etcd` Secret bloat |
| `helm lint` + `helm template` | Pre-merge CI | Catches YAML syntax and schema errors before deploy |
| `values.schema.json` | Chart root | Validates required values and types at render time |

### Common mistakes
- **Using `:latest` image tags in `values.yaml`:** Breaks repeatability and prevents Kubernetes/Helm from detecting image changes on upgrade. Always pin immutable tags or digests.
- **Forgetting `nindent` in templates:** Misaligned indentation in Go templates produces invalid YAML that only fails at `helm template` or apply time.
- **Expecting `helm rollback` to undo database migrations:** Helm only reverts Kubernetes manifests; data changes still require backward-compatible migrations.

## Worked Example

Below is a production-ready `values.yaml` and `templates/deployment.yaml` demonstrating config checksum rolling restarts, resource requests/limits, and readiness probes.

### `values.yaml`

```yaml
replicaCount: 3

image:
  repository: ghcr.io/example/orders-api
  tag: "v1.14.2"
  pullPolicy: IfNotPresent

resources:
  requests:
    cpu: 250m
    memory: 256Mi
  limits:
    memory: 512Mi

config:
  logLevel: info
  featureNewCheckout: "true"
```

### `templates/deployment.yaml`

```gotemplate
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "orders-api.fullname" . }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app: {{ include "orders-api.name" . }}
  template:
    metadata:
      labels:
        app: {{ include "orders-api.name" . }}
      annotations:
        # Triggers a rolling restart whenever configmap.yaml changes
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
    spec:
      containers:
        - name: api
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet:
              path: /health/ready
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
```
