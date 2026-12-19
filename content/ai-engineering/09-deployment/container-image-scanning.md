---
slug: container-image-scanning
number: 318
title: Container Image Scanning
track: ai-deployment
summary: >-
  Detecting OS and Python CVEs in Docker images before pushing to production
  registries.
prerequisites:
  - docker
  - github-actions
related:
  - dependency-scanning
  - cloud-deployment
  - eval-gates-in-ci
quiz:
  beginner:
    - question: >-
        What does container image scanning check for before an image is
        deployed?
      options:
        - GPU clock speeds on developer laptops
        - Whether the LLM's system prompt is grammatically polite
        - >-
          Known security vulnerabilities (CVEs) in OS packages and installed
          language libraries inside the image layers
        - Database row counts in PostgreSQL
      answer: 2
      explanation: >-
        Scanners like Trivy and Grype inspect the image's OS packages (apt/apk)
        and language manifests (Python wheels/metadata) against vulnerability
        databases.
    - question: >-
        Why do minimal base images like `python:3.12-slim` or distroless images
        reduce CVE counts compared to full OS images?
      options:
        - They automatically patch all Python code
        - They disable Python's standard library
        - They prevent Docker from creating layers
        - >-
          They ship far fewer unnecessary OS tools, compilers, and libraries
          that could contain vulnerabilities
      answer: 3
      explanation: >-
        Smaller base images shrink the attack surface—if `curl`, `gcc`, or
        unused media libraries are not in the final image, their CVEs cannot
        affect your container.
    - question: When should container image scanning run in a CI/CD pipeline?
      options:
        - >-
          Automatically in CI after building the image and before pushing or
          deploying to production, plus periodically in the registry
        - Only once a year manually
        - Only on developer laptops after a breach
        - Inside the production database container
      answer: 0
      explanation: >-
        Scanning in CI blocks vulnerable builds early, and continuous registry
        scanning catches newly disclosed CVEs in already-deployed images.
  intermediate:
    - question: >-
        Your CI build uses `FROM python:3.12-slim` and installs
        `build-essential` and `gcc` to compile a Python C extension, leaving
        them in the final image. How do you cut both image size and OS CVEs?
      options:
        - 'Switch to `FROM ubuntu:latest`'
        - >-
          Use a multi-stage Dockerfile that compiles wheels in a builder stage
          and copies only the virtual environment into a clean runtime stage
        - Disable `pip` SSL verification
        - Run the container with `--privileged`
      answer: 1
      explanation: >-
        Multi-stage builds keep compilers and headers out of the final runtime
        image, dramatically reducing both image size and OS package CVEs.
    - question: >-
        Trivy flags a `HIGH` CVE in a base OS library that has no upstream patch
        yet, and your service does not invoke the vulnerable feature. How should
        you handle it without disabling the entire CI scan?
      options:
        - Delete the GitHub Actions workflow
        - Set `--exit-code 0` permanently for all severities
        - >-
          Document a time-bounded, reviewed exception (e.g., `.trivyignore` or
          VEX) with an expiration or tracking ticket while keeping all other
          `HIGH`/`CRITICAL` gates active
        - Rename the Docker tag to `safe`
      answer: 2
      explanation: >-
        Scoped, expiring, peer-reviewed exceptions let you unblock releases for
        unfixable or unreachable CVEs without blinding your pipeline to new
        vulnerabilities.
    - question: >-
        Why should production deployments reference container images by
        immutable digest (`@sha256:...`) rather than a mutable tag like
        `:latest` or `:v1`?
      options:
        - '`:latest` disables environment variables'
        - Tags cannot be stored in cloud registries
        - Digests compress the image by 50%
        - >-
          A mutable tag can be overwritten after scanning, whereas `@sha256:...`
          guarantees the exact scanned bytes are what runs in production
      answer: 3
      explanation: >-
        Pinning the SHA-256 digest guarantees that the artifact deployed to
        production is byte-for-byte identical to the artifact that passed CI
        scanning.
scenario:
  prompt: >
    Your FastAPI + PyTorch AI service Dockerfile starts from
    `nvidia/cuda:12.4.1-devel-ubuntu22.04`, installs `gcc`, `git`, and Python
    packages, and pushes `:latest` to your cloud registry without scanning.

    A security audit finds 140+ `HIGH`/`CRITICAL` OS CVEs in the running
    container, and two weeks later a newly disclosed CVE affects a base image
    already sitting in production.


    Recommend concrete Dockerfile, CI scanning, and registry monitoring changes
    to fix this.
  hints:
    - >-
      Compare `-devel` vs `-runtime` / multi-stage builds, and immutable
      `@sha256:` digests.
    - >-
      Combine pre-deploy CI scanning (e.g. Trivy/Grype) with ongoing registry
      scanning.
  answer: >
    1. **Slim down the runtime image with multi-stage builds:** Use the `-devel`
    image only in the `builder` stage to compile extensions, then copy the built
    `.venv` and app code into a minimal `-runtime` (or `python:3.12-slim`) final
    stage without `gcc` or `git`.

    2. **Add a CI image scan gate:** Build the image in GitHub Actions and run
    **Trivy** (`trivy image --exit-code 1 --severity CRITICAL,HIGH`) or
    **Grype** before pushing to the production registry.

    3. **Pin digests and scan continuously:** Deploy using the immutable
    `@sha256:...` digest returned by the build, and enable scheduled/continuous
    registry scanning so newly disclosed CVEs in already-deployed images trigger
    alerts.
---

## Beginner

**Container image scanning** inspects every layer of a built Docker/OCI image for known security vulnerabilities (CVEs) in both operating-system packages (like `openssl` or `glibc`) and application packages (like Python wheels) before the image is deployed.

**Analogy:** Container image scanning is like airport baggage screening before a flight—even if you packed your own code carefully, the scanner checks the entire suitcase (the base OS image and every installed library) for dangerous items before allowing it on board.

```mermaid
flowchart LR
  Build["docker build (Multi-stage)"] --> Scan["Scanner (Trivy / Grype)"]
  Scan -- "0 CRITICAL/HIGH CVEs" --> Push["Push + Deploy @sha256 Digest"]
  Scan -- "Unpatched CRITICAL/HIGH" --> Block["Fail CI Build"]
  Push --> Reg["Registry Continuous Re-scan"]
```

### When to use container image scanning
- **Every production container build:** Gate CI pushes on `HIGH` and `CRITICAL` CVEs with available fixes.
- **Third-party base images:** Always scan upstream Python, Node, or CUDA base images—they often carry dozens of OS CVEs out of the box.

### When image scanning alone is not enough
- **Application logic and prompt security:** Image scanners catch known package CVEs, not prompt injection, leaked API keys, or misconfigured IAM roles. Pair image scanning with dependency scanning, secret scanning, and runtime guardrails.

## Intermediate

AI containers are uniquely heavy—often bundling CUDA runtimes, C++ extensions, and hundreds of Python ML packages—which makes image hygiene and noise management essential.

### Trade-offs and failure modes
- **Bloated `-devel` images vs. multi-stage builds:** Using a full CUDA `-devel` or Ubuntu image in production ships compilers, headers, and shells that inflate image size to 8+ GB and add hundreds of OS CVEs. Compile dependencies in a `builder` stage and copy only the virtual environment into a minimal `runtime` or `slim` stage.
- **Alert fatigue from unfixable CVEs:** Scanners often report `HIGH` CVEs in core OS libraries where the Linux distro has not released a patch yet. Failing CI on unfixable CVEs blocks every deploy. Use `--ignore-unfixed` selectively or maintain a reviewed, expiring exception list (`.trivyignore` / VEX) while prioritizing fixable CVEs.
- **Stale images in production:** An image that had zero CVEs on Monday can have a `CRITICAL` CVE on Friday when a new vulnerability is published. Enable continuous scanning in your container registry (ECR, Artifact Registry, ACR, GHCR) or scheduled nightly CI scans.
- **Tag mutability:** Scanning `my-app:v1` means nothing if someone overwrites `:v1` later. Always push and deploy by immutable `@sha256:...` digest.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Severity gate | `HIGH,CRITICAL` | Blocks serious risks without stalling on `LOW` noise |
| `--ignore-unfixed` (Trivy) | `true` for PRs (optional), `false` for audit | Prevents unpatchable OS CVEs from blocking urgent fixes |
| Base image refresh | Weekly rebuilds (Dependabot/Renovate) | Pulls upstream OS security patches automatically |
| Registry rescan | Continuous / daily | Detects newly disclosed CVEs in deployed images |

### Common mistakes
- **Scanning only `Dockerfile` syntax without scanning the built image:** You must scan the actual built artifact (`trivy image ...`) to catch OS packages and transitive wheels.
- **Running containers as `root`:** Even with zero known CVEs today, running as a non-root `USER` limits blast radius if an unknown zero-day is exploited.
- **Baking secrets into build layers:** Scanners like Trivy also detect hardcoded secrets left in image layers.

## Worked Example

A multi-stage `Dockerfile` paired with a GitHub Actions Trivy scan gate:

```dockerfile
# Stage 1: Builder (has compilers, never shipped to prod)
FROM python:3.12-slim AS builder
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# Stage 2: Minimal runtime
FROM python:3.12-slim
RUN useradd --create-home appuser
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY src/ ./src/
ENV PATH="/app/.venv/bin:$PATH"
USER appuser
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

And the corresponding GitHub Actions step using `aquasecurity/trivy-action` to fail the build on fixable `CRITICAL` or `HIGH` CVEs:

```yaml
      - name: Build container image
        run: docker build -t rag-api:${{ github.sha }} .

      - name: Scan image with Trivy
        uses: aquasecurity/trivy-action@0.28.0
        with:
          image-ref: rag-api:${{ github.sha }}
          format: table
          exit-code: "1"
          ignore-unfixed: true
          severity: CRITICAL,HIGH
```

If a base image or Python package introduces a fixable `HIGH` or `CRITICAL` vulnerability, Trivy exits with code `1` and blocks the image from reaching the registry.
