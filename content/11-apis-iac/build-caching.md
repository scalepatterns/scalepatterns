---
slug: build-caching
number: 107
title: Build Caching
track: apis-iac
summary: >-
  Build caching reuses unchanged dependency or compilation layers to speed CI
  pipelines.
prerequisites:
  - ci-cd
  - docker
related:
  - dependency-hell
  - horizontal-scaling
  - cost-optimization
quiz:
  beginner:
    - question: Why does ordering instructions in a Dockerfile matter for build caching?
      options:
        - >-
          Once a layer changes (such as `COPY . .`), every subsequent layer's
          cache is invalidated
        - Docker executes instructions in alphabetical order
        - Docker only caches the last line of a Dockerfile
        - Ordering only affects container runtime memory
      answer: 0
      explanation: >-
        Putting stable dependency installation (`COPY package*.json .` + `npm
        ci`) before `COPY . .` lets Docker reuse the dependency layer on every
        code-only commit.
    - question: What should a CI dependency cache key include?
      options:
        - The current timestamp down to the millisecond
        - >-
          The OS/architecture and a hash of the lockfile (e.g.,
          `package-lock.json` or `go.sum`)
        - The developer's username
        - A random UUID on every run
      answer: 1
      explanation: >-
        Keying on OS/arch + lockfile hash ensures a cache hit whenever
        dependencies haven't changed and an automatic miss whenever the lockfile
        updates.
    - question: What is a Docker BuildKit cache mount (`--mount=type=cache`)?
      options:
        - A way to mount production databases during build
        - A way to disable TLS during `docker build`
        - >-
          A persistent build-time directory for package manager caches (pip,
          npm, cargo, apt) that speeds up installs without bloating the final
          image
        - A Kubernetes PersistentVolumeClaim
      answer: 2
      explanation: >-
        Cache mounts persist package downloads across builds on the builder
        without baking temporary cache files into the final runtime image layer.
  intermediate:
    - question: >-
        Why can sharing a CI cache between untrusted pull requests (from forks)
        and `main` branch builds be a security risk?
      options:
        - Caches slow down `main` builds
        - Caches delete Git tags
        - Forks cannot run Docker
        - >-
          A malicious PR could poison a writable cache (e.g., replacing a
          compiled binary or dependency) that later runs in a privileged `main`
          release build
      answer: 3
      explanation: >-
        Cache poisoning is a real supply-chain risk; CI systems isolate caches
        by branch/PR scope so untrusted PRs can read `main`'s cache but never
        overwrite it.
    - question: What is 'cache thrashing' in ephemeral CI runners?
      options:
        - >-
          When a cache key changes on every build (or is too large to
          upload/download), spending more time transferring cache archives than
          rebuilding from scratch
        - When caches are compressed too tightly
        - When Docker uses too many CPU cores
        - When unit tests run in parallel
      answer: 0
      explanation: >-
        Downloading and extracting a 4 GB cache over the network on every
        ephemeral runner can be slower than a 30-second clean install—measure
        net build time!
    - question: >-
        How does remote build caching (e.g., Bazel, Turborepo, or BuildKit
        `type=registry`) help distributed CI?
      options:
        - It eliminates the need for version control
        - >-
          It shares compiled artifacts and image layers across all ephemeral
          runners and developer machines using content-addressed hashes
        - It runs all tests on a single laptop
        - It disables incremental compilation
      answer: 1
      explanation: >-
        Content-addressed remote caching lets any CI runner or engineer reuse
        exact build outputs computed elsewhere when inputs match.
scenario:
  prompt: >
    Your team's CI pipeline takes 14 minutes per PR because:

    1. The `Dockerfile` runs `COPY . .` before `RUN npm ci`, busting the
    dependency layer on every single commit.

    2. The CI job uploads a 3.5 GB `node_modules` + `.next` cache keyed by
    `github.sha`, so every commit misses the exact key and re-uploads 3.5 GB.


    Diagnose both problems and rewrite the caching strategy to cut build times
    dramatically.
  hints:
    - Fix the `Dockerfile` layer order and add a BuildKit cache mount.
    - 'Fix the CI cache key to hash the lockfile, and separate read/write scopes.'
  answer: >
    1. **Fix Dockerfile layer ordering + BuildKit cache mount:** Copy
    `package.json` and `package-lock.json` first, run `npm ci` with
    `--mount=type=cache,target=/root/.npm`, and only then `COPY . .` and run
    `npm run build`. Now code edits reuse the dependency layer and npm downloads
    stay cached on the builder.

    2. **Fix the CI cache key:** Replace `github.sha` (which changes every
    commit) with `${{ runner.os }}-node-${{ hashFiles('**/package-lock.json')
    }}` so unchanged lockfiles get exact hits.

    3. **Avoid caching huge `node_modules` over slow networks if Docker registry
    layer caching (`cache-from`/`cache-to: type=gha` or `type=registry`) already
    covers it**, and ensure PRs can read `main` caches without writing to
    `main`'s cache scope (preventing cache poisoning).
---

## Beginner

**Build caching** reuses unchanged files, downloaded packages, compilation outputs, and Docker image layers from previous builds so CI pipelines do not redo identical work on every commit.

**Analogy:** When you bake a cake and decide to change only the frosting, you do not throw away the baked cake layers and start over from flour and eggs—you reuse the unchanged base layers.

```mermaid
flowchart TD
  Lock["1. COPY package-lock.json"] --> Install["2. RUN npm ci (cached unless lockfile changes)"]
  Install --> Source["3. COPY . . (changes on every commit)"]
  Source --> Compile["4. RUN npm run build"]
```

### Three common layers of build caching
- **Package manager cache:** `~/.npm`, `~/.cache/pip`, `~/.cargo`, and Go module caches store downloaded archives so you do not re-fetch from registries on every run.
- **Docker layer cache:** Reusing unchanged `Dockerfile` steps and BuildKit `--mount=type=cache` directories avoids reinstalling dependencies when only application source files change.
- **Incremental build/task cache:** Tools like Bazel, Nx, Turborepo, or Gradle cache compiled outputs and test results by input hash.

### When build caching matters most
- **High-frequency PR pipelines:** Shaving 10 minutes off every pull request keeps developer feedback loops fast and cuts CI runner compute costs.

## Intermediate

Build caching trades **storage and network transfer** for **compute time**. Poorly designed caches can actually make CI *slower* or introduce **stale/poisoned artifacts**.

### Trade-offs and failure modes
- **Cache transfer overhead vs. rebuild time:** Uploading and downloading a 3 GB cache archive on ephemeral CI runners can take 90 seconds—longer than re-running a 45-second build.
- **Cache poisoning (security):** If an untrusted PR from a fork can write to the `main` cache key, an attacker can inject malicious code into the next release build. Scope caches strictly by branch/trust boundary.
- **Non-deterministic builds:** If a build step embeds timestamps, random IDs, or host paths, content hashes never match and remote caches miss constantly.
- **Stale cache corruption:** Caching mutable directories without tying the key to compiler version, OS/arch, and lockfile hash causes mysterious "works locally, fails in CI" bugs.

### Caching levers & typical choices

| Layer | Cache key inputs | Recommended backend |
| --- | --- | --- |
| CI dependencies | `OS + arch + runtime + hash(lockfile)` | CI cache (`actions/cache`) |
| Docker builds | Content-addressed layer digests | BuildKit `type=registry` or `type=gha` |
| Monorepo tasks | Input files + env vars + tool version | Turborepo / Nx / Bazel remote cache |

### Common mistakes
- **Keying cache on `git commit SHA`:** Guarantees a 0% exact-hit rate. Always hash the lockfile or source inputs.
- **Putting `COPY . .` at the top of a `Dockerfile`:** Invalidates dependency installation on every README edit.
- **Keeping `.git` or build secrets inside Docker build context:** Add `.dockerignore` to exclude `.git`, `node_modules`, and `.env` so context uploads stay tiny and cacheable.

## Worked Example

Below is a GitHub Actions workflow using a lockfile-hashed cache key alongside a `Dockerfile` using layer ordering and a BuildKit cache mount.

### Optimized `Dockerfile`

```dockerfile
# syntax=docker/dockerfile:1.7
FROM node:20-slim AS builder
WORKDIR /app

# 1. Copy only dependency manifests first
COPY package.json package-lock.json ./

# 2. Install deps with a persistent BuildKit cache mount (not baked into image)
RUN --mount=type=cache,target=/root/.npm \
    npm ci --prefer-offline

# 3. Copy application source last so code edits keep layer 2 cached
COPY . .
RUN npm run build
```

### CI workflow with lockfile key + BuildKit registry/GHA cache

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3

      - name: Cache npm for unit tests
        uses: actions/cache@v4
        with:
          path: ~/.npm
          key: ${{ runner.os }}-npm-${{ hashFiles('**/package-lock.json') }}
          restore-keys: |
            ${{ runner.os }}-npm-

      - name: Build Docker image with BuildKit layer cache
        uses: docker/build-push-action@v6
        with:
          context: .
          push: false
          cache-from: type=gha
          cache-to: type=gha,mode=max
```
