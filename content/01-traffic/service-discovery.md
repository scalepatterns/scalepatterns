---
slug: service-discovery
number: 9
title: Service Discovery
track: traffic
summary: >-
  Service discovery lets clients find changing service instances without
  hard-coding IP addresses.
prerequisites:
  - load-balancing
related:
  - dns
  - kubernetes
  - health-checks
quiz:
  beginner:
    - question: >-
        Why do cloud and container environments need service discovery instead
        of hard-coded IP addresses?
      options:
        - >-
          Service instances scale up, crash, and reschedule onto new IPs
          constantly
        - IP addresses cannot be used over TCP
        - Hard-coded IPs disable TLS
        - Service discovery eliminates the need for ports
      answer: 0
      explanation: >-
        In dynamic environments like Kubernetes or autoscaling groups, instance
        IPs change frequently, so clients must resolve logical service names
        dynamically.
    - question: >-
        What is the main difference between client-side and server-side service
        discovery?
      options:
        - Server-side discovery does not support health checks
        - >-
          In client-side discovery, the client queries the registry and picks an
          instance; in server-side discovery, a load balancer or proxy routes
          the request
        - Client-side discovery only works in browsers
        - There is no difference
      answer: 1
      explanation: >-
        Client-side discovery puts registry lookup and load-balancing logic in
        the caller SDK, whereas server-side discovery hides target resolution
        behind a proxy or VIP.
    - question: >-
        How do service instances typically stay registered as healthy in a
        dynamic registry like Consul or etcd?
      options:
        - By restarting every 60 seconds
        - By writing their IP to a README file
        - >-
          By sending periodic heartbeats or passing health checks to renew a TTL
          lease
        - By emailing the system administrator
      answer: 2
      explanation: >-
        Leases and active health checks ensure crashed instances expire from the
        registry automatically instead of receiving dead traffic.
  intermediate:
    - question: >-
        What problem occurs when a Java or Python HTTP client caches a DNS
        lookup indefinitely (ignoring TTL) in front of autoscaling backends?
      options:
        - TLS certificates become self-signed
        - The client automatically upgrades to HTTP/3
        - DNS servers run out of disk space
        - >-
          The client keeps sending traffic to terminated IPs and misses newly
          scaled instances
      answer: 3
      explanation: >-
        Some runtimes or connection pools cache resolved IPs forever; when
        backend IPs rotate or scale out, traffic stays stuck on stale or dead
        endpoints.
    - question: >-
        During a network partition between a service registry and healthy worker
        nodes, what is the danger of aggressive deregistration?
      options:
        - >-
          The registry may evict all healthy nodes at once when heartbeats fail
          to arrive, causing a total outage
        - Workers will double their CPU clock speed
        - Database schemas will roll back
        - Client TLS keys will expire
      answer: 0
      explanation: >-
        Self-preservation mode (used by Eureka/Consul) stops mass-evicting
        instances when a large percentage suddenly miss heartbeats
        simultaneously.
    - question: >-
        In Kubernetes, why do clients calling a ClusterIP Service not need a
        custom discovery SDK?
      options:
        - Every Pod always keeps the same IP address forever
        - >-
          Kubernetes injects a stable virtual IP (ClusterIP) and CoreDNS name,
          while kube-proxy/eBPF routes traffic to ready Pod IPs
        - Kubernetes disables all networking between Pods
        - ClusterIP bypasses TCP
      answer: 1
      explanation: >-
        Kubernetes provides built-in server-side discovery via CoreDNS and
        kube-proxy/eBPF load balancing to healthy Pod endpoints.
scenario:
  prompt: >
    You run a Python service that calls `payments.internal` over HTTPS.

    `payments.internal` points to an Application Load Balancer whose underlying
    IPs rotate periodically, with a 60-second DNS TTL.

    After a routine ALB IP rotation, your Python service starts throwing
    connection timeouts to an old IP for hours until you restart the Python
    pods.


    Explain why this happened and how to prevent it.
  hints:
    - >-
      Think about HTTP connection pooling and DNS caching inside the client
      runtime.
    - What happens to an existing keep-alive pool when DNS changes?
  answer: >
    - **Stale connection pool / DNS caching:** Long-lived HTTP keep-alive
    connections or runtime-level DNS caching kept the Python client pinned to
    the old IP address even after the 60-second DNS TTL expired.


    **How to prevent it**

    1. **Set a finite max connection age / pool recycle interval** (e.g., 60–120
    seconds) so clients periodically re-resolve DNS and open fresh connections
    to new IPs.

    2. **Ensure the runtime/HTTP library honors DNS TTLs** rather than caching
    `getaddrinfo` results for the lifetime of the process.

    3. **Add connection timeouts + retries** on idempotent calls so a dead IP
    fails fast and triggers a fresh DNS lookup.
---

## Beginner

**Service discovery** is the mechanism that allows services to locate and connect to each other dynamically using logical names (such as `payments-service`) instead of brittle, hard-coded IP addresses.

**Analogy:** Calling a friend by name in your phone's contacts rather than memorizing their street address—even if they move houses, updating their contact entry lets everyone reach them without changing how they dial.

```mermaid
sequenceDiagram
  participant P as Payment Pod
  participant R as Service Registry
  participant C as Order Client
  P->>R: Register 10.0.1.15:8080 (TTL 30s)
  C->>R: Lookup payments-service
  R-->>C: [10.0.1.15:8080, 10.0.1.22:8080]
  C->>P: Send request to 10.0.1.15:8080
```

### When to use service discovery
- **Dynamic infrastructure:** Autoscaling groups, Kubernetes clusters, or multi-AZ deployments where instances are frequently created, replaced, or moved.
- **Zero-downtime rollouts:** New instances register when ready and deregister before shutting down.

### When simple DNS is enough
- **Server-side load balancers:** If every service sits behind a stable cloud LB or Kubernetes `ClusterIP` Service, standard DNS pointing to that single virtual IP is sufficient for most callers.

## Intermediate

Service discovery implementations fall into **server-side discovery** (caller hits a proxy/VIP like Kubernetes `ClusterIP` or an ALB) and **client-side discovery** (caller queries a registry like Consul, etcd, or headless DNS and load-balances locally).

### Trade-offs and failure modes
- **Server-side vs. client-side:** Server-side discovery keeps clients simple and language-agnostic, at the cost of an extra network hop through the proxy. Client-side discovery removes the proxy hop and supports smart client-side routing (e.g., locality-aware or P2C), but requires every language runtime to maintain a discovery library.
- **DNS TTL and connection pooling:** Even with a low DNS TTL (`30–60 s`), long-lived HTTP/2 or gRPC connection pools will keep using old IPs until connections are recycled.
- **Registry availability and split-brain:** If the registry becomes unreachable, clients should **continue using their last-known-good endpoint cache** rather than clearing endpoints and failing all calls.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| DNS / cache TTL | `15–60 s` | Balances fresh endpoint updates against lookup load |
| Heartbeat / lease TTL | `10–30 s` | Controls how fast crashed instances are evicted |
| Max connection age | `60–300 s` | Forces connection pools to pick up newly scaled instances |
| Health check grace period | `10–30 s` | Gives newly started instances time to warm up |

### Common mistakes
- **Ignoring DNS TTL in the runtime or JVM:** Default infinite DNS caching pins traffic to dead IPs during rotations or failovers.
- **Evicting all instances during a network blip:** Without a self-preservation threshold, a temporary partition between nodes and the registry can wipe the entire service catalog.
- **No graceful deregistration:** Killing a pod before removing it from the registry causes in-flight requests to hit connection refused errors.
