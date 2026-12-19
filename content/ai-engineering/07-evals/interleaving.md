---
slug: interleaving
number: 279
title: Interleaving
track: ai-evals
summary: >-
  Blending results from two rankers in one list to detect retrieval improvements
  faster than A/B tests.
prerequisites:
  - mrr-and-ndcg
  - ab-testing-prompts
related:
  - hybrid-search
  - reranking
  - multi-armed-bandits
quiz:
  beginner:
    - question: What is interleaving in search and RAG retrieval evaluation?
      options:
        - >-
          Merging results from Ranker A and Ranker B into a single ranked list
          for the same query and measuring which ranker's items users click
        - Splitting user traffic 50/50 into two completely separate UIs
        - Running two LLMs sequentially to double latency
        - Storing embeddings in two different databases
      answer: 0
      explanation: >-
        Interleaving combines results from two rankers (A and B) into one
        balanced result list per query, then credits whichever ranker supplied
        the items the user clicked or selected.
    - question: >-
        Why does interleaving typically reach statistical significance much
        faster than a standard A/B test?
      options:
        - It ignores user clicks completely
        - >-
          It compares both rankers on the exact same user and query (paired
          comparison), removing inter-user variance
        - It uses a larger font size for Ranker B
        - It skips logging results
      answer: 1
      explanation: >-
        In an A/B test, User 1 sees A and User 2 sees B, so user-to-user noise
        requires huge sample sizes. Interleaving tests both rankers on the same
        query and user, often needing 10x–100x fewer impressions.
    - question: What is Team Draft Interleaving?
      options:
        - A technique for compressing vector indexes
        - A sports scheduling app
        - >-
          A method that alternates picks between Ranker A and Ranker B
          (coin-flipping who picks first) like schoolyard team captains,
          ensuring fair top-position exposure
        - A way to route traffic across AWS regions
      answer: 2
      explanation: >-
        Team Draft Interleaving flips a fair coin each round to decide whether A
        or B picks first, skipping duplicates, so both rankers get equal
        exposure to top slots where users click most.
  intermediate:
    - question: >-
        Why can naive interleaving still produce biased results if one ranker
        always gets position 1?
      options:
        - Cosine similarity is asymmetric
        - Position 1 results are cached in Redis
        - Ranker B always returns fewer documents
        - >-
          Users strongly exhibit position bias (clicking rank 1 far more than
          rank 4 regardless of relevance), so the starting ranker must be
          randomized per query
      answer: 3
      explanation: >-
        Because users disproportionately click top positions, Team Draft
        Interleaving randomizes which ranker picks first on every query (and
        advanced methods like Probabilistic Interleaving balance exposure
        mathematically).
    - question: When is interleaving NOT appropriate compared to a full A/B test?
      options:
        - >-
          When comparing two completely different UI layouts, different RAG
          answer-generation prompts, or measuring downstream business metrics
          like checkout conversion
        - When comparing BM25 vs hybrid search retrieval ranking
        - When testing a new cross-encoder reranker
        - When traffic volume is modest and you need fast retrieval signal
      answer: 0
      explanation: >-
        Interleaving only works for ranked lists of items (search results,
        document citations, recommendations) where items can be blended. Full
        A/B tests are needed for end-to-end UX or generated-answer changes.
    - question: >-
        If a document appears in the top 3 of BOTH Ranker A and Ranker B and a
        user clicks it, how does Team Draft Interleaving handle credit?
      options:
        - It crashes with a duplicate-key error
        - >-
          It gives credit to the team (ranker) that drafted that document into
          the interleaved list
        - It always awards the point to Ranker A
        - It deletes the document from the index
      answer: 1
      explanation: >-
        In Team Draft Interleaving, each item in the merged list is assigned to
        whichever ranker drafted it (which averages out 50/50 over randomized
        first-pick coin flips), avoiding artificial bias toward either ranker.
scenario:
  prompt: |
    You want to test a new cross-encoder reranker (Ranker B) against your
    current hybrid BM25+dense retriever (Ranker A) in an enterprise knowledge
    search portal.

    Your portal only gets 3,000 searches per day, and a traditional 50/50 A/B
    test on click-through rate would take 6 weeks to reach statistical
    significance.

    How can you use Interleaving to validate Ranker B in days instead of
    weeks, and what limitations should you watch out for?
  hints:
    - >-
      Use Team Draft Interleaving to blend top-k results from A and B on every
      query.
    - >-
      Note what interleaving measures (retrieval clicks) vs what it cannot
      measure (final LLM synthesis quality).
  answer: >
    1. **Implement Team Draft Interleaving:** On each search query, fetch top-k
    from Ranker A and Ranker B, flip a fair coin to decide who drafts first, and
    alternate picking the highest-ranked unseen document from each list while
    recording `team_assignment` (`A` or `B`) per result.

    2. **Score by team clicks:** When a user clicks a result, credit the
    assigned team (`A` or `B`). Compute the win rate across queries with at
    least one click using a paired binomial/sign test.

    3. **Validate in days:** Because each query compares A and B side by side
    under identical user intent, you typically detect real ranking improvements
    with 10x–100x fewer queries than an A/B test.

    4. **Respect boundaries:** Interleaving works for the clickable search
    results list, not for comparing two different synthesized LLM paragraphs;
    follow up with a smaller end-to-end A/B test if the LLM generator also
    changes.
---

## Beginner

**Interleaving** is an online evaluation technique for search and RAG retrieval where results from two different rankers (Baseline A and Candidate B) are blended into a **single** result list for the same user query. You then measure whether users click more results contributed by A or by B.

**Analogy:** Instead of giving half your taste-testers Plate A and the other half Plate B (where some people are just hungrier than others), you put two unmarked bites from Chef A and Chef B on the *same* plate and see which bites each diner reaches for first.

```mermaid
flowchart LR
  Q["User Query"] --> A["Ranker A: d1, d2, d3"]
  Q --> B["Ranker B: d3, d4, d1"]
  A --> TD["Team Draft Interleaving (Fair Coin Flip)"]
  B --> TD
  TD --> List["Shown List: d1(A), d3(B), d2(A), d4(B)"]
  List --> Click["User Clicks d3 -> Credit Ranker B"]
```

### When to use interleaving
- **Search and document retrieval:** Comparing BM25 vs. hybrid search, new embedding models, or cross-encoder rerankers on live user clicks.
- **Low-to-medium traffic apps:** When a standard 50/50 A/B test would take weeks to reach statistical significance.

### When not to use interleaving
- **End-to-end generated text or UI changes:** You cannot interleave two conflicting LLM paragraphs into one coherent answer; use **A/B testing** or **pairwise comparison** instead.

## Intermediate

Interleaving achieves **10x–100x higher sensitivity** than A/B testing because it turns an unpaired between-user comparison into a **paired within-query comparison**, canceling out variance from user intent, time of day, and query difficulty.

### Trade-offs and failure modes
- **Position bias requires fair drafting:** Users click rank 1 far more than rank 5. **Team Draft Interleaving** (and **Probabilistic Interleaving**) randomizes who picks first on each query so neither ranker gets systematic top-slot bias.
- **Snippet/display coupling:** If Ranker B only changes document ordering, interleaving is clean. If Ranker B also alters how snippets or titles are highlighted, clicks may reflect snippet formatting rather than relevance.
- **No absolute engagement metrics:** Interleaving tells you *B beats A*, not whether overall session length, latency, or downstream LLM answer faithfulness improved. Always monitor latency and error budgets alongside interleaved win rate.
- **Duplicate items at the top:** If A and B return the exact same top 3 documents, many queries result in ties; statistical power comes from queries where the two rankers disagree.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Interleaving algorithm | `Team Draft` or `Probabilistic` | Balances simplicity vs exact exposure fairness |
| List depth (`K`) | `5–10` results | Matches visible viewport without tail noise |
| Significance test | `Two-sided binomial / sign test` | Tests whether B's win fraction differs from 0.5 |
| Latency budget | `Parallelize A & B` | Keeps combined retrieval within SLA |

### Common mistakes
- **Always letting Ranker A pick first:** Gives A a permanent position-bias advantage and invalidates the test.
- **Counting impressions with zero clicks as wins:** Only queries with clicks (where A and B were credited differently) contribute signal to the win-rate calculation.

## Worked Example

Here is a clean Python implementation of **Team Draft Interleaving** for two ranked lists of document IDs:

```python
import random

def team_draft_interleave(
    list_a: list[str],
    list_b: list[str],
    k: int = 6,
    rng: random.Random | None = None,
) -> list[tuple[str, str]]:
    """Returns [(doc_id, assigned_team), ...] of length up to k."""
    rng = rng or random.Random()
    ia, ib = 0, 0
    seen: set[str] = set()
    result: list[tuple[str, str]] = []

    while len(result) < k and (ia < len(list_a) or ib < len(list_b)):
        # Fair coin flip decides who drafts first in this round
        order = ("A", "B") if rng.random() < 0.5 else ("B", "A")
        for team in order:
            if len(result) >= k:
                break
            if team == "A":
                while ia < len(list_a) and list_a[ia] in seen:
                    ia += 1
                if ia < len(list_a):
                    doc = list_a[ia]
                    ia += 1
                    seen.add(doc)
                    result.append((doc, "A"))
            else:
                while ib < len(list_b) and list_b[ib] in seen:
                    ib += 1
                if ib < len(list_b):
                    doc = list_b[ib]
                    ib += 1
                    seen.add(doc)
                    result.append((doc, "B"))
    return result

# Example
merged = team_draft_interleave(["d1", "d2", "d3"], ["d3", "d1", "d4"], k=4)
# e.g. [('d3', 'B'), ('d1', 'A'), ('d4', 'B'), ('d2', 'A')]
```

When a user clicks a document in `merged`, you credit the `assigned_team` (`"A"` or `"B"`). Across hundreds of queries, a statistically significant share of clicks going to `"B"` confirms the new ranker is better.
