---
slug: environment-configs
number: 309
title: Environment Configs
track: ai-deployment
summary: >-
  Validating typed per-environment settings across dev, staging, and production
  without leaks.
prerequisites:
  - secrets-management
related:
  - docker-compose
  - input-validation-pydantic
  - cloud-deployment
quiz:
  beginner:
    - question: >-
        Why should an AI service read API keys and database URLs from
        environment variables instead of hardcoding them in Python files?
      options:
        - >-
          It separates configuration from code so the same artifact runs safely
          across dev, staging, and prod
        - Environment variables automatically encrypt network packets
        - Python cannot import strings longer than 32 characters
        - It eliminates the need for a database
      answer: 0
      explanation: >-
        Externalizing config lets you promote the exact same tested container
        image from staging to production simply by changing environment
        settings.
    - question: >-
        What should happen to `.env` files containing local secrets in a Git
        repository?
      options:
        - Commit `.env` to `main` so everyone shares the same keys
        - >-
          Add `.env` to `.gitignore` and commit a `.env.example` template with
          placeholders
        - Rename `.env` to `config.py` and commit it
        - Store `.env` inside the public Docker Hub image description
      answer: 1
      explanation: >-
        Committing real `.env` files leaks credentials into Git history; a
        committed `.env.example` documents required keys safely.
    - question: >-
        What is the benefit of validating environment variables at application
        startup with a typed schema like Pydantic `BaseSettings`?
      options:
        - It automatically provisions cloud GPUs
        - It converts SQL queries into vector embeddings
        - >-
          The service fails fast with a clear error before serving broken
          traffic
        - It disables logging in production
      answer: 2
      explanation: >-
        Fail-fast validation catches missing keys, typos, or wrong types (like a
        string where an integer timeout is expected) immediately at boot.
  intermediate:
    - question: >-
        Your staging AI service accidentally writes evaluation traces and test
        documents into the production vector database. Which configuration
        practice prevents this?
      options:
        - Using the same `.env` file for staging and production
        - Reading config values lazily inside request handlers
        - Disabling TLS on staging databases
        - >-
          Strict environment isolation with separate secrets, DB instances, and
          explicit `APP_ENV` validation
      answer: 3
      explanation: >-
        Isolated credentials, separate databases/buckets per environment, and
        startup checks ensure staging can never authenticate to production data.
    - question: >-
        Why is baking secrets into a Docker image using `ENV` or `ARG` in a
        `Dockerfile` unsafe?
      options:
        - >-
          Anyone who can pull or inspect the image layers can read `ENV` and
          build history
        - Docker cannot pass `ENV` variables to Python
        - '`ENV` variables are deleted after 24 hours'
        - It slows down `uvicorn` startup by 10 seconds
      answer: 0
      explanation: >-
        Container image layers and `docker history` are inspectable; secrets
        must be injected at runtime from a secret manager or orchestrator.
    - question: >-
        In an AI app, which settings are safe as plain environment variables vs.
        which belong in a secret manager?
      options:
        - >-
          API keys and DB passwords in plain `compose.yaml`; model name in a
          secret manager
        - >-
          Model IDs, temperature defaults, and timeouts as plain config; API
          keys, DB passwords, and signing keys in a secret manager
        - Everything including public ports in a secret manager
        - Nothing should be configurable per environment
      answer: 1
      explanation: >-
        Non-sensitive operational knobs belong in standard config or env vars,
        while credentials and keys belong in a dedicated secret manager with
        audit logging and rotation.
scenario:
  prompt: >
    An engineer deploys a new RAG service to production. Ten minutes later,
    requests fail with `TypeError: '<' not supported between instances of 'str'
    and 'float'` inside the LLM client, and a security scan flags an OpenAI API
    key inside a `Dockerfile` `ENV` instruction.

    Investigation shows:

    - `LLM_TIMEOUT_SECONDS` was read via `os.getenv("LLM_TIMEOUT_SECONDS",
    10.0)` and returned `"10.0"` (a string) from the deployment manifest.

    - Secrets were baked into the image for convenience.


    How do you refactor configuration loading and secret injection to fix both
    issues permanently?
  hints:
    - >-
      Replace scattered `os.getenv` calls with a validated
      `pydantic_settings.BaseSettings` class.
    - >-
      Move secrets out of `Dockerfile` and inject them at runtime from a secret
      manager or orchestrator secrets.
  answer: >
    1. **Centralize and type-check config at startup:** Define a
    `Settings(BaseSettings)` class with typed fields (`llm_timeout_seconds:
    float = 10.0`, `openai_api_key: SecretStr`, `app_env: Literal["dev",
    "staging", "prod"]`). Instantiate it once on startup so invalid types or
    missing required fields fail immediately with a clear validation error.

    2. **Remove secrets from the Dockerfile:** Delete all `ENV` and `ARG` secret
    values from the `Dockerfile`, rotate the exposed OpenAI key immediately, and
    store it in your cloud secret manager (injected into the container
    environment at runtime).

    3. **Mask secrets in logs:** Using `SecretStr` prevents accidental printing
    of API keys in startup logs or exception tracebacks.
---

## Beginner

**Environment configs** are the settings—such as database URLs, model names, timeouts, feature flags, and API keys—that change depending on where your AI application runs (`dev`, `staging`, or `production`). Keeping configuration outside your code lets you build one tested artifact and deploy it safely across every environment.

**Analogy:** A recipe stays the same whether you cook in a home kitchen or a restaurant, but the oven dial, ingredient supplier, and batch size change depending on the kitchen.

```mermaid
flowchart TD
  Code["Immutable App Image"] --> Loader["Startup Config Validator (BaseSettings)"]
  Dev["Dev (.env local)"] --> Loader
  Staging["Staging (Cloud Secret Manager + Env)"] --> Loader
  Prod["Prod (Cloud Secret Manager + Env)"] --> Loader
  Loader -- "Valid" --> Boot["Start API Server"]
  Loader -- "Missing or Invalid" --> Crash["Fail Fast at Boot"]
```

### When to use typed environment configs
- **Every deployable service:** Even small prototypes benefit from separating `MODEL_NAME`, `LOG_LEVEL`, and `OPENAI_API_KEY` from Python source files.
- **Multi-environment pipelines:** When the same container image promotes from CI to staging to production.

### When not to rely on static env vars alone
- **Live prompt or threshold tuning:** Changing an environment variable usually requires restarting containers. If you need instant changes without restarts, use versioned prompt registries or feature flags.

## Intermediate

AI services often juggle dozens of knobs: provider endpoints, fallback model IDs, token budgets, retrieval `top_k`, and secret keys. Scattering `os.getenv()` calls across modules leads to silent type bugs, partial boots, and environment cross-talk.

### Trade-offs and failure modes
- **Lazy vs. fail-fast loading:** Reading `os.getenv("OPENAI_API_KEY")` only when a user hits `/chat` means a misconfigured deploy passes health checks and crashes on live traffic. Validating all required fields at process startup catches errors before traffic shifts.
- **Secret leakage in logs and images:** Printing `settings.model_dump()` at startup for debugging will dump API keys into centralized logs unless secret fields use masked types like Pydantic's `SecretStr`.
- **Staging-to-prod blast radius:** Sharing one vector database or S3 bucket across staging and production with different prefixes is fragile; one misconfigured prefix can corrupt production indexes. Use separate accounts, databases, and credentials per environment.

### Tunable knobs

| Knob | Typical pattern | Purpose |
| --- | --- | --- |
| `APP_ENV` | `dev \| staging \| prod` | Controls strictness (e.g., disallowing local mocks in `prod`) |
| `LLM_TIMEOUT_SECONDS` | `15.0–60.0` (float) | Typed bound on upstream model calls |
| `OPENAI_API_KEY` | `SecretStr` (injected at runtime) | Prevents accidental plaintext logging |
| `LOG_LEVEL` | `DEBUG` (dev), `INFO` (prod) | Balances troubleshooting detail against log volume |

### Common mistakes
- **Using `os.getenv("ENABLE_CACHE", "false")` in Python `if` checks:** In Python, the non-empty string `"false"` is truthy! Always parse booleans through a typed validator.
- **Baking `.env` into Docker images:** Adding `COPY .env .` in a `Dockerfile` ships your local secrets inside every container image.
- **Mixing secret injection with git-tracked config:** Never put passwords or API keys in `compose.yaml` or Kubernetes `ConfigMap`s; use `Secret`s or external secret managers.

## Worked Example

Here is a typed startup configuration module using `pydantic-settings` that validates types, masks secrets, and enforces environment-specific rules:

```python
from typing import Literal
from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["dev", "staging", "prod"] = "dev"
    database_url: str
    openai_api_key: SecretStr
    primary_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = Field(default=30.0, gt=0, le=120)
    enable_semantic_cache: bool = False

    @model_validator(mode="after")
    def validate_prod_guardrails(self) -> "Settings":
        if self.app_env == "prod" and "localhost" in self.database_url:
            raise ValueError("Production cannot point to a localhost database")
        return self


# Instantiated once at startup; fails fast if any value is missing or invalid.
settings = Settings()
```

If `LLM_TIMEOUT_SECONDS=abc` or `DATABASE_URL` is missing in production, `Settings()` raises a clear `ValidationError` before the server binds its port, preventing a broken deployment from receiving traffic.
