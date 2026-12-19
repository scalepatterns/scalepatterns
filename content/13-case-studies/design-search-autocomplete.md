---
slug: design-search-autocomplete
number: 380
title: Design Search Autocomplete
track: interview-case-studies
summary: >-
  Sub-100ms typeahead using precomputed top-k Trie snapshots, prefix-range
  sharding, CDN edge caching, and offline log aggregation.
prerequisites:
  - caching
  - cdn
related:
  - edge-caching
  - sharding
  - tail-latency
  - rate-limiting
verifiedAt: "2026-12-04"
sources:
  - title: "Cloudflare Cache Documentation"
    org: "Cloudflare"
    url: "https://developers.cloudflare.com/cache/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Monitoring Distributed Systems"
    org: "Google SRE"
    url: "https://sre.google/sre-book/monitoring-distributed-systems/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
  - title: "Apache Kafka Documentation"
    org: "Apache Kafka"
    url: "https://kafka.apache.org/documentation/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why is a Trie (prefix tree) the classic data structure for search
        autocomplete?
      options:
        - Tries compress video files automatically
        - >-
          Tries organize strings by shared prefixes, allowing fast traversal to
          all completions starting with what the user typed
        - Tries replace SQL databases for financial transactions
        - Tries eliminate the need for HTTP
      answer: 1
      explanation: >-
        Walking down a Trie takes O(prefix_length) steps regardless of how
        many millions of queries exist in the dictionary.
    - question: >-
        How does storing the top-k (e.g., top 10) completions directly at each
        Trie node speed up reads?
      options:
        - It avoids traversing huge subtrees on every single keystroke
        - It reduces the number of characters in the alphabet
        - It encrypts the search query
        - It removes the need for a CDN
      answer: 0
      explanation: >-
        Precomputing the top-k list on each prefix node turns query serving into
        a single O(prefix_length) lookup with zero runtime sorting.
    - question: >-
        Why should the client search bar debounce keystrokes (e.g., 100–150ms)
        and skip 1-character queries when possible?
      options:
        - To break mobile keyboards
        - >-
          To cut redundant backend QPS dramatically while still feeling instant
          to the user
        - Because browsers cannot send requests faster than 1 second
        - To disable CDN caching
      answer: 1
      explanation: >-
        Fast typists generate multiple keystrokes per word; debouncing avoids
        wasting network and server capacity on intermediate characters.
  intermediate:
    - question: >-
        Why is rebuilding immutable Trie snapshots offline and swapping them
        into serving memory preferred over mutating a live Trie in-place?
      options:
        - >-
          Immutable snapshots allow lock-free reads, predictable tail latency,
          and instant rollbacks if a bad index ships
        - Live Tries cannot store UTF-8 strings
        - Offline rebuilds eliminate the need for RAM
        - Immutable snapshots automatically translate languages
      answer: 0
      explanation: >-
        In-place Trie mutations require read/write locks that spike p99
        latency and make corrupted updates hard to undo.
    - question: >-
        If you shard a massive Trie across multiple servers by prefix range
        (e.g., a-c, d-f), what skew problem can arise?
      options:
        - >-
          Common starting letters like 's' or 'c' receive far more queries and
          entries than 'x' or 'z', hotspotting those shards
        - Range sharding cannot route HTTP GET requests
        - Letters after 'm' are ignored by DNS
        - Sharding doubles prefix length
      answer: 0
      explanation: >-
        Alphabetical distribution is heavily skewed; use historical query/term
        counts to split hot prefixes (e.g., 'sa-sm', 'sn-sz') across shards.
    - question: >-
        How do you prevent offensive, spam, or PII-containing queries from
        appearing in autocomplete suggestions?
      options:
        - >-
          Apply automated blocklist/safety filtering during the offline Trie
          build plus a fast real-time deny-list overlay at the serving layer
        - Disable search logging completely
        - Let users edit the Trie directly
        - Only return 1-character suggestions
      answer: 0
      explanation: >-
        Offline filtering catches known bad terms before publishing, while a
        hot-reloadable deny-list lets SRE/Trust & Safety suppress emerging abuse
        in seconds.
scenario:
  prompt: >
    Your e-commerce search autocomplete serves 100,000 QPS with a strict <80ms
    p99 latency SLO. During a flash sale, a trending spam campaign injects
    offensive phrases into search logs, and a full Trie rebuild takes 45 minutes.
    Meanwhile, 1–3 character prefixes are overloading your origin Trie servers.


    Describe how to fix both the edge load and the emergency suppression gap.
  hints:
    - Think about CDN caching for short, high-frequency prefixes (1–3 chars).
    - Think about separating offline Trie builds from a real-time deny-list / hot-trending overlay.
  answer: >
    1. **Edge caching for short prefixes:** Short 1–3 character prefixes
    (`a`..`zzz`) represent a tiny, bounded keyspace that absorbs >50% of QPS.
    Cache them at the CDN edge (`Cache-Control: public, max-age=300`) to cut
    origin traffic dramatically.

    2. **Real-time deny-list overlay:** Serve a lightweight, hot-reloaded
    deny-list (via Redis/config push) inside the Autocomplete Service so
    offensive terms are filtered out of returned top-k lists in <5 seconds
    without waiting 45 minutes for an offline Trie rebuild.

    3. **Time-decayed offline aggregation:** Weight recent queries higher and
    require minimum distinct-user thresholds so single-bot spam cannot pollute
    rankings.
---

## Beginner

**Search autocomplete (typeahead)** predicts and displays the top-$k$ (typically 5–10) most relevant query completions as a user types each character, within a strict sub-100ms budget.

**Analogy:** Think of a dictionary with thumb tabs on the side, where someone has already written the 10 most popular words starting with `"ca"`, `"car"`, and `"cart"` right inside each tab. You don't flip through thousands of pages—you jump straight to the tab and read the top 10 list.

```mermaid
flowchart LR
  User["User Browser / App (Debounced)"] --> Edge["CDN Edge Cache (1-3 char prefixes)"]
  Edge -- "miss" --> GW["API Gateway"]
  GW --> AC["Autocomplete Service (In-Memory Trie + Deny-List)"]
  Logs["Search Query Logs"] --> Kafka["Kafka"]
  Kafka --> Agg["Flink / Spark Aggregator (Time-Decayed Weights)"]
  Agg --> Builder["Offline Trie Builder + Safety Filter"]
  Builder -- "Immutable Snapshot Swap" --> S3["Snapshot Store (S3)"]
  S3 -- "Blue/Green Reload" --> AC
```

### Tech stack and information flow
- **Read Path:** Client debounces keystrokes (100–150ms), normalizes input (lowercase, trim), and sends `GET /suggest?q=sys`. **CDN Edge** serves cached short prefixes (`1–3` chars); misses hit the **Autocomplete Service**, which walks an **in-memory Trie** in $O(\text{len}(q))$, filters against a hot-reloaded safety deny-list, and returns the precomputed top-$k$ list.
- **Write / Rebuild Path:** Completed searches stream through **Kafka** $\rightarrow$ **Flink/Spark** computes exponentially time-decayed query frequencies $\rightarrow$ **Offline Trie Builder** filters spam/PII and writes an immutable Trie snapshot to **S3** $\rightarrow$ serving nodes download and atomically swap the pointer.

### When to use Tries vs. Search Engines (Elasticsearch)
- **In-memory Trie:** Best for pure prefix matching at ultra-high QPS and <50ms p99 latency.
- **Elasticsearch / OpenSearch:** Better when you need fuzzy typo tolerance, multi-word infix matching, or personalized/faceted product filtering.

## Intermediate

Autocomplete is an **embarrassingly read-heavy** system where **precomputation** and **immutable snapshots** eliminate runtime sorting and lock contention.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Trie updates** | Mutate live Trie in-place | Rebuild immutable snapshots offline + pointer swap | Live updates require locks and complicate rollbacks; **immutable snapshots** give lock-free reads and instant rollback. |
| **Top-$k$ computation** | Traverse subtree at query time | Precompute top-$k$ at every Trie node | Runtime traversal is too slow for short prefixes (`"s"`); **precomputing top-$k$ per node** guarantees $O(\text{prefix})$ reads. |
| **Sharding** | No sharding (replicate full Trie) | Prefix-range sharding (balanced by load) | If the Trie fits in RAM (<16–32GB), **replicating the full Trie** on every node avoids cross-shard scatter-gather; shard only when the index outgrows single-node RAM. |

### SRE failure modes and mitigations
- **Keystroke flood / bot scraping:** Clients without debouncing fire requests on every character. **Mitigation:** Enforce client debouncing, CDN caching on 1–3 char prefixes, and per-IP rate limiting at the edge.
- **Bad snapshot deployment:** A corrupted offline build truncates popular queries. **Mitigation:** Run automated canary validation (e.g., verify top 1,000 head queries still return non-empty results) before swapping the snapshot, and keep the previous snapshot warm for instant rollback.
- **Abuse / offensive suggestions:** Botnets game query logs. **Mitigation:** Require minimum unique-user counts during aggregation, filter in the offline builder, and push emergency suppressions via a real-time deny-list.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| End-to-end p99 latency | `< 50–100 ms` | Suggestions must appear faster than human typing cadence |
| Client debounce window | `100–150 ms` | Cuts unnecessary intermediate QPS |
| Max prefix depth stored | `15–20 chars` | Bounds Trie height and memory footprint |
| Snapshot rebuild cadence | `15 min – 24 h` | Balances trending freshness vs. build compute cost |

### Capacity estimation, compression, localization & real-time trending
- **Illustrative sizing:** Indexing 50M unique normalized queries (avg ~25 bytes) in a **compressed Radix/Patricia Trie**—storing integer `term_id`s in `topK` arrays instead of repeating full strings—fits in ~4–8 GB of RAM, allowing full-Trie replication on every serving node at 100k+ QPS without cross-shard scatter-gather. At ~500 bytes per JSON response, 100k QPS is ~50 MB/s (~400 Mbps) before CDN offloading.
- **Prefix-range shard routing & compression:** When an index outgrows single-node RAM, store the balanced prefix-to-shard map (`a-sa -> shard_1`, `sb-sz -> shard_2`) in **etcd/ZooKeeper** watched by the API gateway, and compress single-child Trie chains into Radix edges.
- **Geo/language localization & personalization:** Partition Tries by `(country, language)` (e.g., `en-US`, `en-GB`, `de-DE`) so `"football"` or `"weather"` reflects local intent, and blend a small per-user recent-history cache at the gateway/client layer.
- **Real-time trending & typo tolerance:** Pair the `15 min – 24 h` offline Trie snapshot with a **streaming hot-trending overlay** (Flink sliding window over the last 5 minutes) merged at read time so breaking news appears in `< 1 min`. For 1-character typos, fall back to a precomputed edit-distance-1 / phonetic index only when the exact Trie lookup returns fewer than $k$ results. Alert on `p99 > 80 ms`, canary validation failures, and CDN hit-ratio drops.

### Common mistakes
- **Traversing all children of `"a"` on every request:** Causes massive latency spikes on 1-character prefixes.
- **Ignoring Unicode/whitespace normalization:** Fragments counts across `"iPhone"`, `"iphone"`, and `"iphone "`.
- **Waiting for a full Trie rebuild to remove harmful terms:** Always pair offline builds with a fast real-time deny-list.

## Worked Example

Suppose an illustrative Autocomplete Service keeps an immutable in-memory Trie where each node stores its precomputed `topK` suggestions and applies a hot-reloaded deny-list at read time:

```ts
interface TrieNode {
  children: Map<string, TrieNode>;
  topK: string[]; // Precomputed and sorted by decayed popularity
}

class AutocompleteEngine {
  private root: TrieNode;
  private denyList: Set<string>;

  constructor(root: TrieNode, denyList: Set<string>) {
    this.root = root;
    this.denyList = denyList;
  }

  suggest(rawPrefix: string, limit = 8): string[] {
    const prefix = rawPrefix.trim().toLowerCase();
    if (!prefix) return [];

    let node: TrieNode | undefined = this.root;
    for (const ch of prefix) {
      node = node.children.get(ch);
      if (!node) return [];
    }

    const results: string[] = [];
    for (const term of node.topK) {
      if (!this.denyList.has(term)) {
        results.push(term);
        if (results.length >= limit) break;
      }
    }
    return results;
  }
}
```
