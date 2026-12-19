---
slug: docker-compose
number: 306
title: Docker Compose
track: ai-deployment
summary: >-
  Multi-container local orchestration for API, Postgres/pgvector, Redis, and
  local model services.
prerequisites:
  - docker
related:
  - environment-configs
  - ollama-local-models
  - health-checks
quiz:
  beginner:
    - question: >-
        What is the primary purpose of Docker Compose in an AI application
        stack?
      options:
        - Training foundation models across multi-node GPU clusters
        - Replacing Git for version controlling Python source code
        - >-
          Defining and running a multi-container stack locally with one
          configuration file
        - Automatically provisioning managed cloud load balancers
      answer: 2
      explanation: >-
        Docker Compose lets you declare your API, database, cache, and local
        model services in a single compose.yaml file and start or stop them
        together.
    - question: >-
        How do containers in the same Docker Compose file typically reach each
        other over the network?
      options:
        - By hardcoding the host machine's public IP address
        - By exposing every port to the public internet
        - By sharing a single Python virtual environment
        - By using each container's service name as its DNS hostname
      answer: 3
      explanation: >-
        Docker Compose creates a default bridge network where each service is
        reachable by its service name (for example, postgres or redis).
    - question: >-
        Why should you attach a named volume to a Postgres or pgvector service
        in Compose?
      options:
        - >-
          To preserve database files and embeddings when containers are
          recreated
        - To double CPU clock speed during vector indexing
        - To bypass container health checks during startup
        - To encrypt environment variables inside the Dockerfile
      answer: 0
      explanation: >-
        Container filesystems are ephemeral; a named volume persists database
        data across container restarts and rebuilds.
  intermediate:
    - question: >-
        Your FastAPI container crashes on startup because Postgres is still
        initializing. Which Compose configuration fixes this race condition?
      options:
        - Setting restart policy to never on the API container
        - >-
          Adding a healthcheck on Postgres and using depends_on with condition
          service_healthy
        - Mounting the host Docker socket into the Postgres container
        - Removing all exposed ports from the Postgres service
      answer: 1
      explanation: >-
        A plain depends_on only waits for the container to start, not for the
        database inside to accept connections. Pairing a healthcheck with
        condition service_healthy ensures the API waits until Postgres is ready.
    - question: >-
        When running a local model server with an NVIDIA GPU inside Docker
        Compose, which section requests GPU access?
      options:
        - build.args with CUDA_VISIBLE_DEVICES
        - networks.internal.gpu_passthrough
        - deploy.resources.reservations.devices with driver nvidia
        - volumes.gpu_socket
      answer: 2
      explanation: >-
        Docker Compose uses deploy.resources.reservations.devices with driver
        nvidia and capabilities [gpu] to pass host GPUs into a container.
    - question: >-
        Why is mounting your entire source tree into a production container
        image via Compose volumes an anti-pattern?
      options:
        - Bind mounts prevent Python from importing standard library modules
        - It forces every container to run as root
        - Docker Compose forbids bind mounts on Linux hosts
        - >-
          It bypasses the tested image artifact and can overwrite built
          dependencies or leak local files
      answer: 3
      explanation: >-
        Bind mounts are great for local hot-reloading, but production
        deployments should run immutable, tested container images without
        host-directory overrides.
scenario:
  prompt: >
    Your team is building a RAG service with FastAPI, Postgres + pgvector,
    Redis, and a local Ollama container.

    New engineers complain that:

    1. The API crashes three times on `docker compose up` before Postgres
    finishes initializing.

    2. Vector embeddings disappear every time someone runs `docker compose
    down`.

    3. Developers are editing `.env` in different ways and accidentally
    committing secrets.


    Describe the exact changes to `compose.yaml` and repo conventions to fix all
    three issues.
  hints:
    - >-
      Look at `depends_on` conditions vs plain service lists, and `healthcheck`
      definitions.
    - >-
      Check how Docker persists state across `docker compose down`, and how
      `.env.example` works.
  answer: >
    1. **Eliminate startup race conditions:** Add a `healthcheck` (e.g.,
    `pg_isready -U postgres`) to the `db` service and configure the `api`
    service with `depends_on: db: condition: service_healthy`.

    2. **Persist vector data:** Declare a top-level named volume (e.g.,
    `pgdata:`) and mount it to `/var/lib/postgresql/data` in the `db` service.
    `docker compose down` keeps named volumes intact (unlike `down -v`).

    3. **Standardize environment config:** Commit a `.env.example` template with
    safe placeholder values, add `.env` to `.gitignore`, and reference
    `env_file: .env` in `compose.yaml` so every developer gets a consistent
    local setup without leaking secrets.
---

## Beginner

**Docker Compose** is a tool for defining and running multi-container applications using a single YAML configuration file (`compose.yaml`). Instead of manually running separate `docker run` commands with long flag lists for your API, vector database, cache, and model server, you declare all services, networks, and volumes in one place and start the entire stack with `docker compose up`.

**Analogy:** If a single Docker container is a solo musician, Docker Compose is the sheet music and stage plot for the whole band—everyone knows which instruments to bring, which cables connect them, and in what order to start playing.

```mermaid
flowchart TD
  Dev["Developer runs docker compose up"] --> Net["Compose Bridge Network"]
  Net --> API["api (FastAPI :8000)"]
  Net --> DB["db (Postgres + pgvector :5432)"]
  Net --> Cache["redis (Cache :6379)"]
  Net --> LLM["ollama (Local LLM :11434)"]
  DB --> Vol["Named Volume (pgdata)"]
```

### When to use Docker Compose
- **Local AI development:** Spin up FastAPI, Postgres with `pgvector`, Redis, and an embedding or LLM server with identical versions across every laptop.
- **Integration testing:** Run ephemeral databases and queues in CI so tests hit real services instead of brittle mocks.
- **Single-host demos or internal tools:** Package a small multi-service app onto one VM without the operational overhead of Kubernetes.

### When not to use Docker Compose
- **Multi-node production scaling:** Compose targets a single host; when you need automated failover, rolling updates across nodes, or GPU cluster scheduling, use Kubernetes or managed cloud container services.

## Intermediate

Docker Compose trades **multi-host orchestration** for **simplicity and fast local feedback**. Understanding service lifecycle, networking, and storage prevents the most common team friction.

### Trade-offs and failure modes
- **Startup ordering vs. readiness:** Listing a database under `depends_on` only guarantees the container process started, not that Postgres is accepting TCP connections. Without a `healthcheck` and `condition: service_healthy`, Python APIs crash on boot.
- **Ephemeral state loss:** Without named volumes, running `docker compose down` destroys container layers and wipes local embeddings, uploaded documents, and MLflow runs.
- **Image drift between dev and CI:** Using `build: .` locally without pinning base image tags or lockfiles causes "works on my machine" failures when a base image updates silently.
- **Resource contention:** Running an LLM container, a vector database, and an API on one laptop can exhaust RAM or VRAM unless memory limits or profiles are configured.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `healthcheck.interval` | `5s–10s` | Frequency of readiness probes before dependents start |
| `healthcheck.retries` | `5–10` | Number of consecutive failures before marking unhealthy |
| `profiles` | `["gpu"]` or `["eval"]` | Opt-in services (like local LLMs) skipped during lightweight runs |
| `restart` | `unless-stopped` or `no` | Controls whether crashed containers auto-restart |
| `deploy.resources.limits.memory` | `2g–16g` | Prevents a single service from OOM-killing the host |

### Common mistakes
- **Hardcoding `localhost` between containers:** Inside Compose, `localhost` refers to the container itself, not the host or sibling containers. Always connect using the service name (e.g., `postgresql://postgres:postgres@db:5432/app`).
- **Committing `.env` with real API keys:** Keep `.env` in `.gitignore` and commit `.env.example` with non-sensitive placeholders.
- **Using `docker compose down -v` casually:** The `-v` flag deletes named volumes along with containers, wiping your local database and downloaded model weights.

## Worked Example

Below is a production-style local `compose.yaml` for a RAG API with Postgres (`pgvector`), Redis, and an optional GPU-backed Ollama service using Compose `profiles`:

```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app_dev_password
      POSTGRES_DB: rag
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d rag"]
      interval: 5s
      timeout: 3s
      retries: 10

  redis:
    image: redis:7-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  ollama:
    image: ollama/ollama:latest
    profiles: ["local-llm"]
    ports:
      - "11434:11434"
    volumes:
      - ollama_models:/root/.ollama
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]

  api:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "8000:8000"
    env_file:
      - .env
    environment:
      DATABASE_URL: postgresql+psycopg://app:app_dev_password@db:5432/rag
      REDIS_URL: redis://redis:6379/0
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src

volumes:
  pgdata:
  ollama_models:
```

Key details in this configuration:
1. **`condition: service_healthy`** ensures `api` never starts before `db` and `redis` pass their health checks.
2. **`profiles: ["local-llm"]`** lets engineers run `docker compose up` for fast API work, or `docker compose --profile local-llm up` when testing against a local GPU model.
3. **Named volumes (`pgdata`, `ollama_models`)** keep database rows and multi-gigabyte model weights across restarts.
