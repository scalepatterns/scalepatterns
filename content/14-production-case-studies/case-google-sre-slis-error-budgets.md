---
slug: case-google-sre-slis-error-budgets
number: 395
title: "Google SRE: SLIs, Error Budgets & Load Balancing"
track: "production-case-studies"
summary: >-
  Turning user-facing SLIs and error budgets into objective release gates
  alongside least-loaded datacenter load balancing.
prerequisites:
  - slis
  - slos
  - error-budgets
  - load-balancing
related:
  - slis
  - error-budgets
  - load-balancing
  - load-shedding
quiz:
  beginner:
    - question: >-
        In Google SRE practice, how are SLIs, SLOs, and Error Budgets related?
      options:
        - >-
          An SLI measures actual service behavior, an SLO sets the target, and
          the error budget is 100% minus the SLO
        - An error budget is the annual cloud hardware spend in dollars
        - SLIs are set by marketing while SLOs are random guesses
        - Error budgets require 100% uptime for every internal tool
      answer: 0
      explanation: >-
        If your availability SLO is 99.9% over 28 days, your error budget is
        0.1% bad requests—a quantitative allowance for releases and failures.
    - question: >-
        Why does Google SRE avoid targeting 100% reliability for most user
        services?
      options:
        - Because monitoring tools cannot count to 100%
        - >-
          Because chasing the last fraction of a percent stalls feature velocity
          and costs far more than users even notice
        - Because 100% reliability disables load balancing
        - Because DNS only supports 99% uptime
      answer: 1
      explanation: >-
        Users rarely notice the difference between 99.99% and 100% over noisy
        mobile networks, yet 100% forbids risky deploys and balloons infra cost.
    - question: >-
        What happens when a team exhausts its error budget for the window?
      options:
        - All monitoring alerts are turned off
        - The service is permanently shut down
        - >-
          Non-emergency feature launches freeze until reliability work restores
          budget headroom
        - On-call engineers double the release cadence
      answer: 2
      explanation: >-
        Error budgets align incentives between Dev and SRE: if reliability drops,
        engineering effort shifts from features to stability until the budget
        recovers.
  intermediate:
    - question: >-
        Why does simple round-robin load balancing degrade tail latency across
        heterogeneous or partially degraded backends?
      options:
        - Round-robin encrypts packets twice
        - Round-robin requires DNS changes on every request
        - Round-robin only works with UDP
        - >-
          It keeps sending equal traffic to slow or overloaded servers,
          deepening queues on degraded nodes
      answer: 3
      explanation: >-
        Least-loaded or weighted least-request routing with active health checks
        shifts traffic away from slower backends before queues pile up.
    - question: >-
        Why is measuring an SLI at the load balancer or client edge usually
        better than measuring only inside a single backend handler?
      options:
        - >-
          Edge/client SLIs capture dropped connections, queuing delays, and
          routing failures that backend logs never see
        - Backend servers cannot measure timestamps
        - Client devices have synchronized atomic clocks
        - Load balancers ignore HTTP 5xx errors
      answer: 0
      explanation: >-
          Requests dropped at a saturated queue or timed out in transit never
          reach application handlers, making server-only metrics look artificially
          green.
    - question: >-
        In Google's datacenter load balancing, why can a 'subsetting' policy be
        necessary at huge fleet sizes?
      options:
        - To prevent clients from caching DNS entries
        - >-
          Because having every frontend maintain persistent connections to
          every backend creates N x M connection explosion
        - Because HTTP/2 forbids more than 2 connections per cluster
        - To force all traffic onto a single backend node
      answer: 1
      explanation: >-
        Deterministic subsetting gives each client a bounded, well-balanced
        subset of backends so connection counts scale linearly instead of
        quadratically.
scenario:
  prompt: >
    Your checkout API has a 99.9% monthly availability SLO over roughly 10M
    eligible requests per 28 days (error budget = 10,000 failed requests). On
    day 12, a bad deployment burns 8,500 failed requests before rollback.


    Product still wants to ship three major payment features this week. How do
    you apply the Google SRE error-budget policy without stalling critical bug
    fixes?
  hints:
    - >-
      Compare remaining budget (1,500 requests) against the remaining 16 days in
      the window.
    - >-
      Separate risky feature launches from reliability fixes and security
      patches.
  answer: >
    1. **Freeze risky feature launches:** With 85% of the 28-day budget spent in
    12 days, only 1,500 allowed failures remain for the next 16 days—pause the
    three new feature rollouts.

    2. **Keep safety/reliability path open:** Allow rollback fixes, reliability
    hardening, and urgent security patches under canary + burn-rate alerts.

    3. **Address the root gap:** Require automated canary analysis and a
    pre-merge integration gate on the release pipeline before unfreezing
    features.
tradeoff:
  constraint: >-
    100% reliability freezes product velocity, while unmeasured reliability
    causes chronic outages and adversarial conflict between Dev and Ops.
  decision: >-
    Measure user-facing SLIs at the serving boundary, set realistic SLOs, and
    enforce error budgets as objective release gates paired with least-loaded
    routing.
  tradeoffAccepted: >-
    Deliberately tolerating bounded user-facing errors and accepting painful
    feature freezes whenever error budgets burn out.
  flipCondition: >-
    Early-stage products with low request volume lack statistically meaningful
    SLO windows; optimize for rapid rollback and MTTR until traffic stabilizes.
---

## Beginner

The technical heart of Google's SRE model is not organizational charts—it is turning reliability from a vague argument ("we need more stability!" vs. "we need to ship features!") into shared math.

**Analogy:** Think of an **error budget** like a monthly travel budget. You do not demand zero expenses; you agree upfront how much you can spend. Once the budget is nearly gone, discretionary spending pauses until next month.

```mermaid
flowchart LR
  SLI["SLI: Good Events / Valid Events"] --> SLO["SLO: Target Over Window (e.g. 99.9% / 28d)"]
  SLO --> Budget["Error Budget: 100% - SLO (0.1%)"]
  Budget --> Gate{"Budget Remaining?"}
  Gate -- "Healthy" --> Ship["Ship Features Normally"]
  Gate -- "Exhausted" --> Freeze["Freeze Risky Launches & Harden System"]
```

### Three core SRE mechanisms
1. **SLIs (Service Level Indicators):** Measure what users actually experience—good requests divided by total valid requests, measured as close to the user/load balancer as possible.
2. **Error Budgets:** The failure allowance implied by your SLO. If availability target is `99.9%`, your budget is `0.1%` failed requests.
3. **Load Balancing & Load Shedding:** Spread load based on real backend capacity (not blind round-robin) and shed excess requests gracefully before queues collapse the whole fleet.

## Intermediate

### Choosing SLIs that don't lie
Server-side handler timers miss connection queue backups, TLS handshake failures, and dropped packets. Google SRE emphasizes measuring SLIs at the load balancer or client boundary and splitting read vs. write, interactive vs. batch workloads so fast health checks never mask slow checkout calls.

### Datacenter Load Balancing & Subsetting

| Mechanism | Problem Solved | Key Insight |
| :--- | :--- | :--- |
| **Least-Loaded / Weighted Routing** | Slow or noisy-neighbor backends | Track active in-flight requests and error responses per backend instead of blind round-robin |
| **Connection Subsetting** | `N x M` connection explosion | Assign each client a deterministic subset of `k` backends so every backend receives equal share without full-mesh sockets |
| **Graceful Load Shedding** | Overload collapse | Reject low-priority requests early (`503` / `429`) when utilization saturates instead of letting p99 spiral for all users |

### Multi-Window Burn-Rate Alerting
Alerting on a tiny static threshold pages too often; alerting only on monthly averages pages too late. Burn-rate alerts fire when current error consumption would exhaust the 30-day budget in hours (e.g., `14.4x` burn rate over 1h/5m windows for paging, slower windows for tickets).

## Worked Example

An illustrative error-budget and burn-rate calculation showing how a 28-day SLO governs paging and release gates:

```ts
interface SloStatus {
  sloTarget: number;        // e.g. 0.999
  totalRequests: number;    // eligible requests in window
  failedRequests: number;   // observed 5xx / timeout requests
}

function evaluateErrorBudget(s: SloStatus) {
  const allowedErrorRate = 1 - s.sloTarget;
  const budgetTotal = s.totalRequests * allowedErrorRate;
  const budgetRemaining = Math.max(0, budgetTotal - s.failedRequests);
  const remainingPct = budgetTotal > 0 ? (budgetRemaining / budgetTotal) * 100 : 0;

  return {
    budgetTotal: Math.floor(budgetTotal),
    budgetRemaining: Math.floor(budgetRemaining),
    remainingPct: Number(remainingPct.toFixed(1)),
    releaseFreezeRequired: budgetRemaining <= 0,
  };
}

// 10,000,000 requests at 99.9% SLO -> 10,000 error budget
console.log(evaluateErrorBudget({ sloTarget: 0.999, totalRequests: 10_000_000, failedRequests: 8500 }));
```
