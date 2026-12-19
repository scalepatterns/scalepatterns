---
slug: docker
number: 7
title: Docker
track: traffic
summary: >-
  Docker packages an application and its dependencies in a portable, layered
  container image.
prerequisites: []
related:
  - kubernetes
  - ci-cd
  - build-caching
quiz:
  beginner:
    - question: >-
        What is the main advantage of packaging an application in a Docker
        container?
      options:
        - >-
          It bundles the app and its exact dependencies so it runs consistently
          across laptops, CI, and production
        - It eliminates the need for an operating system kernel
        - It automatically scales the database
        - It replaces HTTPS encryption
      answer: 0
      explanation: >-
        Containers isolate the application's filesystem and runtime
        dependencies, eliminating 'works on my machine' discrepancies.
    - question: How does a container differ from a traditional virtual machine (VM)?
      options:
        - A VM starts in milliseconds while a container takes minutes
        - >-
          A container shares the host OS kernel using namespaces and cgroups,
          whereas a VM runs a full guest OS
        - A container requires a separate hypervisor for each process
        - VMs cannot run Linux
      answer: 1
      explanation: >-
        Because containers share the host kernel, they start in milliseconds and
        use far less memory and disk overhead than full VMs.
    - question: What is the purpose of a .dockerignore file?
      options:
        - To prevent Docker from caching layers
        - To list open firewall ports
        - >-
          To exclude files like node_modules, .git, and local .env secrets from
          the build context
        - To automatically push images to a registry
      answer: 2
      explanation: >-
        Excluding large or sensitive directories speeds up context transfer and
        prevents accidentally baking secrets or local build artifacts into the
        image.
  intermediate:
    - question: >-
        Why should you copy package.json and package-lock.json and run npm ci
        BEFORE copying the rest of your source code in a Dockerfile?
      options:
        - Docker fails if source files are copied before package.json
        - It automatically runs unit tests
        - It reduces the final container's RAM usage at runtime
        - >-
          It lets Docker reuse the cached dependency layer whenever only
          application source files change
      answer: 3
      explanation: >-
        Docker invalidates layer cache from the first modified instruction
        onward; placing dependency installation before source code avoids
        reinstalling dependencies on every code edit.
    - question: What is the primary benefit of a multi-stage Dockerfile?
      options:
        - >-
          It separates build tools and compilers from the final runtime image,
          shrinking image size and attack surface
        - It runs multiple containers inside one process
        - It disables rootless execution
        - It bypasses container registries
      answer: 0
      explanation: >-
        Multi-stage builds compile in a full SDK stage and copy only the
        compiled binary or dist folder into a minimal runtime image (e.g.,
        alpine or distroless).
    - question: >-
        Why is running a container process as the default root user (UID 0)
        discouraged in production?
      options:
        - Root users cannot bind to ports above 1024
        - >-
          If an attacker escapes or exploits the app, running as non-root limits
          their privileges inside the container and on mounted volumes
        - Docker refuses to start containers with UID 0
        - Non-root containers use half as much CPU
      answer: 1
      explanation: >-
        Running as a dedicated non-root user follows least privilege and reduces
        the blast radius of container-level vulnerabilities.
scenario:
  prompt: >
    Your team's Node.js Docker image is 1.4 GB, takes 6 minutes to rebuild on
    every single-line code change, and runs as `root` in production.

    Looking at the `Dockerfile`, you see:

    - `FROM node:20`

    - `COPY . .`

    - `RUN npm install`

    - `CMD ["node", "dist/server.js"]`


    Identify four improvements you would make to this Dockerfile and explain why
    each helps.
  hints:
    - Check the order of COPY . . vs package.json.
    - 'Consider multi-stage builds, .dockerignore, and non-root users.'
  answer: >
    1. **Reorder `COPY` for layer caching:** Copy `package*.json` and run `npm
    ci` *before* `COPY . .` so editing application code does not invalidate the
    dependency cache.

    2. **Use a multi-stage build + slim/distroless runtime:** Build TypeScript
    in a builder stage, then copy only `dist/` and production `node_modules`
    into `node:20-slim` (or distroless), cutting image size dramatically.

    3. **Add `.dockerignore`:** Exclude `node_modules`, `.git`, tests, and
    `.env` files so the build context is small and secrets cannot leak into
    layers.

    4. **Run as a non-root user:** Add `USER node` (or a dedicated UID) so the
    process does not run as `root` in production.
---

## Beginner

**Docker** packages an application together with its runtime, libraries, and system dependencies into a standardized, immutable **container image**. Under the hood on Linux, containers isolate processes using kernel **namespaces** (separate views of processes, network, and files) and **cgroups** (CPU and memory limits) without needing a separate guest OS per app. Any machine running a container runtime can execute that image identically.

**Analogy:** A standardized shipping container: cranes, ships, and trucks do not care what is inside the box—every container has the exact same dimensions and latches, so it moves seamlessly from factory to port to warehouse.

```mermaid
flowchart TD
  DF["Dockerfile"] --> L1["Layer 1: Base OS + Node Runtime"]
  L1 --> L2["Layer 2: Dependencies (Cached)"]
  L2 --> L3["Layer 3: Compiled App Code"]
  L3 --> Img["Immutable Image"]
  Img --> C1["Container Instance 1"]
  Img --> C2["Container Instance 2"]
```

Using a `.dockerignore` file excludes local folders like `node_modules`, `.git`, and `.env` from the build context so builds stay fast and secrets never leak into image layers.

### When to use containers
- **Consistent environments:** Eliminate differences between macOS laptops, CI runners, and Linux production servers.
- **Fast scaling and orchestration:** Containers start in seconds and pack densely onto shared hosts via Kubernetes or ECS.

### When containers add unnecessary friction
- **Simple serverless functions or static sites:** If a platform already handles packaging and runtime (e.g., static CDN hosting), maintaining Dockerfiles adds extra boilerplate.

## Intermediate

Docker images are built as stacks of **read-only filesystem layers**. Understanding layer caching, multi-stage builds, and runtime signals is essential for fast, secure production containers.

### Trade-offs and failure modes
- **Layer ordering and cache invalidation:** Each `RUN`, `COPY`, or `ADD` instruction creates a layer. If an early layer changes, every subsequent layer must rebuild. Always order instructions from **least-frequently changed** (base OS, system packages, language lockfiles) to **most-frequently changed** (app source code).
- **Image size vs. debuggability:** `distroless` or `alpine` images shrink pull times and CVE counts, but lack shells (`sh`/`bash`) for live debugging—use ephemeral debug containers when needed.
- **PID 1 and signal handling:** Running `CMD npm start` often spawns `npm` as PID 1, which may swallow `SIGTERM` during shutdown instead of forwarding it to Node.js. Use exec-form `CMD ["node", "server.js"]` so the app receives `SIGTERM` cleanly.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Base image | `node:20-slim` or `distroless` | Minimizes CVEs and image pull latency |
| Dependency install | `npm ci --omit=dev` | Reproducible installs without devDependencies |
| Runtime user | `USER 1001` (non-root) | Enforces least privilege at runtime |
| `.dockerignore` | `.git`, `node_modules`, `.env` | Shrinks build context and prevents secret leaks |

### Common mistakes
- **Baking secrets into `ENV` or `ARG`:** Even if a later `RUN` deletes a secret file, it remains visible in earlier image layers (`docker history`). Pass secrets at runtime.
- **Using `FROM node:latest`:** Floating base tags break reproducibility when a new major version releases. Pin to a specific version or digest.
- **Running `apt-get update` and `apt-get install` in separate `RUN` lines:** Caching `apt-get update` separately causes stale package index errors later; always combine them and clean `/var/lib/apt/lists/*` in one layer.

## Worked Example

Here is a production-ready, multi-stage `Dockerfile` ordered for optimal layer caching, minimal size, clean `SIGTERM` handling, and non-root execution:

```dockerfile
# ---- Stage 1: Build ----
FROM node:20-slim AS builder
WORKDIR /app

# 1. Copy only lockfiles first so dependency layer stays cached on code edits
COPY package.json package-lock.json ./
RUN npm ci

# 2. Copy source and compile
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# 3. Prune devDependencies for production
RUN npm prune --omit=dev

# ---- Stage 2: Minimal Runtime ----
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Copy only production dependencies and compiled output from builder
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

# Drop root privileges
USER node
EXPOSE 3000

# Use exec form so Node.js is PID 1 and receives SIGTERM directly
CMD ["node", "dist/server.js"]
```

Pair this with a `.dockerignore` containing `node_modules`, `.git`, `dist`, and `.env*` so local files never bloat the build context or leak into layers.
