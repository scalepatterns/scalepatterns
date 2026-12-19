---
slug: uv-package-manager
number: 120
title: uv
track: ai-python-dev
summary: >-
  Fast Rust-based Python package and virtual environment manager replacing pip,
  venv, and pip-tools.
prerequisites: []
related:
  - ruff-linter
  - mypy-type-checking
  - docker-compose
quiz:
  beginner:
    - question: What is the role of uv.lock in a Python project managed by uv?
      options:
        - It stores your secret API keys encrypted on disk
        - It disables Python virtual environments
        - >-
          It records exact resolved package versions and hashes so every
          developer and CI run installs identical dependencies
        - It compiles Python source code into C binaries
      answer: 2
      explanation: >-
        uv.lock is a cross-platform lockfile capturing exact versions and hashes
        of direct and transitive dependencies for reproducible builds.
    - question: >-
        Which command adds a new runtime dependency like httpx to pyproject.toml
        and updates the lockfile?
      options:
        - uv install httpx --global
        - uv init httpx
        - uv venv httpx
        - uv add httpx
      answer: 3
      explanation: >-
        uv add httpx updates pyproject.toml, resolves dependencies into uv.lock,
        and syncs the project virtual environment in one step.
    - question: >-
        Why do Python projects use virtual environments (.venv) instead of
        installing everything globally?
      options:
        - >-
          They isolate each project's dependencies so conflicting package
          versions across projects do not break each other
        - Virtual environments make Python syntax optional
        - Global Python installations cannot import standard library modules
        - Virtual environments automatically push code to GitHub
      answer: 0
      explanation: >-
        Isolating dependencies per project prevents Project A (needing pydantic
        v2) from breaking Project B (needing an older version).
  intermediate:
    - question: 'In CI or Docker builds, what does uv sync --frozen --no-dev accomplish?'
      options:
        - It upgrades every package to the latest version on PyPI
        - >-
          It installs exact versions from uv.lock without modifying the lockfile
          and excludes development-only dependencies
        - It deletes pyproject.toml after installation
        - It runs pytest automatically
      answer: 1
      explanation: >-
        --frozen ensures CI fails if uv.lock is out of sync with pyproject.toml,
        and --no-dev keeps test/lint tools out of production images.
    - question: How does uv run pytest differ from activating .venv and running pytest?
      options:
        - uv run skips the virtual environment and uses system Python
        - uv run only works on Linux
        - >-
          uv run ensures the project environment is synced and executes the
          command inside it without manual shell activation
        - uv run ignores pyproject.toml
      answer: 2
      explanation: >-
        uv run automatically resolves and uses the project's .venv, reducing
        "wrong interpreter" mistakes across terminals and CI scripts.
    - question: Why should uv.lock be committed to Git for applications and services?
      options:
        - So GitHub Actions can skip running tests
        - To prevent ruff from linting tests
        - Because Python refuses to import packages without uv.lock at runtime
        - >-
          So local dev, staging, and production all install the exact same
          transitive dependency tree
      answer: 3
      explanation: >-
        Without a committed lockfile, a transitive dependency release on PyPI
        can silently break production builds even when pyproject.toml did not
        change.
scenario:
  prompt: |
    Your team's FastAPI service uses a hand-maintained `requirements.txt` with
    unpinned packages (`fastapi`, `openai`, `httpx`). On Monday morning, a
    production Docker build fails because a transitive dependency released a
    breaking change overnight, while local laptops still work with cached
    older versions.

    How would you migrate this workflow to `uv` for fast, reproducible builds?
  hints:
    - >-
      Consider declaring direct dependencies in `pyproject.toml`, generating
      `uv.lock`, and locking CI/Docker installs.
    - >-
      Think about separating dev tools (`pytest`, `ruff`, `mypy`) from runtime
      dependencies.
  answer: |
    1. **Initialize and declare dependencies:** Run `uv init` (or configure
       `pyproject.toml`) and add runtime packages with `uv add fastapi openai
       httpx` and dev tools with `uv add --dev pytest ruff mypy`.
    2. **Commit `uv.lock`:** Check `pyproject.toml` and `uv.lock` into Git so
       all developers and CI share the exact resolved transitive versions.
    3. **Enforce frozen installs in CI and Docker:** Use `uv sync --frozen` in
       CI tests and `uv sync --frozen --no-dev` in the production Dockerfile so
       builds never silently resolve newer unverified versions.
    4. **Run commands via `uv run`:** Standardize scripts on `uv run pytest`,
       `uv run ruff check`, and `uv run mypy` so everyone uses the synced `.venv`.
---

## Beginner

**`uv`** is a fast Python package and project manager written in Rust. It replaces separate tools like `pip`, `venv`, `pip-tools`, and `pyenv` with one cohesive CLI that manages Python versions, virtual environments, `pyproject.toml` dependencies, and reproducible `uv.lock` lockfiles.

**Analogy:** Think of `uv.lock` as a precise recipe with exact ingredient weights and brands, while `pyproject.toml` is the menu description. Everyone cooking from the lockfile gets the exact same dish, every time.

```mermaid
flowchart LR
  Add["uv add fastapi"] --> Pyproj["Updates pyproject.toml"]
  Pyproj --> Lock["Resolves uv.lock"]
  Lock --> Venv["Syncs .venv"]
  Venv --> Run["uv run uvicorn app:app"]
```

### When to use uv
- **New and existing Python services:** Managing runtime and `--dev` dependencies cleanly in `pyproject.toml` and `uv.lock`.
- **CI/CD and Docker builds:** Installing locked dependencies quickly with `uv sync --frozen`.
- **Managing Python versions:** Installing and pinning a project's Python interpreter with `uv python install 3.12` and `.python-version`.

### When not to worry about uv
- **Zero-dependency standard-library scripts:** A single `.py` file using only `os` and `json` runs directly with `python script.py` (though `uv run` also supports inline script metadata).

## Intermediate

`uv` separates **abstract requirements** (`pyproject.toml`, e.g., `httpx>=0.27`) from **concrete resolution** (`uv.lock`, exact versions and SHA hashes across platforms). This prevents "works on my machine" drift caused by transitive PyPI releases.

### Trade-offs and failure modes
- **Forgetting to commit `uv.lock`:** Without `uv.lock` in Git, CI resolves fresh packages on every run, reintroducing non-deterministic builds.
- **Mixing `pip install` into a `uv`-managed `.venv`:** Manually running `pip install` bypasses `pyproject.toml` and `uv.lock`; the next `uv sync` will remove untracked packages.
- **Installing dev tools in production containers:** Including `pytest`, `mypy`, and `ruff` in production Docker images bloats image size; use `--no-dev`.

### Key uv commands

| Command | Typical usage | Purpose |
| --- | --- | --- |
| `uv init` | New project setup | Creates `pyproject.toml` and `.python-version` |
| `uv add <pkg>` | Runtime dependency | Updates `pyproject.toml`, `uv.lock`, and `.venv` |
| `uv add --dev <pkg>` | Test/lint tool (`pytest`, `ruff`) | Places package in `[dependency-groups] dev` |
| `uv sync --frozen` | CI / Docker | Installs exact `uv.lock` versions; fails if stale |
| `uv run <cmd>` | Running scripts or tests | Executes inside the synced `.venv` |

### Common mistakes
- **Committing `.venv/` to Git:** Virtual environments contain platform-specific binaries and absolute paths; always keep `.venv/` in `.gitignore`.
- **Running `uv sync` without `--frozen` in CI:** Allowing CI to silently regenerate `uv.lock` masks missing lockfile updates in pull requests.
- **Pinning overly narrow `==` bounds in `pyproject.toml`:** Let `uv.lock` hold exact pins while keeping `pyproject.toml` ranges reasonable so upgrades stay manageable.

## Worked Example

A typical project setup and Docker-ready workflow using `uv`:

```bash
# 1. Create project and pin Python 3.12
uv init rag-service
cd rag-service
uv python pin 3.12

# 2. Add runtime and development dependencies
uv add fastapi httpx pydantic
uv add --dev pytest ruff mypy

# 3. Run tools inside the managed virtual environment
uv run pytest
uv run ruff check .
uv run mypy src/

# 4. Production / CI reproducible install (no dev dependencies)
uv sync --frozen --no-dev
```
