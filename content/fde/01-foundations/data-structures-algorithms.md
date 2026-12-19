---
slug: data-structures-algorithms
number: 352
title: Data Structures & Algorithms (DSA)
track: fde-foundations
summary: >-
  Complexity analysis, hash maps, trees, graphs, heaps, and sliding-window
  patterns for building fast, predictable backend and AI pipelines.
verifiedAt: "2026-12-04"
sources:
  - title: Python Time Complexity Reference
    org: Python Software Foundation
    url: https://docs.python.org/3/library/collections.html
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Python heapq — Heap Queue Algorithm
    org: Python Software Foundation
    url: https://docs.python.org/3/library/heapq.html
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - python-foundations
related:
  - python-foundations
  - database-indexing
  - chunking-strategies
quiz:
  beginner:
    - question: What does Big-O notation measure?
      options:
        - Exact CPU clock cycles on a specific laptop
        - How an algorithm's time or space usage grows as input size n grows
        - The number of lines of code in a function
        - Network bandwidth consumed by an HTTP request
      answer: 1
      explanation: >-
        Big-O describes asymptotic growth rate as input size scales, helping
        predict bottlenecks before data grows 100x.
    - question: Which data structure is best suited for deduplicating 1 million document IDs in linear time?
      options:
        - A hash set (set)
        - A Python list scanned with the in operator
        - A singly linked list
        - A recursive binary tree without balancing
      answer: 0
      explanation: >-
        Hash sets provide O(1) average lookup and insertion, making full
        deduplication O(n) instead of O(n^2) with list scans.
    - question: What is the time complexity of binary search on a sorted array of n elements?
      options:
        - O(1)
        - O(n)
        - O(log n)
        - O(n log n)
      answer: 2
      explanation: >-
        Binary search halves the remaining search space on each comparison,
        completing in O(log n) steps.
  intermediate:
    - question: Why is collections.deque preferred over list.pop(0) for a FIFO work queue?
      options:
        - deque persists items to disk automatically
        - list.pop(0) shifts all remaining elements in O(n), whereas deque.popleft() is O(1)
        - deque sorts items by priority automatically
        - list cannot store more than 10,000 items
      answer: 1
      explanation: >-
        Python lists are contiguous arrays, so removing from index 0 requires
        shifting every element; deque uses a doubly-linked block structure for
        O(1) pops at both ends.
    - question: When selecting the top-k highest-scoring documents from n=1,000,000 candidates, which approach minimizes time and memory?
      options:
        - Maintain a min-heap of size k in O(n log k) time and O(k) space
        - Sort all 1,000,000 items in O(n log n) and slice [:k]
        - Perform k linear scans in O(n * k)
        - Store all candidates in a FIFO queue
      answer: 0
      explanation: >-
        A size-k min-heap (heapq.nlargest) tracks only the best k elements seen
        so far, avoiding full-dataset sorting when k << n.
    - question: Where do graph algorithms (BFS/DFS, topological sort) appear directly in AI and backend engineering?
      options:
        - Only in whiteboard interviews
        - Generating random UUIDs
        - DAG workflow orchestration, dependency resolution, and GraphRAG traversal
        - Compressing PNG images
      answer: 2
      explanation: >-
        Task orchestrators, build systems, and knowledge-graph retrieval rely on
        DAG topological sorting and bounded BFS/DFS traversal.
scenario:
  prompt: >-
    An ingestion endpoint checks each incoming record against a list of 200,000
    already-processed IDs using `if record_id in seen_ids:`, and batch latency
    degraded from 200 ms to 45 seconds as the customer dataset grew.
  hints:
    - What is the time complexity of `in` on a Python `list` vs a `set`?
    - What happens across n incoming records?
  answer: >-
    Checking membership in a list is O(n), making a batch of m records O(m * n).
    Replace `seen_ids` with a hash `set` for O(1) average lookup (reducing the
    batch to O(m)), and persist processed IDs in an indexed database column for
    durability across restarts.
---

## Beginner

Data Structures and Algorithms (DSA) are not just interview puzzles—they determine whether your customer-facing API stays fast at 100x data volume or times out under enterprise load.

### Big-O Complexity Intuition

- **`O(1)` Constant**: Hash table lookup (`dict[key]`, `item in my_set`), array index access (`arr[i]`).
- **`O(log n)` Logarithmic**: Binary search, balanced tree lookup, B-tree database index traversal.
- **`O(n)` Linear**: Single pass over a list or stream.
- **`O(n log n)` Linearithmic**: Efficient general sorting (`sorted()` / Timsort).
- **`O(n^2)` Quadratic**: Nested loops over the same dataset—the most common cause of sudden production slowdowns.

### Essential Structures

- **Hash Maps & Sets (`dict`, `set`)**: Deduplication, frequency counting, caching, and fast joins in memory.
- **Queues (`collections.deque`)**: Breadth-first search (BFS), rate-limiting sliding windows, and FIFO task buffers.
- **Heaps (`heapq`)**: Top-k retrieval ranking, priority queues, and merging sorted streams.
- **Graphs & Trees**: Modeling org charts, permission hierarchies, and directed acyclic graphs (DAGs) for agent workflows.

## Intermediate

### Applied Patterns in FDE Work

1. **Sliding Window**: Track request counts or token usage over the last `T` seconds without rescanning historical logs.
2. **Top-K with Min-Heap**: When reranking or merging retrieval results from multiple vector shards, keep a bounded heap of size `k` (`O(n log k)`) rather than sorting millions of candidates.
3. **Topological Sort (Kahn's Algorithm)**: Execute multi-step enterprise workflows where step B depends on step A, while detecting cycles before runtime.
4. **Trie / Prefix Matching**: Fast autocomplete, route matching, and PII/allowlist prefix scanning.

### Choosing the Right Trade-off

In practice, most performance incidents in Python services come from accidental quadratic behavior hidden inside helper functions. Calling `in` on a list inside a loop, repeatedly concatenating strings, or sorting an entire collection when you only need the top five items can turn a 50-millisecond endpoint into a multi-second timeout once customer data grows. Always inspect loop nesting, collection types, and memory allocation patterns together rather than optimizing in isolation.

| Workload | Poor choice | Right structure | Complexity gain |
| :--- | :--- | :--- | :--- |
| Membership check on 100k IDs | `list` scan | `set` | `O(n)` -> `O(1)` |
| FIFO queue pop | `list.pop(0)` | `collections.deque.popleft()` | `O(n)` -> `O(1)` |
| Top 10 of 1M scores | Full `sorted()` | `heapq.nlargest(10, ...)` | `O(n log n)` -> `O(n log k)` |
| Workflow dependency order | Ad-hoc recursion | DAG topological sort | Prevents cycles & deadlocks |

## Worked Example

```python
import heapq
from collections import defaultdict, deque


def top_k_documents(scored_docs: list[tuple[float, str]], k: int) -> list[tuple[float, str]]:
    """Return top-k (score, doc_id) pairs in O(n log k) time."""
    if k <= 0:
        return []
    return heapq.nlargest(k, scored_docs, key=lambda item: item[0])


def topological_order(nodes: list[str], edges: list[tuple[str, str]]) -> list[str]:
    """Order DAG workflow steps (src -> dst); raises ValueError on cycle."""
    indegree: dict[str, int] = {n: 0 for n in nodes}
    adj: dict[str, list[str]] = defaultdict(list)
    for src, dst in edges:
        adj[src].append(dst)
        indegree[dst] += 1

    queue = deque([n for n, deg in indegree.items() if deg == 0])
    order: list[str] = []
    while queue:
        curr = queue.popleft()
        order.append(curr)
        for nxt in adj[curr]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)

    if len(order) != len(nodes):
        raise ValueError("Workflow graph contains a cycle")
    return order
```
