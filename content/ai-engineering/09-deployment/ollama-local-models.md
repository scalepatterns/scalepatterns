---
slug: ollama-local-models
number: 313
title: Ollama for Local Models
track: ai-deployment
summary: >-
  Running quantized open-weight LLMs and embeddings locally for offline
  development and privacy.
prerequisites:
  - quantization
  - open-vs-closed-models
related:
  - docker-compose
  - gpu-instances
  - model-versioning
quiz:
  beginner:
    - question: What is Ollama primarily used for in an AI engineering workflow?
      options:
        - >-
          Pulling and running quantized open-weight LLMs and embedding models
          locally behind a simple API
        - 'Training frontier models from scratch across 1,000 GPUs'
        - Replacing PostgreSQL as a transactional relational database
        - Scanning Docker images for Linux OS vulnerabilities
      answer: 0
      explanation: >-
        Ollama packages model weights, quantization, and a local HTTP server
        (default port 11434) so developers can run open-weight models locally
        with one command.
    - question: >-
        Which CLI command downloads a model in Ollama without immediately
        starting an interactive chat session?
      options:
        - ollama compile
        - ollama pull
        - ollama push-prod
        - ollama deploy
      answer: 1
      explanation: >-
        `ollama pull <model>` downloads the model layers to local storage so it
        is ready for `ollama run` or API requests.
    - question: >-
        Why does Ollama expose an OpenAI-compatible `/v1/chat/completions`
        endpoint?
      options:
        - To disable JSON responses
        - Because OpenAI hosts Ollama's local models in the cloud
        - >-
          So existing OpenAI SDK code can target a local model simply by
          changing the `base_url`
        - To require an internet connection for every local prompt
      answer: 2
      explanation: >-
        OpenAI-compatible endpoints let your application swap between local
        development models and hosted cloud APIs with minimal code changes.
  intermediate:
    - question: What is a `Modelfile` in Ollama used for?
      options:
        - Defining Kubernetes cluster autoscaling rules
        - Encrypting S3 buckets
        - Managing Python virtual environments instead of `uv`
        - >-
          Customizing a base model with a `SYSTEM` prompt, `PARAMETER` settings
          (like `num_ctx` or `temperature`), and adapters
      answer: 3
      explanation: >-
        A `Modelfile` acts like a Dockerfile for local models, letting you bake
        system instructions and runtime parameters (`num_ctx`, `temperature`)
        into a reproducible local model tag.
    - question: >-
        You notice a local RAG prototype truncates long retrieved documents when
        using Ollama even though the underlying model supports 32K tokens. What
        is the most common cause?
      options:
        - >-
          The default `num_ctx` parameter in many Ollama model configs is
          smaller (e.g., 2048 or 4096) unless explicitly raised
        - Ollama disables HTTP POST bodies larger than 1 KB
        - GGUF models cannot process English text
        - Python strips whitespace from prompts
      answer: 0
      explanation: >-
        Ollama defaults `num_ctx` conservatively to fit consumer RAM/VRAM;
        raising `num_ctx` in the `Modelfile` or API options is required for
        longer contexts.
    - question: >-
        When should you graduate from Ollama to a dedicated serving engine like
        vLLM?
      options:
        - When you need offline laptop testing
        - >-
          When serving high-concurrency multi-tenant production traffic that
          benefits from continuous batching and PagedAttention
        - When you want to run a single prompt in a terminal
        - When you have no GPU available
      answer: 1
      explanation: >-
        Ollama excels at local dev, air-gapped tools, and low-concurrency
        workloads; vLLM is purpose-built for high-throughput multi-user GPU
        serving.
scenario:
  prompt: >
    A healthcare startup wants developers to test a RAG pipeline on their
    laptops without sending sensitive sample patient notes to external LLM APIs.

    However, two problems appear in testing:

    1. Developers get different answers because everyone pulled different
    quantization tags, and `num_ctx` defaults are truncating retrieved chunks.

    2. Someone suggests deploying a single Ollama container on one VM to serve
    200 concurrent production users.


    How do you standardize local Ollama usage for the team, and how do you
    advise them on the production serving plan?
  hints:
    - >-
      Look at `Modelfile` pinning (`FROM` with exact tag, `PARAMETER num_ctx`)
      and Docker Compose integration.
    - Compare Ollama's local strengths with high-concurrency engines like vLLM.
  answer: >
    1. **Pin exact model tags and `num_ctx` in a `Modelfile`:** Commit a
    `Modelfile` to the repo specifying the exact model tag (e.g., `FROM
    llama3.1:8b-instruct-q4_K_M`) and `PARAMETER num_ctx 8192` (plus
    `temperature 0` for evals), and build it via `ollama create` or mount it in
    `compose.yaml` so every developer runs identical settings.

    2. **Keep Ollama for local/air-gapped dev:** Point the app's OpenAI client
    `base_url` to `http://ollama:11434/v1` in local `.env` so zero sample
    patient data leaves laptops.

    3. **Use a high-concurrency engine for 200-user prod:** For 200 concurrent
    users in production, deploy **vLLM** (or a private VPC/HIPAA-compliant
    endpoint) with continuous batching and PagedAttention rather than a single
    Ollama instance.
---

## Beginner

**Ollama** is a tool for downloading and running quantized open-weight LLMs and embedding models locally on macOS, Linux, or Windows—or inside a Docker container. It wraps `llama.cpp` and GGUF model weights behind a simple CLI (`ollama run`) and a local HTTP API on port `11434`.

**Analogy:** If raw model weights on Hugging Face are loose engine parts, Ollama is a plug-and-play crate engine: you run one command, and it downloads the right quantized parts, configures memory, and starts an API ready for your app to call.

```mermaid
flowchart LR
  App["FastAPI / OpenAI SDK"] -- "base_url=http://localhost:11434/v1" --> Server["Ollama Server (:11434)"]
  Server --> Cache["Local Model Store (~/.ollama)"]
  Server --> Engine["llama.cpp / GGUF Runtime (CPU / Metal / CUDA)"]
```

### When to use Ollama
- **Offline or zero-cost local development:** Build and test RAG, structured outputs, and agent loops on a laptop without paying API fees.
- **Privacy-sensitive prototyping:** Keep proprietary code or sensitive sample records completely off external networks.
- **Small internal tools:** Single-user or low-concurrency internal assistants running on a workstation or small server.

### When not to use Ollama
- **High-concurrency production serving:** When dozens or hundreds of users send requests simultaneously, engines with continuous batching and PagedAttention (such as vLLM) deliver much higher throughput and lower tail latency.

## Intermediate

Ollama makes local inference effortless, but default settings and model tags can introduce subtle differences between local dev and production.

### Trade-offs and failure modes
- **Default `num_ctx` truncation:** To fit comfortably on consumer laptops, Ollama often defaults context length (`num_ctx`) to 2048 or 4096 tokens. If your RAG pipeline sends 6,000 tokens of context, the beginning of your system prompt or retrieved chunks is silently truncated unless you raise `num_ctx`.
- **Quantization drift:** Pulling `llama3.1:8b` without an explicit quantization tag may fetch a 4-bit (`Q4_K_M`) build that behaves slightly worse on strict JSON schemas or tool calling than a full-precision frontier model in production.
- **RAM/VRAM swapping:** If a model plus its `num_ctx` KV cache exceeds GPU/unified memory, layers spill to system RAM or disk, dropping generation speed from 40 tokens/sec to 1–2 tokens/sec.
- **OpenAI SDK compatibility caveats:** Ollama's `/v1/chat/completions` endpoint supports standard chat, streaming, and many tool-calling/JSON modes, but provider-specific features (like prompt caching headers or exact reasoning-token fields) differ from cloud APIs.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `num_ctx` | `4096–16384` | Sets context window size (directly scales KV cache RAM/VRAM) |
| `temperature` | `0.0` (evals), `0.2–0.7` (chat) | Controls sampling determinism |
| `OLLAMA_KEEP_ALIVE` | `5m` (default) or `0` | How long the model stays loaded in VRAM after a request |
| `OLLAMA_NUM_PARALLEL` | `1–4` | Caps concurrent parallel requests handled by one loaded model |

### Common mistakes
- **Assuming local GGUF quality matches production frontier APIs:** Always run CI evals against the actual production model snapshot, not just your local 4-bit dev model.
- **Leaving `num_ctx` at default in RAG:** Always verify the active `num_ctx` matches your token budget.
- **Using floating tags (`:latest`) in team docs:** Pin exact model and quantization tags so every engineer tests the same weights.

## Worked Example

A pinned `Modelfile` and Python OpenAI-compatible client setup for reproducible local RAG development:

```dockerfile
# Modelfile.rag-dev
FROM llama3.1:8b-instruct-q4_K_M

PARAMETER num_ctx 8192
PARAMETER temperature 0.1

SYSTEM """
Answer using only the provided context. If the answer is missing, say "I don't know."
"""
```

Build the pinned local model tag and call it from Python using the standard OpenAI SDK:

```bash
ollama pull llama3.1:8b-instruct-q4_K_M
ollama create rag-dev -f Modelfile.rag-dev
```

```python
from openai import OpenAI

# Swap base_url and api_key via env vars to target OpenAI in prod or Ollama locally
client = OpenAI(
    base_url="http://localhost:11434/v1",
    api_key="ollama",  # required by SDK, unused by local Ollama
)

resp = client.chat.completions.create(
    model="rag-dev",
    messages=[{"role": "user", "content": "Summarize the refund policy."}],
)
print(resp.choices[0].message.content)
```

Using `base_url` from environment configuration lets the exact same Python client code run offline against `rag-dev` locally and against your production model endpoint in staging and production.
