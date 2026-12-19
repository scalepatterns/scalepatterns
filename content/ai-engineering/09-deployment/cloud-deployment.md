---
slug: cloud-deployment
number: 310
title: Cloud Deployment (AWS / GCP / Azure)
track: ai-deployment
summary: >-
  Deploying AI services across managed containers, serverless, and GPU compute
  on major clouds.
prerequisites:
  - docker
  - environment-configs
related:
  - gpu-instances
  - kubernetes
  - serverless-limits
quiz:
  beginner:
    - question: >-
        Which cloud compute option is generally best suited for a FastAPI
        backend that calls external LLM APIs and needs steady low-latency
        responses?
      options:
        - Storing Python files directly in an S3 static website bucket
        - Running a Jupyter notebook manually on a developer laptop
        - >-
          Managed container services such as AWS ECS Fargate, GCP Cloud Run, or
          Azure Container Apps
        - Training a new model from scratch on every HTTP request
      answer: 2
      explanation: >-
        Managed container services run your FastAPI container with automatic
        HTTPS, health checks, and scaling without requiring you to manage
        underlying VM patching.
    - question: >-
        Why do serverless functions often struggle with long-running agentic
        workflows or large local ML models?
      options:
        - Serverless functions cannot make outbound HTTP requests
        - Serverless functions require a dedicated GPU on every invocation
        - Serverless platforms do not support JSON responses
        - >-
          Cold starts, tight memory/disk limits, and maximum execution timeouts
          interrupt long-running or heavy workloads
      answer: 3
      explanation: >-
        Serverless platforms impose strict memory, package-size, and timeout
        caps, and loading multi-gigabyte weights during a cold start adds
        unacceptable latency.
    - question: >-
        Why should your AI backend and its vector database run in the same cloud
        region?
      options:
        - >-
          To avoid cross-region network latency and data egress charges on every
          RAG query
        - >-
          Because Postgres refuses connections across different availability
          zones
        - To double the context window of the LLM
        - Because Docker Compose only runs in a single region
      answer: 0
      explanation: >-
        RAG queries make multiple round-trips to the database and cache;
        co-locating them in the same region keeps network latency in
        single-digit milliseconds and avoids cross-region egress fees.
  intermediate:
    - question: >-
        Your RAG API uses a managed container service with CPU-based autoscaling
        at 70% CPU, yet requests time out during traffic spikes. Why?
      options:
        - FastAPI disables async event loops when CPU exceeds 50%
        - >-
          The service is I/O-bound waiting on upstream LLM APIs, so concurrency
          saturates before CPU hits 70%
        - Cloud load balancers drop all POST requests above 1 KB
        - CPU autoscaling only works on bare-metal GPUs
      answer: 1
      explanation: >-
        AI gateway and RAG APIs spend most of their time waiting on network I/O
        to LLMs and vector DBs; scaling on active request concurrency or queue
        depth reacts much faster than CPU utilization.
    - question: >-
        What is the main risk of deploying an open-weight 70B LLM inside a
        scale-to-zero serverless GPU endpoint for interactive chat?
      options:
        - Scale-to-zero deletes your Git repository
        - Scale-to-zero disables TLS encryption
        - >-
          Cold-start latency while pulling container layers and loading tens of
          gigabytes of weights into VRAM can take minutes
        - The model automatically switches to INT2 quantization
      answer: 2
      explanation: >-
        Loading large model weights from object storage into GPU memory takes
        tens of seconds to minutes, violating interactive chat SLAs unless at
        least one warm replica is kept running.
    - question: >-
        When your cloud-hosted AI service calls a managed database and an
        internal embedding server, how should network traffic be routed?
      options:
        - Over the public internet with no authentication
        - By opening port 5432 to `0.0.0.0/0`
        - Through a public GitHub Actions runner
        - >-
          Inside a private VPC/VNet with private endpoints and security groups
          restricting access
      answer: 3
      explanation: >-
        Private VPC networking keeps database and internal model traffic off the
        public internet and restricts ingress strictly to authorized service
        identities.
scenario:
  prompt: >
    You are deploying an AI document assistant to production on a major cloud.

    The system has three components:

    1. A FastAPI gateway that streams SSE responses from an external LLM API.

    2. A `pgvector` database storing 2M document chunks.

    3. An asynchronous ingestion worker that chunks PDFs and generates
    embeddings in batches.


    The initial prototype used a serverless function with a 30-second timeout
    for everything, causing dropped streams and failed PDF jobs.

    Propose a clean cloud architecture mapping each component to an appropriate
    compute tier, networking, and scaling signal.
  hints:
    - Separate interactive streaming APIs from long-running batch ingestion.
    - >-
      Consider timeout limits, VPC placement, and concurrency-based vs.
      queue-depth autoscaling.
  answer: >
    1. **FastAPI Streaming Gateway -> Managed Containers (Cloud Run / ECS
    Fargate / Azure Container Apps):** Supports long-lived SSE connections
    without 30s function timeouts, scales on **concurrent requests** rather than
    CPU, and keeps at least `min_instances >= 1` in prod to avoid cold starts.

    2. **pgvector Database -> Managed Postgres (RDS / Cloud SQL / Azure Flexible
    Server) in a private VPC:** Placed in the same region and private subnet as
    the API and workers, with automated backups and security group rules
    allowing ingress only from the app tier.

    3. **PDF Ingestion Worker -> Queue-backed Worker Containers:** API pushes
    jobs to a managed queue (SQS / Pub/Sub / Service Bus); workers pull jobs and
    autoscale on **queue depth**, cleanly handling multi-minute PDF parsing and
    embedding batches with retries and dead-letter queues.
---

## Beginner

**Cloud deployment** is the process of running your AI application on managed cloud infrastructure (such as AWS, GCP, or Azure) instead of a single local machine. Because AI apps combine lightweight web APIs, stateful vector databases, background ingestion workers, and sometimes heavy GPU servers, no single cloud compute type fits every piece.

**Analogy:** Running an AI system in the cloud is like running a delivery business: you do not use a semi-truck to deliver a single envelope, and you do not use a bicycle to haul ten tons of cargo—you match the vehicle to the workload.

```mermaid
flowchart TD
  Client["Users (HTTPS / SSE)"] --> LB["Cloud Load Balancer"]
  LB --> API["Managed Containers (FastAPI Gateway)"]
  API --> DB["Managed Postgres + pgvector (Private VPC)"]
  API --> Queue["Managed Queue (SQS / Pub/Sub)"]
  Queue --> Worker["Batch Ingestion Workers"]
  Worker --> DB
  API --> LLM["External LLM API or Managed GPU Endpoint"]
```

### When to use managed containers vs. serverless vs. VMs
- **Managed containers (Cloud Run, ECS Fargate, Azure Container Apps):** Best default for FastAPI gateways, RAG APIs, and SSE streaming with moderate scaling needs.
- **Serverless functions (Lambda, Cloud Functions):** Good for short, bursty webhooks or lightweight glue code under tight timeout limits.
- **GPU VMs or managed inference endpoints (EC2 G5, Vertex AI, Azure ML):** Required when self-hosting open-weight LLMs or custom embedding models.

## Intermediate

Cloud AI deployments fail most often at the seams: mismatched timeouts, wrong autoscaling signals, and slow cold starts on large artifacts.

### Trade-offs and failure modes
- **Timeout mismatches on streaming:** Load balancers and serverless gateways often enforce 30–60 second idle or total request timeouts. Long agent runs or slow reasoning models will be cut off mid-stream unless you raise idle timeouts or move long jobs to async queues.
- **CPU vs. concurrency autoscaling:** LLM gateways spend 90%+ of request time awaiting network I/O. Scaling on CPU leaves instances overloaded while CPU sits at 15%. Scale on **in-flight request concurrency** for APIs and **queue depth** for ingestion workers.
- **Cold-start weight loading:** Pulling a 10 GB container image and loading model weights into VRAM can take minutes. Keep `min_replicas >= 1` for latency-sensitive endpoints, use slim base images, and cache weights on fast local NVMe or regional artifact registries.
- **Data residency and egress costs:** Calling a vector DB in `us-east-1` from an API in `eu-west-1` adds 80+ ms per query and incurs cross-region transfer fees.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `min_instances` | `1–2` (prod API) | Eliminates cold starts for interactive traffic |
| Max request concurrency | `50–200` per container | Triggers scale-out before async event loops saturate |
| Idle / stream timeout | `120s–300s` | Prevents load balancers from dropping SSE streams |
| Worker scale trigger | Queue depth `> 10` msgs/worker | Matches ingestion throughput to backlog |
| Health check grace period | `30s–180s` | Gives heavy model containers time to load before probes fail |

### Common mistakes
- **Exposing databases or internal model servers to `0.0.0.0/0`:** Always place databases in private subnets with VPC peering or private endpoints.
- **Running heavy PDF parsing inside the web request:** Timeouts and OOM kills on large uploads will take down the API for other users; offload to a queue.
- **Ignoring IAM least privilege:** Giving the web container full admin permissions instead of scoped read/write access to specific buckets and secrets.

## Worked Example

A minimal Infrastructure-as-Code pattern (Terraform-style pseudo-structure) for deploying a FastAPI RAG service on a managed container platform with private networking and runtime secrets:

```hcl
# Example: Managed container service configuration pattern (GCP Cloud Run)
resource "google_cloud_run_v2_service" "rag_api" {
  name     = "rag-api-prod"
  location = "us-central1"

  template {
    timeout = "180s" # Supports long SSE LLM streams

    scaling {
      min_instance_count = 1
      max_instance_count = 20
    }

    vpc_access {
      connector = google_vpc_access_connector.private_net.id
      egress    = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = "us-central1-docker.pkg.dev/my-proj/ai/rag-api@sha256:abc123..."

      resources {
        limits = {
          cpu    = "2"
          memory = "2Gi"
        }
      }

      env {
        name  = "APP_ENV"
        value = "prod"
      }

      env {
        name = "OPENAI_API_KEY"
        value_source {
          secret_key_ref {
            secret  = "openai-api-key"
            version = "latest"
          }
        }
      }
    }
  }
}
```

Notice the three production essentials: an immutable image digest (`@sha256:...`), `min_instance_count = 1` to avoid cold starts, `timeout = "180s"` for streaming responses, private VPC egress to reach `pgvector`, and secret injection from Secret Manager rather than plaintext env vars.
