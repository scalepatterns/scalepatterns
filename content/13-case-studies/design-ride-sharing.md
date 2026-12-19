---
slug: design-ride-sharing
number: 379
title: Design a Ride-Sharing Service
track: interview-case-studies
summary: >-
  High-throughput GPS ingestion into H3/Geohash spatial indexes, ETA-ranked
  dispatch, and strongly consistent trip state transitions.
prerequisites:
  - websockets
  - distributed-locks
related:
  - optimistic-locking
  - sharding
  - event-driven-architecture
  - tail-latency
verifiedAt: "2026-12-04"
sources:
  - title: "Redis Geospatial Indexes Documentation"
    org: "Redis"
    url: "https://redis.io/docs/latest/develop/data-types/geospatial/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "PostgreSQL Concurrency Control"
    org: "PostgreSQL"
    url: "https://www.postgresql.org/docs/current/mvcc.html"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Managing Critical State"
    org: "Google SRE"
    url: "https://sre.google/sre-book/managing-critical-state/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why do ride-sharing systems store live driver GPS coordinates in an
        in-memory spatial index (e.g., Redis Geo or H3 in RAM) instead of
        updating a disk-backed SQL table every 3 seconds?
      options:
        - SQL databases cannot store floating-point numbers
        - >-
          Millions of drivers sending GPS updates every few seconds would
          saturate disk I/O, while live locations are ephemeral and expire
          quickly
        - In-memory stores do not use CPU
        - GPS coordinates must be deleted after 1 millisecond
      answer: 1
      explanation: >-
        Live driver coordinates change every 3–5 seconds; keeping current
        positions in RAM with short TTLs handles massive write throughput while
        streaming history to Kafka for analytics.
    - question: >-
        Why does matching rank nearby drivers by road-network ETA rather than
        straight-line (Euclidean) distance?
      options:
        - Straight-line distance ignores rivers, highways, and one-way streets that can make a "close" driver 15 minutes away
        - Straight-line distance cannot be computed in Python
        - Road-network ETA eliminates the need for GPS
        - Straight-line distance uses more RAM
      answer: 0
      explanation: >-
        A driver across a river or on an opposite highway direction may be
        physically close but take far longer to arrive than a driver slightly
        farther along the same road.
    - question: >-
        Why must trip assignment (matching a driver to a rider) use strong
        consistency?
      options:
        - To make maps render in 3D
        - >-
          To guarantee that two concurrent riders are never assigned the exact
          same driver at the same time
        - To avoid using HTTP
        - To compress GPS payloads
      answer: 1
      explanation: >-
        Double-booking a driver breaks the physical trip experience; atomic
        conditional updates or distributed locks ensure only one match succeeds.
  intermediate:
    - question: >-
        What advantage does a hexagonal spatial grid (like H3) have over
        rectangular Geohash grids for proximity search?
      options:
        - Hexagons have uniform distance from center to all 6 neighbors, avoiding edge-case distortion near corners
        - Hexagons require zero memory
        - Geohash cannot index North America
        - Hexagons eliminate the need for sharding
      answer: 0
      explanation: >-
        Rectangular grids have diagonal neighbors farther from the center than
        orthogonal neighbors; hexagons provide uniform neighbor distances for
        smoother k-ring expansion.
    - question: >-
        What happens if a driver's phone loses cellular connectivity right
        before a ride offer is dispatched, and there is no location TTL?
      options:
        - >-
          The ghost driver stays in the spatial index and repeatedly receives
          unanswered ride offers, delaying rider matching
        - The rider's app automatically drives the car
        - Redis crashes immediately
        - Kafka deletes the city shard
      answer: 0
      explanation: >-
        Expiring stale driver entries via a 15–30s TTL ensures disconnected
        drivers drop out of the active matching pool automatically.
    - question: >-
        How should a Trip Service handle a driver tapping "Accept" right as the
        15-second offer timer expires on the server?
      options:
        - Accept both the driver and the next driver in line
        - >-
          Enforce an atomic compare-and-set state transition on the trip/offer
          row so only one winner transitions from OFFERED to ACCEPTED
        - Restart the WebSocket gateway
        - Ignore the database state and trust the client clock
      answer: 1
      explanation: >-
        Optimistic locking (`WHERE state = 'OFFERED' AND version = v`)
        serializes racing state transitions cleanly at the database boundary.
scenario:
  prompt: >
    After a major stadium concert ends, 80,000 riders open the app in the same
    2-square-kilometer area and request rides simultaneously. Your Location
    Service and Dispatch Service in that city shard experience severe CPU
    saturation, and several drivers report receiving two conflicting ride
    assignments.


    Explain how to prevent double-assignments and keep the dispatch pipeline
    stable during extreme localized spikes.
  hints:
    - Separate ephemeral location writes from strongly consistent trip state transitions.
    - Consider rider request throttling/queuing, offer state locking, and dynamic surge/batching.
  answer: >
    1. **Prevent double-assignment:** Guard driver availability and trip state
    transitions with atomic conditional writes (e.g., PostgreSQL optimistic
    locking `WHERE status = 'AVAILABLE'` or Redis lease lock) so a driver can
    only accept one active offer at a time.

    2. **Absorb localized spikes:** Place a Dispatch Queue/Batching window
    (e.g., 2–5s matching ticks) in front of the ETA router instead of running
    synchronous N×M road-graph queries per tap, and apply per-rider debounce/rate
    limits.

    3. **Graceful degradation:** If the ETA routing service degrades, fall back
    to cached speed-adjusted Haversine estimates for initial candidate
    filtering.
---

## Beginner

A **ride-sharing service** ingests continuous GPS updates from moving drivers, matches riders with the fastest nearby available driver, and tracks every trip safely from request to completion.

**Analogy:** Imagine an air-traffic control tower. Planes (drivers) broadcast their coordinates every few seconds onto a live radar screen (in-memory spatial index). When a runway slot (rider request) opens, controllers pick the closest plane by flight path (road ETA) and lock in that single assignment on the official flight strip (strongly consistent trip DB) so two controllers never assign the same plane twice.

```mermaid
flowchart LR
  Driver["Driver App"] -- "GPS every 3-5s (WebSocket/gRPC)" --> LocGW["Location Gateway"]
  LocGW --> GeoIdx["In-Memory Spatial Index (Redis Geo / H3)"]
  LocGW -- "async telemetry" --> Kafka["Kafka -> Trip History"]
  Rider["Rider App"] -- "POST /rides" --> TripSvc["Trip Service (Postgres + Optimistic Lock)"]
  TripSvc --> Dispatch["Dispatch / Matching Service"]
  Dispatch --> GeoIdx
  Dispatch --> ETA["ETA / Road Graph Service"]
  Dispatch -- "atomic offer lock" --> TripSvc
  Dispatch -- "push offer" --> Driver
```

### Tech stack and information flow
- **Location Ingestion:** Driver apps send `{driver_id, lat, lng, bearing}` every 3–5 seconds over WebSocket/gRPC. The Location Gateway updates the **in-memory spatial index** (sharded by city/region) with a 15–30s TTL and streams raw pings to **Kafka** for ETA training and billing verification.
- **Matching Flow:** Rider requests a ride $\rightarrow$ Dispatch queries the spatial index for `AVAILABLE` drivers in nearby **H3/Geohash** cells $\rightarrow$ **ETA Service** scores top candidates along the road network $\rightarrow$ Dispatch acquires an atomic offer lock on the best driver and pushes a 15s offer.
- **Trip State Flow:** Driver acceptance executes a strongly consistent state transition (`OFFERED -> ACCEPTED -> IN_PROGRESS -> COMPLETED`) in **PostgreSQL** (partitioned by city/region).

### When to use in-memory spatial indexes vs. PostGIS
- **In-memory (Redis Geo / H3):** Essential for high-frequency live driver tracking (millions of writes/sec).
- **PostGIS:** Better for static geofences, airport pickup zones, and offline spatial analytics.

## Intermediate

Ride-sharing splits cleanly into two consistency domains: **high-throughput, eventually consistent location streaming** and **low-throughput, strongly consistent trip state machines**.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Spatial index** | QuadTree | Geohash / H3 Hexagonal Grid | QuadTrees adapt to density but are complex to shard and update; **H3/Geohash** maps `(lat, lng)` to deterministic cell IDs for $O(1)$ sharded lookups. |
| **Dispatch model** | Greedy instant match | Short batching window (`2–5 s`) | Instant matching can produce globally suboptimal pairs; **micro-batching** matches riders and drivers together for lower average wait times and lower ETA CPU load. |
| **Concurrency control** | Distributed Redis lock only | DB conditional update (`version` / `state`) | Redis locks can expire during GC pauses; **DB optimistic locking** on the source-of-truth trip/driver row prevents double-booking. |

### SRE failure modes and mitigations
- **Ghost drivers:** Drivers lose signal and stop sending pings, but remain in the pool. **Mitigation:** Attach a short TTL (15–30s) to every driver's spatial entry so silent drivers expire automatically.
- **Localized surge hotspots:** Concerts or storms flood one city cell. **Mitigation:** Shard by city/region, batch matching requests in 2–5s ticks, and shed excess polling/ETA refreshes gracefully.
- **Double-dispatch race:** Two dispatchers offer the same driver simultaneously. **Mitigation:** Transition driver state atomically (`AVAILABLE -> OFFERED`) with a short offer lease before sending the push.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Driver GPS ping interval | `3–5 s` | Balances location freshness vs. mobile battery/data |
| Spatial index TTL | `15–30 s` | Auto-evicts disconnected ghost drivers |
| Driver offer timeout | `10–15 s` | Limits rider wait before cascading to next driver |
| Match p99 latency | `< 2–5 s` | Keeps ride-request experience responsive |

### Capacity estimation, surge pricing, map matching & payments
- **Illustrative sizing:** 1M active drivers sending ~100-byte GPS pings every 4s generates ~250k writes/sec (~25 MB/s ingress). Storing each driver's live state (~200 bytes) in Redis Geo/H3 requires only ~200 MB RAM, while raw telemetry streams to Kafka (~2.1 TB/day) for trip replay and ETA model training.
- **Dynamic / Surge pricing:** Aggregate active driver supply vs. rider demand per **H3 cell** over rolling 1–2 minute windows. When a rider requests an estimate, issue a signed `fare_quote_id` with a short TTL (e.g., 3 minutes) so the quoted price is locked against race conditions during dispatch.
- **Global matching, decline suppression & map matching:** Run short-tick (2–5s) **bipartite matching** (minimizing global pickup ETA across nearby riders and drivers) rather than purely greedy matching, and track recently declined `driver_id`s per trip so the same driver isn't re-offered immediately. Snap noisy raw GPS coordinates to road segments using **Hidden Markov Model (HMM) map matching**, and stream the assigned driver's live position to the rider over WebSocket.
- **Payments, multi-region & offline edge cases:** Shard/pin cities to regional clusters (`us-west`, `eu-central`) for low-latency dispatch. Place a card **pre-authorization hold** on trip start, support mid-trip destination updates and cancellation-fee state transitions, and reconcile trips via idempotent client receipts if a driver completes a ride inside an underground garage with no cellular signal. Alert on match `p99`, ETA service errors, and offer-acceptance drops.

### Common mistakes
- **Writing every GPS ping to a relational DB:** Melts disk IOPS at scale.
- **Using straight-line distance as final ranking:** Sends drivers across uncrossable rivers or highways.
- **Allowing unguarded state transitions:** Lets a driver accept a ride right as it times out or cancels.

## Worked Example

Suppose an illustrative Trip & Dispatch Service uses **PostgreSQL optimistic locking** (`version` + `status` check) to guarantee a driver can never be double-booked across concurrent dispatch workers:

```sql
CREATE TABLE driver_status (
  driver_id        UUID PRIMARY KEY,
  city_id          INT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('OFFLINE', 'AVAILABLE', 'OFFERED', 'ON_TRIP')),
  current_trip_id  UUID,
  version          BIGINT NOT NULL DEFAULT 0,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic conditional claim: succeeds for at most ONE dispatcher
UPDATE driver_status
SET status = 'OFFERED',
    current_trip_id = $1,
    version = version + 1,
    updated_at = NOW()
WHERE driver_id = $2
  AND status = 'AVAILABLE'
  AND version = $3
RETURNING driver_id, version;
```
