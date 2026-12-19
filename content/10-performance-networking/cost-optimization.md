---
slug: cost-optimization
number: 88
title: Cost Optimization
track: performance-networking
summary: >-
  Cost optimization treats spend as an engineering constraint alongside latency
  and reliability.
prerequisites:
  - autoscaling
  - horizontal-scaling
related:
  - serverless-limits
  - caching
  - cdn
  - throughput
quiz:
  beginner:
    - question: >-
        Which cloud cost category most commonly surprises teams when services
        chat across availability zones or regions?
      options:
        - Local loopback traffic on localhost
        - CPU L1 cache misses
        - Cross-AZ and internet data egress charges
        - Internal kernel system calls
      answer: 2
      explanation: >-
        Cloud providers typically charge per gigabyte for
        cross-availability-zone and internet egress traffic, so chatty
        microservice topologies or uncached media downloads can quietly dominate
        a monthly bill.
    - question: What is 'rightsizing' in cloud cost optimization?
      options:
        - Buying the largest possible instance so CPU never exceeds 5%
        - Disabling autoscaling so instance count never changes
        - Deleting all staging environments permanently
        - >-
          Matching instance types and resource requests to actual observed CPU,
          memory, and I/O usage
      answer: 3
      explanation: >-
        Rightsizing eliminates chronic over-provisioning by aligning vCPU,
        memory, and disk allocations with real workload utilization while
        preserving headroom for bursts.
    - question: Why does caching frequently read responses reduce infrastructure cost?
      options:
        - >-
          It serves repeated reads from cheap memory or edge PoPs instead of
          expensive database queries and origin compute
        - It eliminates the need for TLS certificates
        - It automatically converts spot instances to reserved instances
        - It disables logging across all services
      answer: 0
      explanation: >-
        Every cache hit avoids database CPU, IOPS, and origin compute cycles,
        allowing a smaller backend fleet to handle the same user traffic.
  intermediate:
    - question: >-
        A stateless batch worker processes idempotent jobs from a queue and can
        tolerate occasional interruptions. Which compute pricing model usually
        yields the largest savings?
      options:
        - On-demand instances pinned to a single availability zone
        - >-
          Spot or preemptible instances paired with checkpointing and queue
          retries
        - Dedicated bare-metal hosts reserved for 3 years without utilization
        - Running each job synchronously behind an API gateway
      answer: 1
      explanation: >-
        Spot/preemptible capacity offers 60-90% discounts over on-demand rates,
        and idempotent queue workers naturally recover if an instance is
        reclaimed.
    - question: >-
        What is the primary financial risk of enabling high-cardinality labels
        (such as user_id or request_id) on observability metrics?
      options:
        - It slows down DNS resolution
        - It forces TCP to fall back to UDP
        - >-
          It causes exponential time-series explosion, multiplying monitoring
          storage and ingestion bills
        - It prevents Kubernetes readiness probes from running
      answer: 2
      explanation: >-
        Metric backends bill per active time series; attaching unbounded IDs
        creates millions of series and can make observability cost exceed
        compute cost.
    - question: >-
        How can cross-AZ data transfer costs be reduced in a Kubernetes cluster
        without sacrificing multi-AZ high availability?
      options:
        - Route every request through a single NAT gateway in one zone
        - Increase log retention to 365 days
        - Disable health checks on all pods
        - >-
          Use topology-aware routing so services prefer same-AZ peers while
          falling back across zones during failures
      answer: 3
      explanation: >-
        Topology-aware routing keeps normal traffic local to the same
        availability zone (zero cross-AZ transfer fee) while retaining cross-AZ
        failover when local capacity is unhealthy.
scenario:
  prompt: >
    Your monthly cloud bill jumped from \$18,000 to \$49,000 in 60 days while user
    traffic only grew 15%.

    Cost explorer shows three anomalies:

    1. NAT Gateway and cross-AZ data transfer rose 4x after a new microservice
    split.

    2. A staging cluster runs 40 c6i.2xlarge nodes 24/7 at 4% average CPU.

    3. Observability ingestion doubled after a developer added `user_id` as a
    Prometheus metric label.


    Outline a concrete plan to cut spend without hurting production SLOs.
  hints:
    - >-
      Address each of the three cost drivers: network topology, idle compute,
      and metric cardinality.
    - >-
      Think about which changes are safe to ship immediately vs. which need
      gradual validation.
  answer: >
    1. **Fix metric cardinality immediately:** Remove `user_id` from metric
    labels and move per-user context into sampled structured logs or traces.
    This stops time-series explosion without affecting application behavior.

    2. **Eliminate unnecessary cross-AZ and NAT traffic:** Enable topology-aware
    routing so microservices talk to same-AZ peers first, add VPC endpoints for
    object storage/container registries so traffic bypasses NAT Gateways, and
    compress large internal payloads.

    3. **Rightsize and schedule non-production compute:** Scale down the staging
    cluster on nights/weekends, rightsize nodes based on p95 CPU/memory usage,
    and use spot instances for stateless staging workloads.

    4. **Add FinOps guardrails:** Set budget alerts, tag resources by
    team/service, and track unit economics such as cost per 1,000 requests
    alongside latency SLOs.
---

## Beginner

**Cost optimization** (often called FinOps in cloud environments) treats infrastructure spend as a first-class engineering constraint alongside latency, throughput, and reliability. The goal is not simply spending less—it is maximizing business value per dollar by eliminating waste, matching capacity to demand, and designing architectures with predictable unit economics.

**Analogy:** Imagine leaving every light, oven, and air conditioner running at full blast in an empty office building overnight while paying surge electricity rates. Cost optimization is installing motion sensors, insulating the windows, and sizing the HVAC system to the actual number of people in the building.

```mermaid
flowchart TD
  Measure["Measure spend and unit cost"] --> Identify["Identify top waste drivers"]
  Identify --> Compute["Rightsize compute and commitments"]
  Identify --> Network["Reduce cross-AZ and egress traffic"]
  Identify --> Storage["Tier cold storage and cap retention"]
  Compute --> Verify["Verify latency and error SLOs"]
  Network --> Verify
  Storage --> Verify
```

### When to prioritize cost optimization
- **Unit cost rises faster than traffic:** Spend per 1,000 requests or per active user creeps upward release over release.
- **Low average utilization:** Compute clusters sit below 15–20% CPU/memory utilization outside brief peaks.
- **Hidden data-transfer spikes:** Egress, NAT gateway, or cross-AZ charges become a top-three line item on the bill.

### When not to cut blindly
- **At the expense of reliability:** Removing multi-AZ redundancy or shrinking connection pools below peak demand saves pennies while risking expensive outages.
- **Before measuring:** Guessing which service is expensive often wastes engineering time on a 2% line item while ignoring a 40% database or egress bill.

## Intermediate

Cloud bills rarely explode because of one large server; they explode because of **multipliers**: chatty cross-AZ calls, unindexed queries forcing oversized databases, unbounded log/metric retention, and static over-provisioning for rare traffic peaks.

### Trade-offs and failure modes
- **Reserved capacity vs. flexibility:** 1-year or 3-year commitments (Reserved Instances / Savings Plans) cut compute rates by 30–60%, but over-committing locks you into instance families or regions your architecture may outgrow.
- **Spot/preemptible compute vs. interruption risk:** Spot nodes are 60–90% cheaper than on-demand, making them ideal for batch jobs and stateless worker pools, but unsuitable for stateful single-instance databases.
- **Observability detail vs. ingestion cost:** Logging every debug line or adding unbounded labels (`request_id`, `user_id`) to metrics can make monitoring cost more than the application itself.
- **Compression CPU vs. bandwidth egress:** Compressing responses (`zstd`, `gzip`) burns modest CPU to save expensive network egress, which is usually a strong net win for text/JSON payloads.

### Tunable knobs

| Knob | Typical target | Purpose |
| --- | --- | --- |
| Baseline commitment coverage | `60%–75%` of steady load | Captures reserved discounts without risking stranded spend |
| Prod CPU/mem utilization | `45%–65%` average | Balances cost efficiency with burst headroom |
| Log retention (hot tier) | `7–30 days` | Keeps recent debugging fast while archiving older logs cheaply |
| Metric label cardinality | `< 10,000` series/metric | Prevents time-series storage and query-cost blowups |

### Common mistakes
- **Ignoring data egress and NAT gateways:** Routing S3/object-storage traffic through a NAT gateway adds per-GB processing charges on top of storage fees.
- **Over-provisioning for p100 instead of autoscaling:** Paying 24/7 for peak holiday traffic instead of autoscaling or shedding non-critical load.
- **No cost attribution tags:** Without `team`, `service`, and `env` tags, nobody knows who owns orphaned volumes, snapshots, or idle clusters.

## Worked Example

Suppose an API serves **100 million requests/month** (~38.6 RPS average) in a cloud region with the following unoptimized footprint:
- **Compute:** 12 on-demand VMs (`4 vCPU, 16 GB RAM`) running 24/7 at `$0.17/hour` each, averaging 18% CPU.
- **Database & Cache:** Managed primary + 1 replica (`$1,200/month`).
- **Network Egress & Cross-AZ:** Each request averages `150 KB` response payload (`100M * 150 KB = 15 TB/month` internet egress at `$0.09/GB`) plus `50 KB` of cross-AZ microservice chatter (`5 TB/month` at `$0.02/GB` both ways = `$0.02/GB * 5,000 GB`).

**Baseline monthly bill:**

```text
Compute:   12 VMs * 730 hrs * $0.17/hr        = $1,489.20
DB/Cache:  Fixed managed cluster              = $1,200.00
Egress:    15,000 GB * $0.09/GB               = $1,350.00
Cross-AZ:  5,000 GB * $0.02/GB                =   $100.00
---------------------------------------------------------
Total baseline                                = $4,139.20 / month
```

**Applying three targeted optimizations:**
1. **Rightsize + 1-year commitment:** Cut idle fleet from 12 to 6 VMs (36% avg CPU, autoscale up to 12 for peaks) and cover 4 baseline VMs with a 1-year commitment (~35% discount).
   - `4 * 730 * ($0.17 * 0.65) + 2 * 730 * $0.17 = $322.66 + $248.20 = $570.86` (saves `$918.34/mo`).
2. **Gzip/Brotli compression + CDN caching:** Compress JSON payloads (~70% smaller) and serve 60% of cacheable `GET` responses from a CDN at `$0.02/GB` instead of `$0.09/GB` origin egress.
   - Compressed volume: `15,000 GB * 0.30 = 4,500 GB`.
   - CDN (`60% = 2,700 GB * $0.02`) + Origin (`40% = 1,800 GB * $0.09`) = `$54.00 + $162.00 = $216.00` (saves `$1,134.00/mo`).
3. **Topology-aware routing:** Keep 90% of internal calls in the same AZ.
   - Cross-AZ drops from `5,000 GB` to `500 GB * $0.02 = $10.00` (saves `$90.00/mo`).

```text
Optimized monthly total: $570.86 + $1,200.00 + $216.00 + $10.00 = $1,996.86 / month
Total savings: $2,142.34 / month (51.8% reduction) with lower user latency from CDN + compression.
```
