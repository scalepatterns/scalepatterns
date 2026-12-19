---
slug: roi-measurement
number: 369
title: ROI Measurement
track: fde-enterprise-solutions
summary: >-
  Defining baseline KPIs, instrumenting time and cost savings, and presenting
  defensible business value after deployment.
verifiedAt: "2026-12-04"
sources:
  - title: Google SRE — Service Level Objectives and Business Alignment
    org: Google SRE
    url: https://sre.google/sre-book/service-level-objectives/
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: AWS Well-Architected — Cost Optimization Pillar
    org: AWS
    url: https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - customer-discovery
  - cost-optimization
related:
  - requirements-engineering
  - customer-demos
  - monitoring
quiz:
  beginner:
    - question: Why must you capture baseline metrics BEFORE launching an AI solution?
      options:
        - Without a measured "before" baseline, you cannot prove how much time, cost, or error rate the system actually improved
        - Baselines are required by Python syntax
        - Baselines eliminate the need for monitoring
        - Baselines reduce AWS S3 prices
      answer: 0
      explanation: >-
        ROI is a before-vs-after comparison; establishing baseline cycle time,
        volume, and error rates during discovery makes post-launch impact
        undeniable.
    - question: What is the difference between a technical metric and a business ROI metric?
      options:
        - Technical metrics measure system behavior (p95 latency, token cost); business ROI metrics measure customer value (hours saved, faster SLA resolution, fewer errors)
        - Business metrics only count lines of code
        - Technical metrics are only for marketing
        - There is no difference
      answer: 0
      explanation: >-
        Executives renew and expand contracts based on measurable business
        outcomes (hours saved, revenue protected), not raw token counts.
    - question: Why should ROI calculations subtract AI inference and cloud operating costs?
      options:
        - Net ROI must account for total cost of ownership (LLM tokens, hosting, and human review time) to be credible
        - Cloud costs are always zero
        - Subtracting costs inflates ROI
        - Finance teams ignore cloud bills
      answer: 0
      explanation: >-
        Honest net-benefit math (gross savings minus LLM/infra/review costs)
        withstands CFO scrutiny.
  intermediate:
    - question: An AI triage tool saves 4 minutes per ticket across 500 tickets/day, but 20% of outputs require 3 minutes of rework due to low accuracy. What should you measure and optimize?
      options:
        - Report only the 4 minutes saved on happy-path tickets
        - Measure net time saved including rework and human-review overhead, and target the 20% failure mode to raise straight-through accuracy
        - Hide the rework rate
        - Increase LLM temperature
      answer: 1
      explanation: >-
        Tracking net time saved (including exceptions/rework) prevents vanity
        metrics and focuses engineering on the real accuracy bottleneck.
    - question: How can you instrument ROI telemetry directly inside the application?
      options:
        - Log workflow start/completion timestamps, auto-resolved vs human-edited flags, and per-run token cost into analytics tables
        - Ask employees to guess at the end of the quarter
        - Count Git commits
        - Measure CPU temperature
      answer: 0
      explanation: >-
        Built-in telemetry (acceptance rate, edit distance, cycle time, token
        cost) produces auditable weekly ROI dashboards automatically.
    - question: What is "acceptance rate" (or zero-edit rate) in an AI copilot workflow?
      options:
        - The percentage of AI-drafted outputs that human operators approve without manual modification
        - The percentage of HTTP 200 responses
        - The number of users who signed up
        - The model's context window size
      answer: 0
      explanation: >-
        Zero-edit acceptance rate directly measures how much real cognitive and
        typing effort the AI saves operators.
scenario:
  prompt: >-
    Your 90-day pilot is up for annual enterprise renewal, and the CFO asks for
    hard evidence that the AI document-processing system justifies its $120k/year
    contract and cloud spend.
  hints:
    - Compare pre-launch discovery baseline against instrumented production telemetry.
    - Include gross labor/SLA savings minus LLM/cloud costs.
  answer: >-
    Present an instrumented ROI report comparing the pre-pilot baseline (12 min
    manual review, 6% error rate) against 60 days of production telemetry: e.g.,
    18,000 documents processed, 76% straight-through acceptance, median review
    time down to 3.5 min (saving ~2,550 analyst hours/year), error rate down to
    1.2%, minus measured AWS + LLM token costs, yielding clear net payback.
---

## Beginner

Technical elegance does not renew enterprise contracts—**measurable business value** does. **ROI Measurement** connects your engineering telemetry to financial and operational outcomes that sponsors and CFOs care about.

### The Core ROI Formula

$$\text{Net Annual Value} = (\text{Hours Saved} \times \text{Loaded Hourly Rate}) + \text{Error/SLA Savings} - (\text{Infra} + \text{LLM Costs} + \text{Contract})$$

### Metrics That Matter

- **Adoption**: Weekly active operators, % of eligible volume routed through the system, and repeat usage trends.
- **Quality / Trust**: Zero-edit acceptance rate, escalation rate, and defect rate compared against the pre-launch baseline.
- **Efficiency**: Median cycle time before vs after, and straight-through processing rate without human intervention.
- **Unit Economics**: Total cost per processed task (LLM tokens + compute + storage).

## Intermediate

### Instrumenting Proof from Day One

1. **Lock the Baseline Early**: Record pre-launch cycle time, manual touch time, and error rate during customer discovery before shipping code. Without an agreed baseline, post-launch improvements become anecdotal.
2. **Log Business Events, Not Just HTTP Logs**: Emit structured telemetry events (`task_started`, `ai_draft_created`, `human_approved_unedited`, `human_edited`, `task_completed`) with `duration_ms`, `tenant_id`, and `token_cost_usd` so dashboards update automatically.
3. **Track Rework Honestly**: If an AI draft takes 30 seconds to generate but 5 minutes for a human to fix, net value is negative—fix accuracy or narrow scope before scaling volume.
4. **Present Net Value**: Subtract LLM inference, cloud hosting, and human-review overhead from gross labor or SLA savings so your ROI readout withstands CFO and procurement scrutiny.
5. **Run Controlled Comparisons**: Whenever possible, compare a pilot cohort against a control team or historical 90-day window so seasonal volume shifts do not distort your impact numbers, and share the underlying assumptions transparently with finance stakeholders.

## Worked Example

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class MonthlyROI:
    tasks_processed: int
    baseline_minutes_per_task: float
    actual_minutes_per_task: float
    hourly_rate_usd: float
    infra_and_llm_cost_usd: float

    @property
    def net_monthly_savings_usd(self) -> float:
        hours_saved = (
            self.tasks_processed
            * (self.baseline_minutes_per_task - self.actual_minutes_per_task)
            / 60.0
        )
        gross_savings = hours_saved * self.hourly_rate_usd
        return round(gross_savings - self.infra_and_llm_cost_usd, 2)
```
