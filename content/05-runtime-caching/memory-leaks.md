---
slug: memory-leaks
number: 41
title: Memory Leaks
track: runtime-caching
summary: >-
  A memory leak is memory retained or allocated longer than intended, causing
  rising usage, GC pressure, or OOM kills.
prerequisites: []
related:
  - garbage-collection
  - thread-safety
  - backpressure
quiz:
  beginner:
    - question: >-
        What is a memory leak in a garbage-collected language such as Java, Go,
        or Node.js?
      options:
        - >-
          Objects that are no longer needed by the application but remain
          reachable from live references
        - Memory that the CPU cache cannot read quickly
        - Temporary memory allocated inside a short-lived function
        - Disk space consumed by application log files
      answer: 0
      explanation: >-
        Even with a garbage collector, memory cannot be reclaimed while a
        reference path from a root (such as a global map, static cache, or
        active goroutine/listener) still points to it.
    - question: >-
        Which symptom most strongly suggests a memory leak in a long-running
        service?
      options:
        - CPU usage drops to zero overnight
        - >-
          Heap usage climbs steadily after each garbage collection cycle until
          the process is OOM-killed
        - DNS lookups take longer than 100 ms
        - The service returns HTTP 404 for unknown routes
      answer: 1
      explanation: >-
        In a healthy service, live heap usage after a full GC stays roughly flat
        for steady traffic; a sawtooth pattern whose baseline keeps rising
        indicates retained memory.
    - question: Which common coding pattern frequently causes a memory leak?
      options:
        - Using local variables inside a loop
        - Closing database connections in a finally block
        - >-
          Adding entries to an in-memory map or event listener list without ever
          removing or bounding them
        - Returning HTTP 204 No Content
      answer: 2
      explanation: >-
        Unbounded in-memory caches, unclosed streams, or registered event
        listeners that are never unsubscribed keep objects reachable forever.
  intermediate:
    - question: >-
        Why does a memory leak often cause severe latency spikes long before the
        process is OOM-killed?
      options:
        - The kernel disables TCP keepalives when memory is above 50%
        - Load balancers automatically route traffic to slower regions
        - The CPU clock frequency is halved when RSS exceeds 1 GB
        - >-
          As free heap shrinks, the garbage collector runs more frequently and
          spends more CPU scanning live objects
      answer: 3
      explanation: >-
        High heap occupancy triggers frequent GC cycles (GC thrashing), stealing
        CPU time from request handling and causing stop-the-world pauses.
    - question: >-
        When comparing two heap snapshots taken 30 minutes apart during steady
        load, what should you inspect first?
      options:
        - >-
          Types and dominator trees whose retained size and instance count grew
          monotonically between snapshots
        - The total number of CPU cores on the host
        - The size of the container image on disk
        - The number of TLS handshakes per second
      answer: 0
      explanation: >-
        Diffing two heap dumps highlights objects that survived across multiple
        GC cycles and pinpoints the dominator reference holding them alive.
    - question: >-
        What happens if an application caches per-request objects in a WeakMap
        or weak reference vs. a standard Map?
      options:
        - Weak references prevent the objects from ever being allocated
        - >-
          Weak references allow the garbage collector to reclaim entries once
          the key has no other strong references
        - WeakMap automatically persists entries to disk
        - Standard Maps are automatically cleared every 60 seconds
      answer: 1
      explanation: >-
        Strong references in a standard Map keep keys and values alive
        indefinitely, whereas weak references do not block garbage collection
        when no other strong references remain.
scenario:
  prompt: >
    Your Node.js API pods are getting OOM-killed (`Exit Code 137`) every 6 hours
    under steady traffic.

    Metrics show:

    - Request rate is flat at 400 req/s.

    - Heap used after GC climbs linearly from 180 MB at startup to 1.9 GB before
    the 2 GB container limit is hit.

    - Event loop lag spikes from 3 ms to 450 ms during the last 30 minutes
    before each crash.


    How would you investigate, isolate the root cause, and fix the leak without
    just raising the memory limit?
  hints:
    - >-
      Raising the memory limit only delays the OOM kill; you need to find what
      is retained.
    - >-
      Think about comparing heap snapshots over time and checking unbounded
      structures like caches, listeners, or closures.
  answer: >
    - **Diagnosis:** The linearly rising post-GC heap baseline confirms a memory
    leak, and the rising event-loop lag is GC thrashing as the runtime struggles
    to reclaim space near the 2 GB limit.


    **Investigation & Fix**

    1. **Capture two heap snapshots** (e.g., 15 minutes and 45 minutes after
    startup) in a staging or canary pod using `--heapsnapshot-signal` or the
    inspector, and diff them to find constructors with growing retained size.

    2. **Inspect dominator paths** back to GC roots (global maps, `EventEmitter`
    listener arrays, timers, or closures capturing large request/response
    buffers).

    3. **Bound or clean up the retained structure:** Replace unbounded caches
    with an LRU cache (`max` entries + TTL), remove event listeners on
    request/socket close, and avoid capturing full request payloads in
    long-lived callbacks.

    4. **Add regression protection:** Alert on post-GC heap growth rate
    (`heap_used_after_gc` trend) and run a soak test in CI before rolling out
    the fix.
---

## Beginner

A **memory leak** occurs when a program allocates memory and fails to release it back to the runtime or operating system after it is no longer needed. In manual languages like C or C++, this happens when `free()` is forgotten. In garbage-collected languages like Java, Go, Python, or JavaScript, it happens when objects are still reachable from a live root reference—even though the application will never use them again.

**Analogy:** Imagine a library where borrowers never return books, and the librarian is not allowed to throw away any book that is still checked out. Even if nobody reads those books anymore, the shelves eventually fill up and no new books can be added.

```mermaid
flowchart TD
  Alloc["Allocate object for request"] --> Store["Store reference in global map or listener"]
  Store --> Done["Request finishes"]
  Done --> Check{"Reference removed?"}
  Check -- "Yes" --> Reclaim["GC reclaims memory"]
  Check -- "No" --> Retain["Object stays retained on heap"]
  Retain --> Grow["Post-GC heap baseline grows"]
  Grow --> OOM["GC thrashing and OOM kill"]
```

### When memory leaks happen most often
- **Unbounded in-memory caches:** Storing session data, user profiles, or computed results in a `Map` or dictionary without a maximum size or TTL.
- **Forgotten listeners and timers:** Registering callbacks on a long-lived emitter, bus, or `setInterval` without unsubscribing when a request or component ends.
- **Closures and buffers:** Holding a reference to a small slice or callback that accidentally captures a large parent buffer or request context.

### When rising memory is not a leak
- **Warm-up caching:** A bounded cache filling up to its configured `max_size` and then plateauing is normal behavior, not a leak.
- **Traffic growth:** Higher concurrent requests naturally require more active heap, which drops again when traffic subsides.

## Intermediate

Memory leaks are deceptive because they rarely fail immediately. Instead, they degrade performance gradually through **GC pressure** before triggering a sudden **Out-of-Memory (OOM) kill** by the kernel or container orchestrator.

### Trade-offs and failure modes
- **Heap growth vs. CPU thrashing:** Before a process hits its `cgroup` memory limit, the garbage collector spends an increasing share of CPU scanning objects that cannot be freed, driving up tail latency (`p99`) across all requests.
- **Masking leaks with larger instances or restarts:** Increasing container RAM or scheduling periodic pod restarts buys time during an incident, but it increases infrastructure cost and hides a bug that can still OOM under a traffic spike.
- **Off-heap and native leaks:** Buffers allocated outside the managed heap (such as C bindings, DirectByteBuffers, or unclosed file descriptors/sockets) will not appear in standard managed heap dumps yet still trigger container OOM kills.

### Detection and mitigation knobs

| Knob / Signal | Typical target | Purpose |
| --- | --- | --- |
| Post-GC heap baseline | Flat over steady load | Distinguishes true leaks from normal allocation sawtooth |
| In-process cache cap | `<= 20%–30%` of heap | Prevents caches from starving request-processing memory |
| Cache TTL | `1–15 minutes` | Ensures stale entries expire even without eviction pressure |
| Container memory limit vs. heap max | Heap `<= 70%–80%` of limit | Leaves headroom for runtime, stack, and off-heap buffers |

### Common mistakes
- **Checking only current RSS instead of post-GC heap:** High memory right before a GC cycle is normal; only the *post-GC baseline* proves retention.
- **Putting `WeakRef` everywhere instead of fixing ownership:** Weak references help for metadata keyed by object identity, but explicit lifecycle cleanup (`close()`, `unsubscribe()`, bounded LRU) is clearer and predictable.
- **Taking a single heap dump:** A single snapshot shows what is big, not what is *growing*. Diffing two snapshots separated by 15–30 minutes reveals the actual leak.

## Worked Example

Consider a Node.js webhook service where pods OOM-kill every few hours. Diffing two heap snapshots taken 20 minutes apart shows `WebhookRecord` instances growing from 12,000 to 195,000, retained by an array inside a global `auditLog` map:

```ts
// Leak: unbounded Map + retained closures on every webhook call
const recentDeliveries = new Map<string, { payload: Buffer; retry: () => void }>();

export function handleWebhook(id: string, payload: Buffer) {
  recentDeliveries.set(id, {
    payload, // 50 KB buffer retained forever
    retry: () => processPayload(payload),
  });
  return processPayload(payload);
}
```

Inspecting the dominator tree in the heap diff confirms `recentDeliveries -> Map -> table -> WebhookRecord -> payload (Buffer)` has no eviction path.

**Fix:** Bound the structure with a fixed capacity and TTL (or store only a small ID/status instead of the full `Buffer`), and release references once processing completes:

```ts
import { LRUCache } from "lru-cache";

// Fixed: bounded capacity + TTL, and no large Buffer retained after processing
const recentDeliveries = new LRUCache<string, { status: string }>({
  max: 10_000,
  ttl: 5 * 60 * 1000, // 5 minutes
});

export async function handleWebhook(id: string, payload: Buffer) {
  recentDeliveries.set(id, { status: "accepted" });
  return processPayload(payload);
}
```

After deploying this change, the post-GC heap plateaus at ~210 MB instead of climbing to the 2 GB container limit.
