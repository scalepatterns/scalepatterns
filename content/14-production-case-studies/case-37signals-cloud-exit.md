---
slug: case-37signals-cloud-exit
number: 403
title: "37signals: Leaving the Cloud (Cost & Control Math)"
track: "production-case-studies"
summary: >-
  The CapEx vs OpEx break-even math behind migrating predictable baseline SaaS
  workloads and petabyte storage off public cloud onto colocation.
prerequisites:
  - cost-optimization
  - autoscaling
  - docker
related:
  - cost-optimization
  - autoscaling
  - case-zerodha-boring-tech
quiz:
  beginner:
    - question: >-
        What workload characteristic made leaving AWS financially compelling
        for 37signals?
      options:
        - Their traffic spiked 500x for one weekend per year
        - >-
          Their mature SaaS products (Basecamp, HEY) had steady, predictable
          baseline load rather than extreme elastic bursts
        - They stopped using databases altogether
        - They moved all compute onto user smartphones
      answer: 1
      explanation: >-
        Paying cloud elastic rental premiums makes sense for unpredictable
        bursts, but overpaying 24/7 for flat baseline load loses money compared
        to owning hardware.
    - question: >-
        Roughly how long did it take 37signals to pay back their ~USD 600k-700k
        hardware purchase against a ~USD 2.3M/year cloud compute bill?
      options:
        - 15 years
        - Never
        - Under 18 months
        - 1 week
      answer: 2
      explanation: >-
        With ~USD 720k/yr in existing colocation footprint plus ~USD 140k/yr
        5-year amortized hardware, annual compute/colo cost dropped well below
        the USD 2.3M/yr cloud spend.
    - question: >-
        Why did 37signals wait until mid-2025 to move petabytes of file storage
        off AWS S3?
      options:
        - S3 cannot store files larger than 1 MB
        - >-
          They were bound by a multi-year enterprise storage contract, and
          leaving earlier also risked heavy data-egress fees
        - Physical NVMe drives did not exist before 2025
        - DNS forbids storing files on colocation servers
      answer: 1
      explanation: >-
        Contract lock-in and cloud egress pricing heavily influence the real
        timing and ROI of cloud repatriation.
  intermediate:
    - question: >-
        Why didn't 37signals have to hire a large new data-center operations
        team after moving to colocation?
      options:
        - Colocation providers write application code for free
        - >-
          Modern server density meant two pallets of high-core servers fit in
          existing racks, deployed simply via Kamal containers without complex
          cloud-only orchestration
        - Bare-metal servers never experience disk failures
        - They ran everything without backups or redundancy
      answer: 1
      explanation: >-
          High-core EPYC/NVMe servers and lightweight container tooling (Kamal)
          let their existing lean ops team manage dual-DC bare metal cleanly.
    - question: >-
        When does staying in the public cloud clearly beat buying colocation
        hardware?
      options:
        - When traffic is completely flat for 5 years
        - >-
          When demand is highly spiky/uncertain, global edge regions are
          needed, or the team lacks hardware/network ops capability
        - Whenever an AWS bill exceeds USD 1,000/month
        - When you only run Python scripts
      answer: 1
      explanation: >-
        Cloud wins on elasticity, zero upfront CapEx, global footprint, and
        managed services—especially before product-market fit or for bursty
        workloads.
    - question: >-
        What hidden cost factor must be included in any honest cloud-exit math?
      options:
        - HTML validation fees
        - >-
          Hardware amortization/replacement, colocation power/bandwidth,
          dual-site redundancy, and data-egress exit fees
        - JSON parsing licenses
        - Browser dark-mode rendering
      answer: 1
      explanation: >-
          Comparing raw server purchase price directly against monthly cloud
          bills ignores rack space, power, transit, redundancy, and refresh
          cycles.
scenario:
  prompt: >
    Your mature B2B SaaS spends USD 1.8M/year on cloud compute and managed DBs
    with flat, predictable weekday traffic (peak-to-trough ratio 1.8x) plus
    USD 400k/year in cross-AZ and internet egress. A hardware vendor offers
    dual-DC colocation + servers for USD 550k upfront CapEx and USD 480k/year
    colo/transit.


    Build a 5-year TCO comparison and identify two operational risks you must
    mitigate before committing.
  hints:
    - >-
      Compare 5-year cloud OpEx vs CapEx + 5-year colo OpEx, factoring in
      payback period and egress exit cost.
    - >-
      Address burst capacity (lead time for new hardware) and hardware failure
      replacement.
  answer: >
    1. **5-Year TCO math:** Cloud = 5 x (1.8M + 0.4M) = **USD 11.0M**. Colo =
    USD 0.55M CapEx + (5 x USD 0.48M) = **USD 2.95M** (plus any one-time cloud
    egress migration fee). Break-even payback occurs in roughly **4–6 months**
    against USD 2.2M/yr cloud spend, saving ~USD 8M over 5 years.

    2. **Operational risk 1 (Burst/lead time):** Size initial hardware with
    >= 40–50% headroom across two DCs and keep a cloud-burst spillover path for
    extreme unexpected spikes.

    3. **Operational risk 2 (Hardware lifecycle & ops):** Negotiate vendor
    next-business-day spare-part SLAs, automate bare-metal provisioning (e.g.,
    Kamal/Ansible), and run active-active or fast-failover testing across both
    colocation sites.
tradeoff:
  constraint: >-
    Mature, predictable SaaS workloads paid ~USD 3.2M/year in public cloud
    rental fees without benefiting from elastic burst scaling.
  decision: >-
    Buy high-density hardware across two colocation data centers (~USD 600k-700k
    CapEx + ~USD 720k/yr colo), deploy containers via Kamal, and migrate S3
    storage once contracts rolled off.
  tradeoffAccepted: >-
    Upfront capital commitment, 5-year hardware lock-in, physical provisioning
    lead times, and full responsibility for hardware lifecycle and capacity
    planning.
  flipCondition: >-
    If traffic is spiky/unpredictable, global multi-region presence is required,
    or the org lacks Linux/network ops fluency, public cloud elasticity wins.
---

## Beginner

37signals (makers of Basecamp and HEY) sparked an industry-wide debate when they left AWS and published the exact dollar math. The takeaway is not "cloud is bad"—it is **renting vs. owning**: cloud elasticity carries a huge markup when your workload is flat and predictable.

**Analogy:** Renting a hotel room makes complete sense when you travel for three days. Paying nightly hotel rates for five straight years when you live in the same city costs several times more than leasing or buying an apartment.

```mermaid
flowchart LR
  Workload{"Workload Shape?"}
  Workload -- "Spiky / Uncertain / Early Stage" --> Cloud["Public Cloud (OpEx, Instant Elasticity)"]
  Workload -- "Steady / Mature / Predictable Baseline" --> Colo["Owned Hardware + Colocation (CapEx + Rack OpEx)"]
```

### The core cost math (2022–2025 numbers)
1. **Baseline cloud bill:** ~USD 3.2M/year total (~USD 2.3M/yr compute/DB/cache + ~USD 900k–1M/yr S3 storage for ~8–10 PB).
2. **Hardware purchase:** ~USD 600k–700k for Dell servers (~4,000 vCPUs, ~8 TB RAM, NVMe) across two colocation sites.
3. **Annualized run rate:** ~USD 720k/yr colocation + ~USD 140k/yr hardware amortization (over 5 years) = **~USD 860k/yr** replacing **~USD 2.3M/yr** compute, paying back the hardware in under 18 months (and later migrating S3 to owned Pure Storage for projected 5-year savings over USD 10M).

## Intermediate

### Cloud vs. Colocation Break-Even Framework

| Dimension | Public Cloud (AWS/GCP) | Owned Hardware in Colocation |
| :--- | :--- | :--- |
| **Pricing model** | Pure OpEx; high per-core & egress markup | Upfront CapEx + predictable rack/power/bandwidth OpEx |
| **Elasticity** | Minutes to scale up or down | Weeks of hardware procurement lead time |
| **Utilization sweet spot** | Highly variable / seasonal / early startups | Steady 24/7 baseline workloads |
| **Ops tooling** | Managed PaaS, IAM, RDS, EKS | Lean bare-metal automation (e.g., `Kamal`), existing colo/ISP contracts |

### Why hybrid "baseline on bare metal, burst in cloud" also exists
Teams do not always have to choose 100% one or the other. Running predictable baseline load on owned servers while keeping stateless overflow or global CDN edge in the cloud captures most of the cost savings without giving up emergency burst capacity.

### Hidden prerequisites before planning a cloud exit
- **Multi-year contract commitments & egress pricing:** Breaking enterprise cloud commit contracts early wipes out savings, and moving petabytes out of object storage requires checking egress waivers or direct-connect transfer costs first.
- **Dual-site redundancy & spare hardware:** Running your own racks requires provisioning at least two failure-isolated colocation sites, spare NVMe/RAM parts on hand, and automated bare-metal imaging so hardware faults never require 2 a.m. datacenter drives.

## Worked Example

An illustrative 5-year TCO and payback calculator comparing cloud OpEx against owned colocation hardware:

```ts
interface ExitMathInput {
  annualCloudComputeUsd: number;
  hardwareCapexUsd: number;
  annualColoAndBandwidthUsd: number;
  hardwareLifespanYears: number;
}

function computeFiveYearSavings(input: ExitMathInput) {
  const annualAmortizedHw = input.hardwareCapexUsd / input.hardwareLifespanYears;
  const annualOnPrem = input.annualColoAndBandwidthUsd + annualAmortizedHw;
  const annualCashSavings = input.annualCloudComputeUsd - input.annualColoAndBandwidthUsd;
  const paybackMonths = (input.hardwareCapexUsd / annualCashSavings) * 12;
  const fiveYearSavings =
    input.annualCloudComputeUsd * 5 - (input.hardwareCapexUsd + input.annualColoAndBandwidthUsd * 5);

  return {
    annualOnPremUsd: Math.round(annualOnPrem),
    paybackMonths: Number(paybackMonths.toFixed(1)),
    fiveYearNetSavingsUsd: Math.round(fiveYearSavings),
  };
}

console.log(
  computeFiveYearSavings({
    annualCloudComputeUsd: 2_300_000,
    hardwareCapexUsd: 650_000,
    annualColoAndBandwidthUsd: 720_000,
    hardwareLifespanYears: 5,
  })
);
```
