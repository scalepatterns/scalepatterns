---
slug: thread-safety
number: 43
title: Thread Safety
track: runtime-caching
summary: >-
  Thread-safe code behaves correctly under concurrent execution without data
  corruption or race conditions.
prerequisites:
  - race-conditions
related:
  - deadlocks
  - optimistic-locking
  - pessimistic-locking
quiz:
  beginner:
    - question: What makes a function or data structure thread-safe?
      options:
        - >-
          It maintains its invariants and produces correct results even when
          multiple threads execute it concurrently
        - It runs on a single CPU core only
        - It never uses more than 1 MB of RAM
        - It is written in an interpreted language
      answer: 0
      explanation: >-
        Thread safety guarantees that concurrent reads and writes cannot
        interleave in a way that corrupts shared state or breaks invariants.
    - question: Which approach avoids shared mutable state altogether?
      options:
        - Using global variables without locks
        - Using immutable data structures or thread-local state
        - Disabling CPU hyper-threading
        - Increasing the thread pool size
      answer: 1
      explanation: >-
        If state cannot be mutated after creation (immutability) or is not
        shared across threads (thread-local), concurrent threads cannot
        interfere with each other.
    - question: >-
        Why is `count = count + 1` on a shared integer NOT thread-safe without
        synchronization?
      options:
        - Addition is not supported on 64-bit CPUs
        - Integers are always stored on disk
        - >-
          It is a read-modify-write sequence that two threads can interleave,
          causing a lost update
        - The compiler automatically converts it to a float
      answer: 2
      explanation: >-
        Two threads can both read `count = 5`, both compute `6`, and both write
        `6`, losing one increment.
  intermediate:
    - question: >-
        When is an atomic Compare-And-Swap (CAS) operation generally preferred
        over a mutex?
      options:
        - When protecting a complex multi-table database transaction
        - When you want to guarantee strict FIFO ordering across 100 threads
        - When threads must perform blocking network I/O while holding the lock
        - >-
          For simple single-variable updates (like counters or flags) under
          low-to-moderate contention
      answer: 3
      explanation: >-
        Atomic CAS operations avoid kernel context switches and lock overhead
        for simple primitives, though heavy contention can cause spin retries.
    - question: What is false sharing in multi-threaded applications?
      options:
        - >-
          Independent variables modified by different CPU cores that happen to
          sit on the same CPU cache line, causing cache invalidation ping-pong
        - Two services sharing the same DNS name
        - Two threads sharing a read-only configuration map
        - A database replica lagging behind the primary
      answer: 0
      explanation: >-
        Even when threads touch logically separate fields, sharing a 64-byte
        cache line forces cores to repeatedly invalidate each other's L1/L2
        caches.
    - question: >-
        Why can holding a mutex while making a synchronous network call severely
        degrade throughput?
      options:
        - Mutexes encrypt network packets
        - >-
          All other threads needing that lock block for the entire network round
          trip, serializing the service
        - Network cards cannot send packets while a mutex is locked
        - The garbage collector deletes the mutex after 10 ms
      answer: 1
      explanation: >-
        Locks should be held for nanoseconds or microseconds in memory; holding
        them across millisecond-scale I/O turns parallel workers into a
        single-file queue.
scenario:
  prompt: >
    A high-throughput Go/Java metrics aggregator maintains an in-memory map of
    `endpoint -> { count, totalLatencyMs }` updated by 64 worker threads.

    Recently, the service began:

    1. Occasionally crashing with `concurrent map read and map write`.

    2. After someone wrapped the whole request handler in a single global mutex,
    throughput dropped by 75% and CPU utilization fell from 80% to 15%.


    How do you fix both the crash and the throughput collapse?
  hints:
    - >-
      Think about lock granularity: what actually needs to be synchronized, and
      for how long?
    - 'Consider sharded maps, atomic counters, or per-thread aggregation.'
  answer: >
    - **Root cause:** Unsynchronized map access caused the crash, while a
    coarse-grained global mutex around the entire handler serialized all 64
    workers—especially if any I/O or slow work happened inside the lock.


    **Fix**

    1. **Shrink the critical section:** Never hold a lock across I/O or request
    parsing; acquire it only for the in-memory update.

    2. **Reduce contention with sharding or thread-local aggregation:** Use a
    sharded/concurrent map (e.g., `ConcurrentHashMap` or 64-bucket sharded map)
    or per-worker local maps flushed periodically.

    3. **Use atomic counters:** For known endpoints, store `atomic.Int64` /
    `LongAdder` fields inside each entry so increments are lock-free after the
    map lookup.

    4. **Verify with race detectors:** Run tests under `-race` (Go) or stress
    tests in CI to catch any remaining data races.
---

## Beginner

**Thread safety** means that a piece of code, data structure, or service behaves correctly when multiple threads execute it concurrently. Regardless of how the operating system schedules those threads, shared invariants hold and no data is corrupted.

**Analogy:** Think of a shared whiteboard in an office. If two people try to erase and rewrite the same number at the exact same moment, the result is illegible. Giving one person the marker at a time (a lock), giving each person their own section (isolation), or using a sticky note that is never edited—only replaced (immutability)—keeps the board accurate.

```mermaid
flowchart TD
  Start["Multiple threads access state"] --> Shared{"Is state mutable and shared?"}
  Shared -- "No: immutable or thread-local" --> Safe["Thread-safe by design"]
  Shared -- "Yes" --> Sync["Synchronize access: mutex, atomics, or channels"]
  Sync --> Correct["No data races or lost updates"]
```

### When you need explicit synchronization
- **Shared in-memory caches or counters:** Multiple request threads reading and updating the same map, counter, or connection pool.
- **Lazy initialization:** Two threads checking `if (instance == null)` simultaneously can accidentally initialize a resource twice.

### When you do not need locks
- **Pure functions and immutable objects:** Data that never changes after construction can be safely read by any number of threads without locks.
- **Thread-local or request-scoped state:** Variables created inside a request handler that never escape to shared memory.

## Intermediate

Achieving thread safety is straightforward with a coarse lock, but achieving **both thread safety and high concurrency** requires minimizing contention and avoiding subtle memory-visibility bugs.

### Trade-offs and failure modes
- **Coarse-grained vs. fine-grained locks:** A single global mutex is easy to reason about, but it serializes all threads under load. Sharding state (for example, 32 or 64 lock stripes) or using lock-free atomics restores parallelism at the cost of slightly more complex code.
- **Deadlocks and lock ordering:** Acquiring multiple locks in inconsistent orders across threads can freeze the application permanently. Always enforce a strict global lock acquisition order or use timeouts (`tryLock`).
- **Visibility and reordering:** Without proper memory barriers (`volatile`, `atomic`, or mutex unlock/lock), modern CPUs and compilers can reorder reads and writes, causing one thread to observe stale or partially constructed state.

### Concurrency control options

| Mechanism | Typical use case | Overhead / Trade-off |
| --- | --- | --- |
| Immutability | Config snapshots, DTOs | Zero lock contention; extra allocation on updates |
| Atomic primitives (`CAS`, `LongAdder`) | Counters, flags, metrics | Very fast under low contention; no multi-field invariants |
| Read-write lock (`RWMutex`) | Read-heavy maps (`> 90%` reads) | Concurrent reads; writers can starve without fairness |
| Sharded map / partitioned actors | High-write in-memory state | Scales with cores; cross-shard operations are harder |

### Common mistakes
- **Check-then-act outside a lock:** Checking `if (!map.containsKey(k))` and then locking to insert still allows two threads to race between the check and the lock.
- **Holding locks across network or disk I/O:** A single slow downstream call while holding a mutex stalls every other worker thread.
- **Forgetting that compound operations on thread-safe collections are not atomic:** Calling `get()` then `put()` on a `ConcurrentHashMap` is still a race unless you use `computeIfAbsent()` or `merge()`.
