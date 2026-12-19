---
slug: multi-armed-bandits
number: 280
title: Multi-armed Bandits
track: ai-evals
summary: >-
  Adaptive traffic allocation that shifts traffic toward higher-performing
  prompts or models.
prerequisites:
  - ab-testing-prompts
  - ab-testing-models
related:
  - interleaving
  - user-feedback-loops
  - model-routing
quiz:
  beginner:
    - question: How does a multi-armed bandit differ from a fixed 50/50 A/B test?
      options:
        - Bandits only run offline in pytest
        - Bandits never measure user outcomes
        - >-
          Bandits dynamically shift more traffic toward better-performing
          variants during the experiment instead of keeping a fixed 50/50 split
        - Bandits always send 100% of traffic to the worst variant
      answer: 2
      explanation: >-
        A fixed A/B test keeps sending 50% of users to an inferior variant until
        the test ends. A bandit balances exploration and exploitation, moving
        traffic toward winning prompts or models as reward data arrives.
    - question: What is the "explore vs. exploit" trade-off in a multi-armed bandit?
      options:
        - Increasing temperature vs. decreasing max_tokens
        - Writing SQL queries vs. writing Python code
        - Caching embeddings vs. deleting databases
        - >-
          Trying lesser-tested variants to learn their true quality (explore)
          vs. sending users to the current best variant (exploit)
      answer: 3
      explanation: >-
        If you only exploit the early leader, you might get stuck on a variant
        that just got lucky; if you only explore, too many users see suboptimal
        prompts. Bandits balance both.
    - question: What is Thompson Sampling?
      options:
        - >-
          A Bayesian bandit algorithm that samples from each arm's posterior
          reward distribution (e.g., Beta distribution for binary rewards) and
          picks the highest sample
        - A method for splitting PDF documents into chunks
        - A way to compress LoRA adapters
        - A fixed 90/10 traffic split
      answer: 0
      explanation: >-
        Thompson Sampling models uncertainty per variant (e.g., Beta(alpha,
        beta) for successes/failures) and naturally explores uncertain arms
        while converging traffic onto the true winner.
  intermediate:
    - question: >-
        When is a standard fixed-split A/B test STILL preferred over a
        multi-armed bandit?
      options:
        - When you want to minimize regret on a short-lived campaign
        - >-
          When you need clean, unbiased statistical inference and exact
          effect-size confidence intervals across all variants, or when rewards
          are delayed by days
        - When comparing 5 prompt variants with immediate feedback
        - When traffic is non-stationary and shifts daily
      answer: 1
      explanation: >-
        Adaptive bandit allocation introduces selection bias that complicates
        traditional hypothesis testing and struggles when rewards arrive days
        later. Use fixed A/B tests for rigorous causal inference and bandits for
        regret minimization.
    - question: >-
        What happens to a multi-armed bandit if you define reward purely as
        "user clicked copy" without a latency or cost penalty?
      options:
        - Epsilon-greedy stops exploring
        - The bandit automatically lowers model temperature
        - >-
          The bandit may converge on a slow, expensive frontier model that gives
          slightly more clicks while blowing up your token budget and p99
          latency
        - The database index corrupts
      answer: 2
      explanation: >-
        Bandits ruthlessly optimize whatever reward signal you feed them. A
        multi-objective reward (e.g., task success minus normalized cost and
        latency penalties) prevents runaway spend.
    - question: What is a Contextual Bandit in LLM model routing?
      options:
        - A static round-robin load balancer
        - A bandit that only runs inside a vector database
        - A bandit with zero exploration
        - >-
          A bandit that uses request features (query length, intent, user tier)
          to pick the best model/prompt *for that specific context* rather than
          one global winner
      answer: 3
      explanation: >-
        A global bandit picks one overall winner, whereas a contextual bandit
        learns that simple queries succeed on a cheap small model while complex
        coding queries need a frontier model.
scenario:
  prompt: |
    You have 4 candidate system prompts for a customer-support widget, and you
    get 5,000 chats per day. A fixed 4-way A/B test (25% each) would expose
    75% of users to suboptimal prompts for two weeks.

    Users give immediate feedback (resolved vs. escalated to human agent)
    within 3 minutes of the chat ending.

    How would you use a Multi-armed Bandit to find the best prompt while
    minimizing bad customer experiences, and what guardrails would you put in
    place?
  hints:
    - >-
      Consider Thompson Sampling with Beta priors for binary resolved/escalated
      rewards.
    - >-
      Think about minimum exploration floors, delayed-reward windows, and
      cost/latency guardrails.
  answer: >
    1. **Use Thompson Sampling with Beta priors:** Model each prompt arm `i`
    with `Beta(alpha_i, beta_i)` initialized at `Beta(1, 1)`. Increment
    `alpha_i` on `resolved` and `beta_i` on `escalated`. On each new chat,
    sample from all 4 Beta distributions and route to the highest sample.

    2. **Enforce a minimum exploration floor (e.g., 5%):** Keep a small non-zero
    floor per active arm (or cap max allocation at 85% initially) so
    non-stationary traffic shifts don't permanently starve an arm.

    3. **Use a sliding window or decay:** Apply exponential decay to old
    `alpha/beta` counts if user behavior shifts week to week.

    4. **Add hard safety & cost guardrails:** Pair the bandit with a circuit
    breaker that immediately disables any arm whose JSON failure rate, latency
    SLA, or policy violation rate exceeds a threshold.
---

## Beginner

A **multi-armed bandit** (MAB) is an adaptive experiment and routing strategy that continuously shifts live traffic toward the highest-performing prompt, model, or retrieval pipeline while still allocating a small share of traffic to test alternatives.

**Analogy:** Imagine walking into a casino with four slot machines, each with an unknown payout rate. Instead of pulling all four equally forever (like a fixed A/B test), you try each a few times, notice Machine 3 pays out more often, and start playing Machine 3 most of the time—while occasionally testing the others just in case one was merely unlucky early on.

```mermaid
flowchart TD
  Req["Incoming Request"] --> Bandit["Bandit Policy (Thompson Sampling / UCB)"]
  Bandit --> ArmA["Prompt A (15% traffic)"]
  Bandit --> ArmB["Prompt B (70% traffic)"]
  Bandit --> ArmC["Prompt C (15% traffic)"]
  ArmA --> Reward["Observe Reward (Success / Cost / Latency)"]
  ArmB --> Reward
  ArmC --> Reward
  Reward --> Update["Update Arm Posterior"]
  Update --> Bandit
```

### When to use multi-armed bandits
- **High-regret live optimization:** Comparing 3–6 prompt or model variants when sending 50%+ of users to a weak variant is costly.
- **Continuous model routing:** Automatically shifting traffic when a provider's latency or quality fluctuates.

### When to use a classic A/B test instead
- **Strict statistical inference:** When you need unbiased p-values and exact effect-size estimates for a high-stakes launch decision.
- **Long-delayed rewards:** If you only learn whether a choice worked 7 days later, adaptive updates lag too far behind.

## Intermediate

Bandits trade **simple fixed-sample statistical inference** for **lower cumulative regret** (fewer users exposed to losing variants). Common algorithms include **epsilon-greedy** (random exploration with probability $\epsilon$), **UCB1** (Upper Confidence Bound), and **Thompson Sampling** (Bayesian posterior sampling, widely favored for binary success/failure rewards).

### Trade-offs and failure modes
- **Reward hacking and missing cost terms:** Optimizing solely for user satisfaction or click rate pushes the bandit toward the slowest, most expensive frontier model. Define a composite reward (e.g., `success - lambda * cost - mu * latency_penalty`).
- **Time-of-day confounding:** If Arm B happens to get lucky during easy morning queries and the bandit ramps B to 90% before evening complex queries arrive, naive bandits can misattribute time-of-day shifts to arm quality. Use **contextual bandits** or sliding-window decay.
- **Delayed feedback bias:** If successful chats close in 30 seconds and escalations take 10 minutes to log, early updates over-credit successes unless you wait for a fixed attribution window.
- **Peeking and biased p-values:** Standard t-tests assume fixed sample sizes; adaptive bandit data requires specialized inference (or a follow-up fixed holdout) for formal significance claims.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Exploration floor | `5%–10%` total traffic | Prevents premature lock-in on an early lucky arm |
| Epsilon (if $\epsilon$-greedy) | `0.05–0.15` | Controls uniform random exploration rate |
| Attribution window | `5–30 minutes` | Waits for delayed user resolution/escalation signals |
| Decay factor | `0.95–0.99` per day | Adapts to non-stationary traffic or model drift |

### Common mistakes
- **No safety circuit breaker:** A bandit takes time to down-weight a broken prompt; always add deterministic guardrails (schema errors, high latency) that instantly zero out a failing arm.
- **Updating on every single request synchronously in the hot path:** Batch posterior updates asynchronously (e.g., every 10–60 seconds in Redis/Postgres) so routing stays sub-millisecond.

## Worked Example

Here is a self-contained Python implementation of **Thompson Sampling** for routing across three prompt variants with binary rewards (`1` = resolved, `0` = escalated):

```python
import random

class ThompsonBandit:
    def __init__(self, arms: list[str], min_explore: float = 0.05):
        self.arms = arms
        self.min_explore = min_explore
        # Beta(1, 1) uniform prior per arm
        self.alpha = {arm: 1.0 for arm in arms}
        self.beta = {arm: 1.0 for arm in arms}

    def select_arm(self) -> str:
        # Small exploration floor to prevent complete arm starvation
        if random.random() < self.min_explore:
            return random.choice(self.arms)
        samples = {
            arm: random.betavariate(self.alpha[arm], self.beta[arm])
            for arm in self.arms
        }
        return max(samples, key=samples.get)

    def update(self, arm: str, reward: int) -> None:
        if reward == 1:
            self.alpha[arm] += 1.0
        else:
            self.beta[arm] += 1.0

bandit = ThompsonBandit(["prompt_v1", "prompt_v2", "prompt_v3"])
chosen = bandit.select_arm()
# After observing user outcome within the attribution window:
bandit.update(chosen, reward=1)
```

Over hundreds of requests, `select_arm()` naturally concentrates traffic on the prompt with the highest resolution rate while keeping a `5%` exploration floor to detect shifts.
