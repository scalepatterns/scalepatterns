---
slug: garbage-collection
number: 42
title: Garbage Collection
track: runtime-caching
summary: >-
  Garbage collection reclaims unreachable managed memory, reducing manual memory
  errors at the cost of CPU and occasional pauses.
prerequisites: []
related:
  - memory-leaks
  - thread-safety
  - vertical-scaling
quiz:
  beginner:
    - question: What is the primary job of a garbage collector (GC)?
      options:
        - To compress HTTP responses before sending them to clients
        - To delete old rows from a PostgreSQL database
        - >-
          To automatically identify and reclaim heap memory that is no longer
          reachable by the program
        - To balance network packets across CPU cores
      answer: 2
      explanation: >-
        A garbage collector traces reachable objects from roots (stack frames,
        globals, registers) and frees memory occupied by unreachable objects.
    - question: What is a Stop-The-World (STW) GC pause?
      options:
        - A scheduled server reboot for OS patching
        - A database deadlock between two transactions
        - A network firewall dropping idle TCP connections
        - >-
          A brief period when application threads are paused so the GC can
          safely inspect or move objects
      answer: 3
      explanation: >-
        During an STW phase, application mutator threads pause momentarily while
        the collector updates roots, marks objects, or compacts memory.
    - question: >-
        Why do generational garbage collectors separate young objects from old
        objects?
      options:
        - >-
          Most objects die young, so scanning only the young generation
          frequently is much cheaper than scanning the whole heap
        - Old objects cannot be stored in RAM and must live on disk
        - Young objects are always encrypted
        - Generational collectors never experience pauses
      answer: 0
      explanation: >-
        The weak generational hypothesis observes that most allocations (request
        DTOs, temporary strings) become unreachable almost immediately.
  intermediate:
    - question: >-
        Which trade-off do you make when you increase the maximum heap size
        without changing allocation rate?
      options:
        - GC runs more often with shorter pauses
        - >-
          GC runs less often, but full-heap collection or compaction pauses can
          become longer if not using a concurrent collector
        - Memory leaks automatically disappear
        - CPU usage drops to zero
      answer: 1
      explanation: >-
        A larger heap delays collection triggers, which improves throughput, but
        a larger live set can increase pause duration during non-concurrent
        phases.
    - question: >-
        What typically causes 'allocation stall' or 'to-space exhausted' in
        low-pause collectors like G1GC?
      options:
        - The TLS certificate expired
        - Too many idle database connections
        - >-
          Application threads allocate objects faster than the concurrent
          collector can reclaim regions
        - The CPU has too many L1 cache lines
      answer: 2
      explanation: >-
        When allocation rate outpaces concurrent marking and evacuation, the
        collector falls back to a full Stop-The-World pause to free space.
    - question: >-
        Which application-level change most effectively reduces GC overhead in a
        high-throughput service?
      options:
        - Setting GC pause target to 0 ms
        - Running more threads than CPU cores
        - Disabling health checks
        - >-
          Reducing unnecessary short-lived object allocations in hot paths
          (e.g., reusing buffers or avoiding boxing)
      answer: 3
      explanation: >-
        Less allocation means fewer young-generation collections, less promotion
        to the old generation, and lower CPU overhead for the collector.
scenario:
  prompt: >
    A latency-sensitive Java payment service (target p99 < 80 ms) experiences
    650 ms latency spikes every 4 minutes.

    GC logs show:

    - Young-gen collections take 12 ms every 3 seconds.

    - Every 4 minutes, `G1 Evacuation Pause (mixed)` or `To-space exhausted`
    triggers a 620 ms Stop-The-World pause.

    - Heap is configured at `-Xms2g -Xmx2g` inside a 3 GB container, and live
    set after full GC is 1.4 GB.


    Explain why the 620 ms pauses are happening and propose concrete tuning and
    code-level steps to bring p99 under 80 ms.
  hints:
    - >-
      Compare the 1.4 GB live set to the 2 GB heap size—how much headroom is
      left for new allocations and evacuation?
    - Look at what 'To-space exhausted' means in G1GC.
  answer: >
    - **Root cause:** With a 1.4 GB live set inside a 2 GB heap (70% occupancy),
    G1GC has very little free headroom for copying live objects during
    evacuation (`To-space exhausted`), forcing expensive fallback pauses.


    **Action Plan**

    1. **Increase heap headroom:** If container memory allows, raise container
    limit to 4–5 GB and heap to `-Xms3g -Xmx3g` (keeping live set around 40–50%
    of max heap) so G1 has ample free regions for evacuation.

    2. **Tune concurrent marking & pause target:** Lower
    `-XX:InitiatingHeapOccupancyPercent` (e.g., from 45% to 30–35%) or rely on
    adaptive IHOP so concurrent marking starts earlier, and set
    `-XX:MaxGCPauseMillis=50`.

    3. **Consider a low-latency collector:** Evaluate ZGC (`-XX:+UseZGC`) or
    Shenandoah if sub-10 ms pauses are required and extra CPU headroom is
    available.

    4. **Reduce allocation rate:** Profile allocations to eliminate large
    temporary buffers or unnecessary object churn on the hot payment path,
    reducing promotion into the old generation.
---

## Beginner

**Garbage collection (GC)** is an automatic memory management mechanism used by runtimes such as the JVM, Go, .NET, Python, and V8 (Node.js). Instead of requiring developers to manually allocate and free memory, the garbage collector periodically finds objects that are no longer reachable from live program roots and reclaims their memory.

**Analogy:** Imagine a busy restaurant where diners leave dirty plates on tables. Instead of each diner washing their own plate, bussers periodically clear empty tables. If the bussers work while everyone freezes for a moment, that is a Stop-The-World pause; if they clear tables quietly while diners keep eating, that is concurrent collection.

```mermaid
flowchart TD
  Roots["GC Roots: stacks and globals"] --> Mark["Mark reachable objects"]
  Mark --> Unreachable["Unreachable objects identified"]
  Unreachable --> Sweep["Sweep or compact free regions"]
  Sweep --> Ready["Free memory ready for new allocations"]
```

### When garbage collection works well
- **Productivity and safety:** Eliminates dangling pointers, double-free bugs, and most manual memory corruption vulnerabilities.
- **Short-lived request objects:** Generational collectors reclaim temporary per-request objects quickly because most objects die young.

### When garbage collection hurts
- **Strict real-time or ultra-low tail latency:** Even brief Stop-The-World pauses can violate tight `p99` or `p999` latency SLOs.
- **High heap occupancy:** Running near 80–90% live heap forces the collector to run constantly, burning CPU.

## Intermediate

Garbage collection is fundamentally a **three-way trade-off** between **throughput** (CPU spent on application work vs. GC), **latency** (pause duration), and **memory footprint** (headroom needed so the collector does not stall).

### Trade-offs and failure modes
- **Throughput vs. pause time:** Collectors optimized for batch throughput let garbage accumulate and compact in larger chunks, achieving high CPU efficiency at the cost of longer pauses. Low-latency concurrent collectors (such as ZGC or Go's concurrent tri-color collector) keep pauses tiny but consume more CPU and memory headroom.
- **Generational promotion storms:** If requests hold temporary data slightly longer than a young-gen cycle (for example, queuing objects for 5 seconds), those objects get promoted to the old generation, triggering expensive major/mixed collections.
- **Allocation stalls:** When application threads allocate faster than a concurrent collector can reclaim memory, the runtime stalls mutator threads or falls back to a full Stop-The-World collection.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Heap headroom (`Live / Max Heap`) | `40%–60%` | Prevents frequent GC cycles and evacuation failures |
| Target max pause (`MaxGCPauseMillis` / `GOGC`) | `20–100 ms` or `GOGC=100` | Balances pause length against CPU overhead |
| Concurrent mark trigger (`IHOP`) | `30%–45%` heap | Starts marking early enough to finish before heap fills |
| Container memory margin | `+25%–35%` over max heap | Leaves room for thread stacks, metaspace, and OS buffers |

### Common mistakes
- **Setting heap equal to container memory limit:** Leaving no room for native memory, thread stacks, and GC metadata causes kernel OOM kills even when the managed heap looks healthy.
- **Tuning GC flags before profiling allocations:** Fixing a leaky cache or removing a 10 MB per-request allocation often cuts GC pause time by 80% without any flag changes.
- **Chasing zero pauses with tiny heaps:** Constraining the heap forces constant collection; giving the collector breathing room is usually the simplest win.

## Worked Example

Below is an excerpt from a JVM G1GC log during a latency incident:

```text
[14:02:11.102][info][gc] GC(418) Pause Young (Normal) (G1 Evacuation Pause) 1320M->1180M(2048M) 14.2ms
[14:02:14.410][info][gc] GC(419) Pause Young (Normal) (G1 Evacuation Pause) 1460M->1340M(2048M) 18.9ms
[14:02:17.805][info][gc] GC(420) Pause Young (Concurrent Start) (G1 Humongous Allocation) 1790M->1780M(2048M) 21.4ms
[14:02:18.120][info][gc] GC(421) To-space exhausted
[14:02:18.121][info][gc] GC(421) Pause Full (G1 Compaction Pause) 1985M->1410M(2048M) 642.7ms
```

**Reading the log:**
1. `GC(418)` and `GC(419)` show the post-collection baseline climbing (`1180M -> 1340M`) inside a `2048M` heap.
2. `GC(420)` reveals a `G1 Humongous Allocation` (an object larger than 50% of a G1 region, e.g., a large byte array), pushing heap to `1780M/2048M` (87% full).
3. `GC(421)` hits `To-space exhausted` because there are not enough free regions to copy surviving objects, triggering a `642.7ms` `Pause Full` compaction.

**Fix:**
1. Increase heap size from `2048M` to `4096M` (within a `5.5 GB` container) so the `1.4 GB` live set sits at ~35% occupancy.
2. Stream or chunk the large payload instead of allocating a multi-megabyte contiguous `byte[]` buffer per request, eliminating `G1 Humongous Allocation` triggers.
3. Verify in the next GC log that `Pause Full` and `To-space exhausted` disappear and `p99` latency stays below target.
