---
slug: load-shedding
number: 186
title: Load Shedding
track: ai-system-design
summary: >-
  Dropping low-priority or over-budget requests early to protect p99 latency
  during GPU saturation.
prerequisites:
  - backpressure
  - load-balancing
related:
  - p99-latency
  - time-to-first-token
  - continuous-batching
quiz:
  beginner:
    - question: What is load shedding in an AI inference system?
      options:
        - Deleting user accounts permanently when traffic rises
        - Turning off all GPUs during peak hours
        - >-
          Intentionally rejecting or deferring excess/low-priority requests
          early so the system stays healthy for high-priority traffic
        - Retrying failed requests 20 times in a tight loop
      answer: 2
      explanation: >-
        When demand exceeds GPU capacity, accepting every request into an
        unbounded queue causes everyone to time out; load shedding drops excess
        or low-priority work fast (e.g., 503) to preserve SLAs for admitted
        requests.
    - question: >-
        Why is failing fast with HTTP 503 better than letting requests sit in a
        60-second GPU queue?
      options:
        - Users prefer waiting 60 seconds for a timeout error
        - HTTP 503 automatically doubles GPU VRAM
        - Queued requests use zero memory on the API server
        - >-
          Clients get an immediate signal to back off or fail over instead of
          tying up connections and timing out after wasted work
      answer: 3
      explanation: >-
        Unbounded queues cause Little's Law latency collapse: even admitted
        requests time out right as the GPU finishes computing them, wasting 100%
        of the compute.
    - question: >-
        Which traffic class should be shed FIRST when an inference cluster
        approaches saturation?
      options:
        - >-
          Background batch jobs, speculative prefetching, or free-tier traffic
          before paid interactive chat
        - Paid enterprise interactive chat before background jobs
        - Health check probes
        - Authentication token verification
      answer: 0
      explanation: >-
        Priority-based load shedding preserves interactive user-facing SLAs by
        shedding deferrable or lower-tier workloads first.
  intermediate:
    - question: >-
        What is "goodput collapse" in an LLM server without load shedding or
        queue bounds?
      options:
        - The GPU stops accepting CUDA kernels
        - >-
          GPU utilization stays at 100%, but nearly all completed responses
          finish after client deadlines have already expired
        - Tokenizers stop splitting words
        - Network cards drop all outbound packets
      answer: 1
      explanation: >-
        If queue wait exceeds client timeouts, the GPU spends 100% of its
        compute generating tokens for clients that already disconnected, driving
        useful goodput toward zero.
    - question: >-
        How does priority-based load shedding work alongside KV-cache memory
        pressure?
      options:
        - It disables PagedAttention
        - It clears the KV cache of paying customers first
        - >-
          When KV-cache utilization or queue depth crosses a threshold,
          admission control rejects new low-priority requests before
          preemption/swapping degrades active decodes
        - It converts FP16 weights to FP32 during spikes
      answer: 2
      explanation: >-
        In LLM serving, saturation happens not just on compute but on KV-cache
        VRAM; shedding low-priority admissions prevents thrashing and
        preemptions for in-flight sequences.
    - question: >-
        What HTTP response header should accompany a `503 Service Unavailable`
        load-shedding response?
      options:
        - '`Set-Cookie: admin=true`'
        - '`Cache-Control: immutable`'
        - '`Content-Encoding: gzip`'
        - >-
          `Retry-After` (with jitter guidance or a reasonable delay) so
          well-behaved clients do not hammer the overloaded server immediately
      answer: 3
      explanation: >-
        `Retry-After` tells gateways and clients how long to wait before
        retrying (or triggers immediate fallback to another region/model).
scenario:
  prompt: |
    During a product launch, traffic to your self-hosted vLLM cluster spikes 4x.
    Instead of degrading gracefully, the cluster enters a death spiral:
    - Queue wait climbs to 45 seconds.
    - Clients time out at 15 seconds and automatically retry, adding even more
      load.
    - GPU utilization is 100%, yet successful user completions drop near zero.
    - Even your paid enterprise tier is completely unusable.
    Design a load-shedding and admission-control strategy to restore goodput
    and protect interactive enterprise traffic.
  hints:
    - >-
      Bound the queue depth / max wait time at admission so work that will miss
      its deadline is never started.
    - >-
      Add priority tiers (enterprise interactive vs. free/batch) and
      `Retry-After` signals.
  answer: >
    1. **Bound queues with deadline-aware admission control:** Reject new
    requests immediately with `503 Service Unavailable` + `Retry-After` once
    estimated queue wait exceeds a tight threshold (e.g., > 2 s) or KV-cache
    utilization exceeds ~90%.

    2. **Enforce priority lanes:** Tag requests at the gateway (`P0: enterprise
    interactive`, `P1: standard interactive`, `P2: background/batch`). Shed `P2`
    first at ~75% saturation, `P1` at ~90%, preserving headroom for `P0`.

    3. **Eliminate wasted compute on abandoned requests:** Propagate client
    disconnects/deadlines into the inference engine so timed-out requests are
    canceled immediately instead of finishing in the background.

    4. **Pair with model fallbacks & retry budgets:** Configure upstream
    gateways to treat `503` from saturated GPUs as a signal to fail over to a
    secondary region or managed API fallback rather than retrying the same
    saturated cluster.
---

## Beginner

**Load shedding** is the deliberate practice of dropping or rejecting excess requests at the front door when a system is overloaded, so that the requests already accepted can still finish quickly and reliably.

**Analogy:** A popular restaurant with 20 tables stops seating people and puts up a "45-minute wait" sign when the kitchen is full. If it kept seating 100 extra diners anyway, the kitchen would stall, every dish would arrive cold, and nobody would enjoy their meal.

```mermaid
flowchart TD
  Req["Incoming request"] --> Check{"Cluster saturated?"}
  Check -- "No" --> Admit["Admit to GPU scheduler"]
  Check -- "Yes" --> Prio{"Priority tier?"}
  Prio -- "P0 Interactive" --> AdmitIfRoom{"Queue < hard cap?"}
  AdmitIfRoom -- "Yes" --> Admit
  AdmitIfRoom -- "No" --> Shed["Shed fast: 503 + Retry-After"]
  Prio -- "P1 / P2 Batch" --> Shed
```

### When to use load shedding
- **GPU-bound inference clusters:** GPUs have hard compute and KV-cache memory ceilings; once saturated, latency grows sharply for every additional concurrent sequence.
- **Mixed-priority workloads:** When paid interactive users share infrastructure with free tiers or background jobs.

### When not to use load shedding
- **Deferrable async batch jobs:** Instead of dropping batch jobs with 503, buffer them in a durable message queue to drain when capacity frees up.

## Intermediate

In LLM serving, overload causes **goodput collapse**: GPUs burn 100% power generating tokens for requests whose callers already timed out and disconnected. Load shedding prevents this by capping **in-flight queue depth** and **KV-cache pressure**.

### Trade-offs and failure modes
- **Availability vs. latency:** Shedding drops a fraction of requests (lower short-term acceptance rate) so the remaining 80–90% meet their TTFT/TPOT SLOs instead of 100% timing out.
- **Retry-induced amplification:** If clients blindly retry 503s immediately, shedding fails to reduce arrival rate. Pair 503s with `Retry-After` headers, client retry budgets, or gateway failover to another region/provider.
- **KV-cache thrashing:** Admitting too many sequences forces the scheduler to preempt or swap KV blocks to CPU RAM, spiking TPOT for *every* active user.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max queue wait / depth | `1–3 s` or `2x` batch size | Rejects requests unlikely to meet TTFT SLO |
| KV-cache soft shed threshold | `85%–90%` VRAM | Prevents preemption/recomputation storms |
| Priority tiers | `2–4` tiers (`P0–P3`) | Sheds batch and free tiers before paid interactive users |
| Hysteresis / recovery window | `5–15 s` | Avoids rapid flapping between admitting and shedding |

### Common mistakes
- **Shedding at the wrong layer (after prefill):** Admission control must run *before* heavy RAG retrieval or GPU prefill starts.
- **No deadline propagation:** If a client disconnects after 5 seconds and the GPU still generates for 20 more seconds, you suffer load without delivering value.
- **Forgetting health checks:** Never shed `/healthz` or readiness probes—doing so tricks the load balancer into killing healthy pods and shrinking capacity further.
