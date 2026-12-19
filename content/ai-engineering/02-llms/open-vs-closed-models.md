---
slug: open-vs-closed-models
number: 146
title: Open vs Closed Models
track: ai-llms
summary: Trade-offs between managed frontier APIs and self-hosted open-weight models.
prerequisites:
  - model-selection
  - token-pricing
related:
  - gpu-vs-api-cost
  - data-privacy
  - quantization
quiz:
  beginner:
    - question: What does "open-weight model" mean in practice?
      options:
        - The provider guarantees 99.99% uptime on their own servers
        - The model is free to run with zero GPU hardware needed
        - >-
          The model weights can be downloaded and run on your own hardware or
          third-party hosts
        - The model cannot be fine-tuned
      answer: 2
      explanation: >-
        Open-weight models publish their trained parameters (often with a
        permissive or custom license), letting you self-host, quantize, or
        fine-tune them under your own infrastructure control.
    - question: >-
        What is the main advantage of starting a new AI product with a closed
        managed API?
      options:
        - You must manage CUDA drivers and GPU autoscaling yourself
        - Guaranteed local offline execution on a laptop
        - Unlimited free requests with no rate limits
        - >-
          Zero GPU infrastructure management, immediate access to frontier
          capabilities, and pay-per-token scaling from zero
      answer: 3
      explanation: >-
        Managed APIs eliminate GPU provisioning and serving overhead, making it
        fast to ship and validate product value before committing to fixed GPU
        capacity.
    - question: >-
        Why do regulated industries sometimes prefer self-hosted open-weight
        models?
      options:
        - >-
          Self-hosting keeps sensitive data strictly inside the organization's
          own VPC and eliminates external third-party data retention concerns
        - Closed APIs do not support HTTPS
        - Open-weight models never hallucinate
        - Self-hosted models require no security controls
      answer: 0
      explanation: >-
        Running models inside your own VPC gives full control over data
        residency, network isolation, auditability, and model version pinning.
  intermediate:
    - question: >-
        When does self-hosting an open-weight model typically become cheaper
        than paying per-token closed APIs?
      options:
        - At 10 requests per day with spiky traffic
        - >-
          At sustained high GPU utilization where fixed hourly GPU cost divided
          by total tokens served drops below API per-token pricing
        - Only when batch size is fixed to 1
        - Never; self-hosting is always more expensive
      answer: 1
      explanation: >-
        Reserved GPUs are a fixed hourly cost. At low or spiky utilization they
        sit idle and cost more; at high, steady throughput they can undercut
        per-token APIs.
    - question: >-
        What operational risk of closed APIs does self-hosting an open-weight
        model eliminate?
      options:
        - GPU hardware failures
        - Prompt injection attacks
        - >-
          Silent model snapshot updates or sudden provider deprecations that
          shift prompt behavior
        - Tokenization overhead
      answer: 2
      explanation: >-
        When you host a specific open-weight checkpoint, the weights never
        change unless you deploy a new artifact, preventing unexpected behavior
        drift from vendor updates.
    - question: Why is "open-weight" not always the same as "open-source"?
      options:
        - Open-weight models cannot be run on Linux
        - Open-weight models only support Python 2
        - Open-source models do not have weights
        - >-
          Many open-weight releases do not include the full training data or
          training code, and some carry usage-restricted licenses
      answer: 3
      explanation: >-
        Releasing weights allows inference and fine-tuning, but true open-source
        licenses and full data/code reproducibility are separate—always check
        the model's license for commercial or scale restrictions.
scenario:
  prompt: >
    A healthcare startup is launching a clinical note summarization tool.

    - Current volume: 2,000 notes/day, growing to 150,000 notes/day in 6 months.

    - Strict compliance rule: Patient PHI cannot leave the company's private VPC
      unless a signed BAA and zero-data-retention agreement are in place.
    - Engineering team: 3 backend engineers, no dedicated MLOps/GPU infra staff
    yet.


    Recommend a launch strategy and a 6-month scaling plan comparing closed

    managed APIs vs. self-hosted open-weight models.
  hints:
    - >-
      Consider time-to-market with 3 backend engineers vs. GPU operations
      overhead at 2,000 notes/day.
    - >-
      Think about how unit economics and data control change at 150,000
      notes/day.
  answer: |
    1. **Launch phase (2,000 notes/day):** Use a closed managed API (or a
       cloud-hosted endpoint inside your cloud VPC such as Bedrock/Vertex) under
       a signed BAA and zero-data-retention (ZDR) agreement. With only 3 backend
       engineers, avoiding vLLM/GPU cluster ops lets the team ship fast and
       collect golden eval data.
    2. **Prepare for scale:** Log anonymized/approved eval cases and build a
       benchmark comparing a smaller open-weight model (or LoRA-tuned model)
       against the closed baseline.
    3. **Scale phase (150,000 notes/day):** Once traffic provides steady GPU
       utilization—or if compliance mandates air-gapped VPC hosting—deploy an
       open-weight model on autoscaled GPUs (e.g., vLLM with quantization) if
       your evals confirm equal clinical accuracy and lower cost per note.
---

## Beginner

When building an AI application, one of the biggest architectural choices is **open-weight models** (which you download and host yourself or on dedicated GPUs) versus **closed models** (accessed through a vendor's managed API).

**Analogy:** Choosing between closed and open models is like choosing between dining at a restaurant versus running your own commercial kitchen. The restaurant requires zero equipment and serves top dishes on demand, while your own kitchen gives you total control over ingredients, recipes, and unit cost once you serve enough meals.

```mermaid
flowchart TD
  Need["AI capability needed"] --> Team{"Dedicated GPU / MLOps capacity?"}
  Team -- "No, low-to-medium volume" --> Closed["Closed API: fast launch, pay per token"]
  Team -- "Yes, or strict VPC mandate" --> Open["Open-weight model: full control, fixed GPU cost"]
```

### When to choose closed models
- **Fast iteration and frontier quality:** Complex reasoning, agentic tool use, or early-stage products where engineering speed matters more than per-token margin.
- **Spiky or low traffic:** Pay-per-token billing means you pay zero when nobody is using the app.

### When to choose open-weight models
- **Strict data residency or air-gapped VPCs:** Sensitive workloads where external API calls are prohibited.
- **Deep customization and high steady volume:** Fine-tuning weights (LoRA/QLoRA/distillation) and serving at high GPU utilization.

## Intermediate

The open-vs-closed decision rarely stays static over a product's lifetime. Many mature systems use **both**: closed frontier models for hard edge cases and evaluation judges, and self-hosted open-weight models for high-volume, predictable paths.

### Trade-offs and failure modes
- **Unit economics (variable vs. fixed cost):** Closed APIs scale linearly per token. Self-hosted GPUs carry a fixed hourly cost—if your GPUs sit at 10% utilization overnight, your effective cost per token can be higher than a closed API.
- **Operational burden:** Self-hosting requires managing serving engines (vLLM/TGI), CUDA compatibility, KV cache sizing, autoscaling cold starts, and GPU hardware failures.
- **Version stability:** Closed API providers occasionally deprecate snapshots or update routing, which can cause subtle prompt drift. Self-hosted weights are immutable until you intentionally redeploy.
- **Licensing nuances:** "Open-weight" does not automatically mean unrestricted commercial use; some licenses impose monthly active user caps or restrict training competing models.

### Tunable knobs

| Dimension | Closed APIs | Self-hosted Open Weights |
| --- | --- | --- |
| Upfront infra effort | Minimal (API key + SDK) | High (GPU provisioning, vLLM, monitoring) |
| Cost structure | Per-token variable | Fixed hourly GPU + ops overhead |
| Data control | Vendor ZDR / BAA contract | Full VPC / air-gapped control |
| Customization | Prompting, few-shot, limited fine-tuning | Full LoRA, QLoRA, quantization, distillation |

### Common mistakes
- **Self-hosting too early:** Spending weeks tuning GPU clusters before proving users actually want the feature wastes valuable engineering time.
- **Ignoring cold-start latency:** Autoscaling GPU replicas from zero can take 30–120+ seconds to load multi-gigabyte weights into VRAM.
- **Assuming open-weight means free:** GPU instances, engineering maintenance, and observability still carry real dollar costs.

## Worked Example

A quick break-even calculator helps compare monthly closed-API token spend against reserved GPU hosting costs at your expected throughput and utilization.

```python
def compare_monthly_cost(
    monthly_input_tokens: int,
    monthly_output_tokens: int,
    api_input_per_1m_usd: float,
    api_output_per_1m_usd: float,
    gpu_hourly_usd: float,
    gpu_count: int,
) -> dict[str, float]:
    """Compare monthly closed API spend vs. 24/7 reserved GPU hosting."""
    api_cost = (
        (monthly_input_tokens / 1_000_000) * api_input_per_1m_usd
        + (monthly_output_tokens / 1_000_000) * api_output_per_1m_usd
    )
    hours_per_month = 730
    gpu_cost = gpu_hourly_usd * gpu_count * hours_per_month
    return {
        "api_monthly_usd": round(api_cost, 2),
        "gpu_monthly_usd": round(gpu_cost, 2),
        "savings_with_gpu_usd": round(api_cost - gpu_cost, 2),
    }
```

Use this alongside your actual peak concurrency and latency SLAs—remembering that if traffic is heavily skewed to business hours, you may need extra GPUs for peak load or autoscaling rather than a single flat average.
