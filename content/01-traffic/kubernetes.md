---
slug: kubernetes
number: 8
title: Kubernetes
track: traffic
summary: >-
  Kubernetes continuously reconciles declared desired state with actual cluster
  state.
prerequisites:
  - docker
related:
  - load-balancing
  - liveness-readiness-probes
  - rolling-deployments
quiz:
  beginner:
    - question: What is the smallest deployable unit of computing in Kubernetes?
      options:
        - A Cluster
        - A Node
        - A Pod
        - An Ingress
      answer: 2
      explanation: >-
        A Pod wraps one or more tightly coupled containers that share networking
        and storage on a node.
    - question: >-
        How does a Kubernetes Deployment maintain the desired number of running
        Pods?
      options:
        - It runs a cron job once per hour
        - It disables container restarts
        - It requires an operator to manually SSH into failed nodes
        - >-
          A control loop continuously compares actual cluster state against
          desired state and creates or replaces Pods as needed
      answer: 3
      explanation: >-
        Kubernetes uses declarative reconciliation loops: if a Pod crashes or a
        node dies, the ReplicaSet controller schedules a replacement.
    - question: What is the role of a Kubernetes Service?
      options:
        - >-
          To provide a stable virtual IP and DNS name that load-balances traffic
          across matching Pods
        - To compile Dockerfiles inside the cluster
        - To store container images
        - To encrypt disk volumes
      answer: 0
      explanation: >-
        Pods are ephemeral and get new IPs when replaced; a Service gives
        clients a stable DNS name and balances traffic to healthy matching Pods.
  intermediate:
    - question: What happens if a Pod fails its readinessProbe vs. its livenessProbe?
      options:
        - >-
          Readiness failure restarts the container; liveness failure removes it
          from the Service
        - >-
          Readiness failure removes the Pod from Service endpoints without
          restarting it; liveness failure kills and restarts the container
        - Both probes immediately delete the Deployment
        - Neither probe affects traffic routing
      answer: 1
      explanation: >-
        Readiness controls whether a Pod receives traffic; liveness tells
        kubelet when a wedged container must be restarted.
    - question: >-
        Why is setting a CPU limit too low often harmful, while omitting a
        memory limit is dangerous?
      options:
        - Low CPU limits cause OOMKills; missing memory limits cause throttling
        - CPU limits cannot be changed after creation
        - >-
          Low CPU limits cause aggressive CFS throttling (latency spikes),
          whereas missing memory limits allow a leaking Pod to OOM-starve other
          Pods on the node
        - Memory requests are ignored by the scheduler
      answer: 2
      explanation: >-
        CPU is compressible (exceeding limits throttles the process), while
        memory is incompressible (exceeding node memory triggers OOMKills).
    - question: >-
        What happens during a rolling update if a container does not handle
        SIGTERM gracefully or has no preStop delay?
      options:
        - DNS records are permanently deleted
        - Kubernetes waits 24 hours before stopping the old Pod
        - New Pods cannot start until all old Pods are deleted
        - >-
          In-flight requests may be dropped because kube-proxy/Endpoints removal
          happens asynchronously while the Pod exits immediately
      answer: 3
      explanation: >-
        Pod termination and Service endpoint removal happen in parallel; a short
        preStop sleep plus graceful SIGTERM handling prevents 502 errors during
        rollout.
scenario:
  prompt: >
    Your Kubernetes Deployment for `checkout-api` has 4 replicas.

    During a brief downstream Redis hiccup, all 4 Pods suddenly start restarting
    in a `CrashLoopBackOff`, turning a 3-second Redis blip into a 5-minute
    outage.

    You inspect the manifest and see:

    - `livenessProbe` and `readinessProbe` both hit `/healthz`, which runs
    `redis.ping()`.

    - Neither CPU/memory `resources` nor a `startupProbe` is configured.


    Explain why the Redis blip caused a cascading restart storm and list the
    exact fixes.
  hints:
    - What should a livenessProbe check vs. a readinessProbe?
    - >-
      What happens when all Pods fail liveness simultaneously because of a
      shared dependency?
  answer: >
    - **Dependency check inside `livenessProbe`:** When Redis blipped,
    `/healthz` failed on every Pod. Kubernetes treated all 4 Pods as deadlocked
    and restarted them simultaneously, triggering `CrashLoopBackOff` and
    cold-start delays.


    **What to change**

    1. **Keep `livenessProbe` strictly local** (e.g., `/livez` returning `200`
    if the process event loop is responsive—no external DB/Redis calls).

    2. **Use `readinessProbe` (`/readyz`)** to stop sending new traffic if a
    critical local cache/startup state isn't ready, or handle Redis degradation
    gracefully without restarting the Pod.

    3. **Add a `startupProbe`** for slow-starting apps so liveness does not kill
    them prematurely, and set explicit `requests` and `limits` for predictable
    scheduling and OOM protection.
---

## Beginner

**Kubernetes** (often abbreviated **K8s**) is a container orchestration platform. Instead of manually starting containers on specific servers, you declare the **desired state**—such as "run 3 replicas of `checkout-api` with 512 MiB of memory each"—and Kubernetes continuously works to match actual cluster state to that declaration.

**Analogy:** A building thermostat set to 72°F: you do not turn the furnace on and off yourself; the thermostat continuously measures the room temperature and adjusts heating or cooling to stay at your target.

```mermaid
flowchart LR
  User["User Traffic"] --> Ingress["Ingress / Load Balancer"]
  Ingress --> Svc["Service (Stable DNS + IP)"]
  Svc --> P1["Pod 1"]
  Svc --> P2["Pod 2"]
  Svc --> P3["Pod 3"]
  Ctrl["Deployment Controller"] -. "Reconciles 3 replicas" .-> P1
```

### When to use Kubernetes
- **Multi-service platforms:** Need automated self-healing, rolling updates, service discovery, and bin-packing across a fleet of VMs.
- **Portable infrastructure:** Run consistent deployment manifests across cloud providers or on-premise clusters.

### When Kubernetes is overkill
- **Small teams or simple apps:** Managing clusters, upgrades, and networking adds real operational overhead; a managed PaaS or single container service is often faster and cheaper early on.

## Intermediate

Kubernetes reliability depends on **health probes**, **resource requests/limits**, and **graceful termination** during rolling updates or node drains.

### Trade-offs and failure modes
- **Readiness vs. Liveness vs. Startup probes:**
  - `readinessProbe`: Controls whether the Pod receives Service traffic.
  - `livenessProbe`: Restarts the container if it is deadlocked. Never check external databases in `livenessProbe`—a DB blip will restart your entire fleet at once.
  - `startupProbe`: Protects slow-booting apps from being killed by `livenessProbe` before initialization finishes.
- **Requests vs. Limits:** `requests` determine scheduling placement; `limits` cap usage. Memory limits protect nodes from OOM starvation, while tight CPU limits can cause unexpected CFS throttling latency spikes.
- **Rolling update race condition:** When terminating a Pod, Kubernetes sends `SIGTERM` and removes the Pod IP from Endpoints **asynchronously**. Adding a `preStop` sleep (e.g., `5 s`) gives load balancers time to stop routing new requests before the app closes its listening socket.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `maxUnavailable` | `0` or `25%` | Ensures capacity stays available during rolling updates |
| `maxSurge` | `25%` | Controls how many extra Pods can spin up during rollout |
| `terminationGracePeriodSeconds` | `30–60 s` | Gives in-flight requests time to finish after `SIGTERM` |
| `preStop` hook sleep | `5 s` | Lets Endpoint removal propagate before socket close |

### Common mistakes
- **Checking external dependencies in `livenessProbe`:** Causes fleet-wide `CrashLoopBackOff` during brief downstream outages.
- **Running `replicas: 1` without a `PodDisruptionBudget`:** Node upgrades or spot interruptions cause immediate downtime.
- **Omitting resource `requests`:** The scheduler packs Pods blindly onto nodes, leading to noisy-neighbor CPU starvation and OOMKills.

## Worked Example

Below is a production-hardened Kubernetes `Deployment` manifest showing **separate liveness/readiness probes**, **resource requests/limits**, **rolling update bounds**, and **graceful shutdown**:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout-api
  labels:
    app: checkout-api
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  selector:
    matchLabels:
      app: checkout-api
  template:
    metadata:
      labels:
        app: checkout-api
    spec:
      terminationGracePeriodSeconds: 45
      containers:
        - name: api
          image: ghcr.io/acme/checkout-api@sha256:abcdef1234567890
          ports:
            - containerPort: 3000
          resources:
            requests:
              cpu: "250m"
              memory: "256Mi"
            limits:
              memory: "512Mi"
          startupProbe:
            httpGet:
              path: /livez
              port: 3000
            failureThreshold: 12
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /livez
              port: 3000
            periodSeconds: 10
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: /readyz
              port: 3000
            periodSeconds: 5
            failureThreshold: 2
          lifecycle:
            preStop:
              exec:
                command: ["sh", "-c", "sleep 5"]
```

Notice that `/livez` only checks process responsiveness, `maxUnavailable: 0` guarantees full capacity during rollouts, and `preStop: sleep 5` prevents dropped connections while kube-proxy updates endpoints.
