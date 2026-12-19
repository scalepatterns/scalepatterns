---
slug: clock-skew
number: 96
title: Clock Skew
track: performance-networking
summary: >-
  Clock skew is disagreement between machine clocks caused by drift or
  synchronization delays.
prerequisites:
  - distributed-locks
related:
  - network-partitions
  - leader-election
  - eventual-consistency
  - distributed-tracing
quiz:
  beginner:
    - question: What causes clock skew between two servers in a data center?
      options:
        - JSON serialization slows down CPU frequency
        - TCP packets always reverse server clocks
        - >-
          Quartz crystal oscillators drift at slightly different rates, and
          network synchronization (NTP) has variable delay
        - Servers in different racks run on different time zones
      answer: 2
      explanation: >-
        Physical hardware oscillators drift with temperature and age, and NTP
        sync over a variable-latency network leaves residual offset between
        machines.
    - question: >-
        Why should you use a monotonic clock instead of a wall clock
        (`Date.now()` / `time.time()`) to measure elapsed request duration or
        timeouts?
      options:
        - Monotonic clocks return formatted ISO-8601 strings
        - Monotonic clocks are synchronized across all servers on the internet
        - Wall clocks only update once per hour
        - >-
          Wall clocks can jump backward or forward during NTP adjustments or
          leap seconds, producing negative or huge fake durations
      answer: 3
      explanation: >-
        A monotonic clock always moves forward at a steady rate on that host,
        making it safe for elapsed time, timeouts, and TTLs.
    - question: >-
        Why is 'Last-Write-Wins' (LWW) using client or server wall-clock
        timestamps dangerous in a distributed database?
      options:
        - >-
          A node whose clock is 500 ms ahead can silently overwrite newer writes
          from a node with an accurate clock
        - Wall-clock timestamps cannot be stored in SQL
        - LWW deletes all rows older than 1 second
        - Timestamps disable database indexes
      answer: 0
      explanation: >-
        If Server B's clock is fast, its older write carries a higher timestamp
        and beats Server A's genuinely newer write, causing silent data loss.
  intermediate:
    - question: >-
        What is the key limitation of NTP (Network Time Protocol) over standard
        data-center networks?
      options:
        - NTP only works on Windows
        - >-
          Asymmetric network routing and congestion limit NTP accuracy to
          roughly 1–50 ms (or worse under spikes), and NTP can step clocks
          backward
        - NTP stops working if CPU usage exceeds 50%
        - NTP synchronizes monotonic clocks globally
      answer: 1
      explanation: >-
        NTP assumes symmetric round-trip paths; network congestion or asymmetric
        paths introduce uncertainty, and large offsets can trigger clock steps.
    - question: How does Google Spanner's TrueTime API handle clock uncertainty?
      options:
        - It assumes all clocks are identical to the nanosecond
        - It disables transactions whenever NTP drifts by 1 ms
        - >-
          It returns a bounded time interval [earliest, latest] using GPS +
          atomic clocks and waits out the uncertainty window before committing
        - It uses browser JavaScript clocks as the source of truth
      answer: 2
      explanation: >-
        TrueTime exposes clock uncertainty explicitly as an interval and uses a
        'commit wait' so causally ordered transactions never overlap.
    - question: >-
        Which mechanism orders distributed events reliably *without* relying on
        synchronized physical wall clocks?
      options:
        - Cron jobs running every minute
        - Converting UTC to local time zones
        - Increasing the DNS TTL
        - >-
          Logical clocks (Lamport timestamps / vector clocks) or a
          single-sequencer / consensus term
      answer: 3
      explanation: >-
        Logical clocks and consensus log indexes track causal 'happens-before'
        relationships directly from message passing rather than physical time.
scenario:
  prompt: >
    A distributed cache-invalidation service stamps every write with
    `wall_clock_ms` on the API node and stores it in a replicated key-value
    store using Last-Write-Wins (LWW).

    Meanwhile, your rate limiter computes request duration as `end = Date.now();
    duration = end - start` to enforce a 5-second lease.

    During an incident:

    - One API node's NTP daemon steps its clock backward by 4 seconds; suddenly
    its lease checks think 5 seconds haven't elapsed for 9 seconds, holding
    locks too long.

    - Another node's clock drifts +12 seconds ahead; its stale writes overwrite
    newer writes from healthy nodes for 20 minutes.


    Fix both bugs and explain how to order distributed writes safely.
  hints:
    - Separate local elapsed-time measurement from distributed event ordering.
    - >-
      Think about monotonic clocks locally and logical versions/fencing tokens
      remotely.
  answer: >
    1. **Fix local duration/lease checks:** Switch all elapsed-time, timeout,
    and lease-expiry calculations from wall clock (`Date.now()`, `time.time()`)
    to a **monotonic clock** (`performance.now()`, `time.monotonic()`,
    `clock_gettime(CLOCK_MONOTONIC)`). Monotonic clocks never jump backward on
    NTP adjustments.

    2. **Fix distributed write ordering:** Replace wall-clock LWW with
    **explicit version numbers / compare-and-swap (CAS)**, **Lamport / hybrid
    logical clocks**, or **consensus-assigned sequence numbers** (e.g., Raft log
    index or DB `SERIAL`/epoch).

    3. **Add operational guardrails:** Monitor `ntp_offset_seconds` across the
    fleet, configure NTP to **slew** (gradually adjust rate) rather than
    **step** (jump) clocks in production, and use fencing tokens on distributed
    locks so a slow or skewed node cannot corrupt state.
---

## Beginner

**Clock skew** is the difference in reported time between two machines' physical clocks. Even when servers synchronize over the internet using NTP (Network Time Protocol), hardware crystal drift and variable network delays mean no two servers ever share the exact same instant.

**Analogy:** Imagine two referees at opposite ends of a stadium using wristwatches that were set "at the same time" an hour ago. One watch runs slightly fast and the other slightly slow. Using those watches to decide which runner crossed the finish line 10 milliseconds earlier is unreliable—you need a single finish-line camera or a stopwatch started locally.

```mermaid
flowchart LR
  S1["Server A: 12:00:00.100"] --> Write1["Writes X=1 at t=100ms"]
  S2["Server B (Skew +500ms): 12:00:00.600"] --> Write2["Writes X=2 earlier, stamped t=600ms"]
  Write1 --> LWW["LWW Store picks t=600ms"]
  Write2 --> LWW
  LWW --> Loss["Newer write X=1 silently lost"]
```

### When physical clocks are safe
- **Human-facing timestamps and logs:** Showing "created at 14:32 UTC" or sorting approximate log lines within a few milliseconds.
- **Coarse cache TTLs:** Expiring a 1-hour session token where a few milliseconds of skew does not matter.

### When physical clocks break systems
- **Measuring elapsed time or timeouts:** NTP adjustments can jump a wall clock backward, making `end - start` negative.
- **Ordering distributed writes:** Relying on timestamps for Last-Write-Wins or distributed lock leases.

## Intermediate

Operating systems provide two fundamentally different clocks: **wall-clock time** (`CLOCK_REALTIME`), which tracks calendar time and can jump forward or backward during NTP sync, and **monotonic time** (`CLOCK_MONOTONIC`), which only ever ticks forward since boot and is meaningful only on a single host.

### Trade-offs and failure modes
- **NTP stepping vs. slewing:** A sudden large NTP *step* moves the wall clock backward, breaking timers, JWT `nbf`/`exp` checks, and duration metrics. *Slewing* speeds up or slows down the clock smoothly (~0.5 ms/sec) but takes longer to correct large drift.
- **Last-Write-Wins (LWW) data loss:** Any node with a forward-skewed clock wins every conflict until its clock is corrected, silently discarding writes from accurate nodes.
- **Distributed lock lease expiry:** If Server A holds a 10-second lock and pauses for 11 seconds (GC pause or skewed clock), Server B acquires the lock; when Server A resumes, both think they hold the lock unless **fencing tokens** are checked.
- **Logical vs. physical clocks:** Lamport clocks, vector clocks, and Hybrid Logical Clocks (HLC) establish causal ordering without requiring nanosecond physical sync, though they add metadata or coordination overhead.

### Tunable knobs

| Mechanism | Typical accuracy / behavior | Use case |
| --- | --- | --- |
| `CLOCK_MONOTONIC` | `ns` local precision, never jumps | Timeouts, rate limiters, latency histograms |
| Standard NTP | `1–50 ms` across data center | Log correlation, coarse TTLs |
| PTP / Hardware time sync | `< 100 us` (NIC + switch support) | Financial trading, bounded-uncertainty DBs |
| Lamport / HLC + CAS | Exact causal ordering | Conflict detection, optimistic locking |

### Common mistakes
- **Using `Date.now()` / `System.currentTimeMillis()` for latency or retries:** Always use `performance.now()`, `System.nanoTime()`, or `time.monotonic()`.
- **Assuming cloud VMs never drift:** Virtualized hypervisors can freeze or skew guest clocks during live migration or CPU contention.
- **Using timestamps as unique IDs:** Clock backward steps can generate duplicate IDs; use UUIDv4/ULID with random bits or database sequences.

## Worked Example

Here is a classic Go bug where wall-clock time (`time.Now()` before Go's monotonic stripping, or persisting Unix timestamps) breaks a rate limiter / timeout check when NTP steps the clock backward—and the exact fix using a monotonic clock and versioned CAS for distributed state.

**Buggy code (wall-clock Unix milliseconds):**

```python
import time

class LeaseGuard:
    def __init__(self, ttl_ms: int):
        # BUG: time.time() uses wall-clock time (CLOCK_REALTIME).
        # If NTP steps the clock back 5 seconds, elapsed becomes negative!
        self.expires_at_ms = int(time.time() * 1000) + ttl_ms

    def is_expired(self) -> bool:
        now_ms = int(time.time() * 1000)
        return now_ms >= self.expires_at_ms
```

If `ttl_ms = 5000` and NTP steps the system clock back by `10,000 ms` right after `__init__`, `is_expired()` stays `False` for **15 seconds** instead of 5 seconds.

**Fixed code (monotonic clock locally + versioned CAS remotely):**

```python
import time

class SafeLeaseGuard:
    def __init__(self, ttl_ms: int):
        # FIX: time.monotonic_ns() uses CLOCK_MONOTONIC; immune to NTP jumps.
        self.deadline_ns = time.monotonic_ns() + (ttl_ms * 1_000_000)

    def is_expired(self) -> bool:
        return time.monotonic_ns() >= self.deadline_ns

# For distributed writes across hosts, never trust wall-clock LWW.
# Use an atomic compare-and-swap (CAS) on an integer version instead:
# UPDATE config SET value = :new_val, version = version + 1
# WHERE key = :k AND version = :expected_version;
```
