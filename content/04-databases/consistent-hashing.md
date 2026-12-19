---
slug: consistent-hashing
number: 383
title: Consistent Hashing
track: databases
summary: >-
  Distributing keys across dynamic nodes using a hash ring and virtual nodes so
  adding or removing servers minimizes key movement.
prerequisites:
  - partitioning
  - sharding
  - caching
related:
  - sharding
  - caching
  - design-distributed-cache
quiz:
  beginner:
    - question: >-
        What breaks when you shard a cache across N servers using simple
        `hash(key) % N` and then add one server (N+1)?
      options:
        - Keys stay on their exact same servers
        - >-
          Almost every key changes its remainder, causing massive cache misses
          or full-cluster data reshuffling
        - Hash functions stop returning integers
        - Network packets double in size
      answer: 1
      explanation: >-
        Changing the divisor N changes `h % N` for ~(N-1)/N of all keys,
        slamming the backing database during scaling.
    - question: >-
        Approximately what fraction of keys need to move when adding 1 node to
        a cluster of N nodes under consistent hashing?
      options:
        - "100% of all keys"
        - "Roughly 1 / (N + 1) of keys"
        - "Exactly 50% of all keys"
        - "0% even for keys owned by the new range"
      answer: 1
      explanation: >-
        Only keys mapped to the new node's arc on the hash ring move; all other
        ranges stay on their existing nodes.
    - question: >-
        Why do production consistent hash rings use virtual nodes (vnodes)?
      options:
        - To turn RAM into SSD storage
        - >-
          To scatter each physical machine across many ring positions so key
          distribution and failure load stay balanced
        - To replace TLS certificates
        - To disable replication
      answer: 1
      explanation: >-
        With only 1 point per server, uneven ring gaps and single-node failover
        spikes overwhelm one neighbor; 100-200 vnodes smooth both.
  intermediate:
    - question: >-
        Without virtual nodes, what happens to the clockwise neighbor when a
        physical node crashes on a 10-node hash ring?
      options:
        - All 9 surviving nodes absorb 11% each
        - >-
          One single neighbor absorbs 100% of the crashed node's traffic, often
          triggering a cascading crash
        - Keys automatically replicate to S3
        - The ring converts to modulo hashing
      answer: 1
      explanation: >-
        Virtual nodes split each physical host's ownership into many small
        segments scattered among all peers, spreading failover load evenly.
    - question: >-
        How do you assign more keys to a beefier 64 GB server than a 16 GB
        server on a consistent hash ring?
      options:
        - Give the 64 GB server 4x as many virtual nodes on the ring
        - Put the 64 GB server on a separate ring
        - Run MD5 four times per key
        - Disable caching on the 16 GB server
      answer: 0
      explanation: >-
        Proportional vnode counts naturally weight heterogeneous hardware
        capacity.
    - question: >-
        What is a practical alternative to a dynamic hash ring used by systems
        like Redis Cluster and Figma?
      options:
        - Random per-request routing
        - >-
          Pre-allocating a fixed large number of hash slots / logical shards
          (e.g., 16,384 slots) and mapping slots explicitly to physical nodes
        - Storing all keys in DNS TXT records
        - Modulo hashing by current hour
      answer: 1
      explanation: >-
        Fixed logical hash slots provide deterministic ownership, simple slot
        migration (`ASK`/`MOVED`), and bounded rebalancing without full-ring
        recalculation.
scenario:
  prompt: >
    Your 8-node Memcached cluster uses `hash(user_id) % 8`. Every time an
    instance scales in or restarts, hit rate plunges from 96% to 14% and
    overwhelms Postgres. Also, your upcoming hardware refresh mixes 32 GB and 64
    GB nodes.


    Design the replacement routing strategy using consistent hashing with
    virtual nodes.
  hints:
    - >-
      Use ~100–200 vnodes per baseline unit of RAM capacity so the 64 GB hosts
      receive 2x the vnodes of 32 GB hosts.
    - >-
      Ensure client/proxy ring membership stays consistent via service discovery
      or central config.
  answer: >
    1. **Consistent hash ring with weighted vnodes:** Assign `150` virtual nodes
    to each 32 GB server and `300` virtual nodes to each 64 GB server on a 32-bit
    ring (`MurmurHash` / `xxHash`). Adding or removing one node moves only
    `~1/N` keys, preserving >85–90% cache hit rates.

    2. **Even failover spread:** When any node fails, its 150–300 scattered
    arcs hand off proportionally across all surviving hosts instead of piling
    onto one neighbor.

    3. **Membership convergence + stampede guard:** Sync node lists via
    health-checked service discovery and pair misses with `singleflight`
    coalescing so newly moved keys warm up without spiking Postgres.
tradeoff:
  constraint: >-
    Simple modulo hashing (`hash % N`) remaps nearly every key whenever cluster
    size changes, causing cache-miss storms or massive data migrations.
  decision: >-
    Map both keys and weighted virtual nodes onto a consistent hash ring (or a
    fixed large table of logical hash slots) so topology changes move only `~1/N`
    keys.
  tradeoffAccepted: >-
    Clients or proxies must maintain and synchronize ring/slot metadata,
    requiring O(log V) ring lookup and safeguards against hot keys or split-brain
    membership views.
  flipCondition: >-
    For tiny static clusters that never resize, or stateless round-robin pools,
    simple hashing or stateless LB avoids ring-state coordination.
---

## Beginner

When spreading data or cache keys across multiple servers, naive modulo hashing (`hash(key) % N`) breaks horribly the moment a server crashes or you add capacity: changing `N` remaps almost every key at once. **Consistent hashing** solves this by keeping nearly all keys on their existing nodes during cluster changes.

**Analogy:** Imagine seating guests around a circular clock face (`0` to `360` degrees). Each server claims a few spots around the circle, and each key sits at its hashed angle and walks clockwise to the nearest server. Adding one new server only steals keys from its immediate counter-clockwise neighbor—everyone else stays put.

```mermaid
flowchart LR
  Key["Key: user_482 -> Hash = 215"] --> Ring["Hash Ring (0 .. 2^32 - 1)"]
  Ring -- "Walk Clockwise to Nearest Vnode" --> Vnode["Node B (vnode #42 at 240)"]
  Vnode --> Server["Physical Server B"]
```

### Why virtual nodes (vnodes) are essential
1. **Even key balance:** Placing each physical node at 100–200 random points on the ring prevents unlucky clustering when `N` is small.
2. **Smooth failover:** If Server B dies, its 150 small arcs hand off to many different surviving servers rather than dumping 100% of Server B's load onto Server C.
3. **Weighted capacity:** A server with 2× RAM simply gets 2× as many virtual nodes.

## Intermediate

### Consistent Hashing vs. Fixed Hash Slots vs. Rendezvous Hashing

| Approach | Used By | Key Properties |
| :--- | :--- | :--- |
| **Hash Ring + Vnodes** | Dynamo, Cassandra, Memcached clients | Minimal `1/N` movement, easy capacity weighting via vnode count |
| **Fixed Logical Slots** | Redis Cluster (16,384 slots), Figma (`1024` logical shards) | Explicit slot-to-host table, deterministic live slot handoff (`MOVED`/`ASK`) |
| **Rendezvous (HRW) Hashing** | Load balancers, CDNs | Computes `score(key, node)` per node and picks max; zero ring state, `O(N)` per lookup |

### Operational pitfalls
- **Stale ring views across clients:** If Client A thinks Node 4 is dead and Client B thinks it's alive, requests split across different cache nodes (causing cache misses or stale reads). Use health-checked service discovery or a small proxy tier so ring membership converges quickly.
- **Hot keys still melt one node:** Consistent hashing distributes *distinct* keys evenly, not identical traffic to one viral key—hot keys still require replication (`key#1..N`) or local in-process L1 caching.
- **Vnode tuning balance:** Too few virtual nodes (`< 20`) creates uneven data skew; too many (`> 10,000` per host) bloats client memory and slows ring rebuilds during rolling deploys. Typically `100–250` vnodes per host hits the sweet spot.
- **Cold-cache stampedes on node join:** When a new node claims `1/N` of the ring, its keys start empty—combine `singleflight` request coalescing and gradual warm-up to shield backing databases.
