---
slug: load-balancing
number: 3
title: Load Balancing
track: traffic
summary: >-
  Load balancing distributes traffic across healthy instances and helps absorb
  node failures without dropping user requests.
prerequisites: []
related:
  - health-checks
  - reverse-proxies
  - service-discovery
quiz:
  beginner:
    - question: What is the primary purpose of a load balancer?
      options:
        - >-
          To distribute incoming requests across multiple backend instances and
          avoid unhealthy ones
        - To compile application source code before deployment
        - To replace the primary relational database
        - To encrypt data at rest on SSDs
      answer: 0
      explanation: >-
        Load balancers spread traffic across a pool of servers and use health
        checks to route around failed or overloaded instances.
    - question: >-
        Which load-balancing algorithm sends each new request to the server with
        the fewest active in-flight connections?
      options:
        - Round robin
        - Least connections
        - Random
        - IP hash
      answer: 1
      explanation: >-
        Least connections adapts when requests vary in duration, avoiding
        sending new work to a server already bogged down by slow requests.
    - question: Why must a load balancer run periodic health checks on backend targets?
      options:
        - To increase DNS TTLs
        - To automatically upgrade the Linux kernel
        - To stop sending traffic to crashed or unresponsive instances
        - To compress HTTP headers
      answer: 2
      explanation: >-
        Without health checks, a load balancer continues forwarding requests to
        dead instances, causing user-visible errors.
  intermediate:
    - question: >-
        What is the key difference between an L4 (transport-layer) and an L7
        (application-layer) load balancer?
      options:
        - L4 always has higher latency than L7
        - 'L4 only supports UDP, while L7 only supports TCP'
        - L7 cannot terminate TLS
        - >-
          L4 routes based on IP/TCP ports without inspecting HTTP payloads; L7
          parses HTTP headers, paths, and cookies
      answer: 3
      explanation: >-
        L4 operates on packets/connections (IP + port) for ultra-low overhead,
        whereas L7 terminates HTTP to inspect paths, headers, and hosts.
    - question: >-
        Why can round-robin load balancing behave poorly with long-lived HTTP/2
        or gRPC connections?
      options:
        - >-
          A single persistent connection may stay pinned to one backend even as
          new instances scale up
        - HTTP/2 does not use TCP
        - Round robin drops TLS certificates
        - gRPC requires UDP
      answer: 0
      explanation: >-
        L4 load balancing happens per TCP connection; because HTTP/2 multiplexes
        many requests over one long-lived connection, new backends receive no
        traffic unless L7 request-level balancing is used.
    - question: >-
        What happens if you rely on sticky sessions (session affinity) for
        stateful user carts in local server memory?
      options:
        - Traffic distributes more evenly across all nodes
        - >-
          A single node restart loses those users' sessions and hinders even
          scaling
        - Health checks are no longer needed
        - Database replication lag drops to zero
      answer: 1
      explanation: >-
        Sticky sessions couple users to specific instances, causing uneven load
        and lost state during deploys or crashes; externalizing session state to
        Redis or cookies is preferred.
scenario:
  prompt: >
    You migrate an internal RPC service from HTTP/1.1 to gRPC (over HTTP/2)
    behind an AWS Network Load Balancer (L4).

    After autoscaling adds 4 new backend pods during a traffic spike, you see
    the original 2 pods pinned at 90% CPU while the 4 new pods sit at 0% CPU.


    Explain why this is happening and how to fix it.
  hints:
    - >-
      How does an L4 load balancer distribute traffic compared to an L7 load
      balancer?
    - How many TCP connections does a gRPC client typically open?
  answer: >
    - **L4 connection pinning over HTTP/2:** An L4 load balancer only balances
    *new TCP connections*. Because gRPC multiplexes thousands of RPCs over a
    small number of long-lived HTTP/2 connections, existing clients stay pinned
    to the original 2 pods and never open connections to the 4 new pods.


    **How to fix it**

    1. **Use L7 (application-layer) load balancing** (e.g., Envoy, ALB with gRPC
    support, or a service mesh) so each individual RPC request is balanced
    across all healthy pods.

    2. **Or use client-side load balancing** with headless DNS/service discovery
    and periodic connection rotation (`max_connection_age`) so clients discover
    and spread across newly scaled pods.
---

## Beginner

A **load balancer** sits between clients and a pool of backend servers, distributing incoming network or application traffic so no single instance is overwhelmed. If one server crashes or slows down, the load balancer removes it from rotation.

**Analogy:** Like a restaurant host at the door who seats incoming parties evenly across open tables and stops seating people in a section if a waiter goes on break.

```mermaid
flowchart LR
  Clients["Clients"] --> LB["Load Balancer"]
  LB --> S1["Server 1 (Healthy)"]
  LB --> S2["Server 2 (Healthy)"]
  LB -. "Health check failed" .-> S3["Server 3 (Drained)"]
```

### Common routing strategies
- **Round robin:** Sends each new request to the next healthy server in rotation—simple and fair when requests take similar time.
- **Least connections:** Sends each new request to the server with the fewest active in-flight connections, which helps when some requests are much slower than others.

### When to use a load balancer
- **Horizontal scaling:** Add or remove stateless app servers seamlessly behind a single stable IP or hostname.
- **High availability:** Survive individual instance crashes, zone outages, or rolling deployments without downtime.

### When load balancing alone falls short
- **Shared bottleneck downstream:** Spreading traffic across 20 app servers does not help if all 20 hammer the same saturated single-node database.
- **Stateful in-memory sessions:** If user state lives only in one server's RAM, balancing requests to another server breaks the session.

## Intermediate

Load balancers operate at **Layer 4** (TCP/UDP) or **Layer 7** (HTTP/gRPC), trading inspection capabilities for raw throughput and latency.

### Trade-offs and failure modes
- **L4 vs. L7:** L4 forwards packets/connections using IP and port tuples with minimal CPU overhead and preserves end-to-end TLS if needed. L7 terminates TLS and parses HTTP paths, headers, and methods—enabling path routing, retries, and per-request balancing—at higher CPU cost.
- **Algorithm choice:** **Round robin** works for uniform requests; **Least connections** or **Power of Two Choices (P2C)** handles variable request durations better without requiring global state sync.
- **Connection draining:** During deployments, a load balancer must stop sending *new* requests to a terminating pod while allowing in-flight requests to finish (graceful shutdown).
- **Sticky sessions:** Pinning a client via cookie or IP hash creates **hot spots** (e.g., all traffic from a corporate NAT hits one server) and breaks seamless failover.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Health check interval | `5–10 s` | Balances fast failure detection against probe load |
| Unhealthy threshold | `2–3` failures | Prevents flapping on a single transient packet drop |
| Drain / deregistration delay | `30–60 s` | Lets in-flight requests complete before pod termination |
| Idle connection timeout | `60–300 s` | Reclaims stale sockets without breaking keep-alives |

### Common mistakes
- **Using L4 balancing for HTTP/2 or gRPC without connection rotation:** Long-lived multiplexed connections bypass L4 balancing when new pods scale up.
- **Deep health checks in the LB probe:** If `/health` queries the primary DB, a brief DB blip causes the LB to mark *all* app servers unhealthy simultaneously.
- **Mismatched keep-alive timeouts:** If the backend closes an idle keep-alive connection before the LB does, clients see intermittent `502 Bad Gateway` errors.
