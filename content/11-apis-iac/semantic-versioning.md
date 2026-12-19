---
slug: semantic-versioning
number: 103
title: Semantic Versioning
track: apis-iac
summary: >-
  Semantic Versioning uses MAJOR.MINOR.PATCH for incompatible changes,
  backward-compatible features, and bug fixes.
prerequisites: []
related:
  - api-versioning
  - dependency-hell
  - ci-cd
quiz:
  beginner:
    - question: >-
        In Semantic Versioning (MAJOR.MINOR.PATCH), when should you increment
        the MAJOR number?
      options:
        - When you make incompatible (breaking) changes to the public API
        - When you fix a typo in documentation
        - When you add a backward-compatible feature
        - Every Friday automatically
      answer: 0
      explanation: >-
        Incrementing MAJOR (e.g., 1.4.2 -> 2.0.0) signals to consumers that
        upgrading may require code changes because public behavior or signatures
        changed incompatibly.
    - question: >-
        When you add a new backward-compatible function or optional parameter,
        which version segment should increment?
      options:
        - MAJOR
        - MINOR (and reset PATCH to 0)
        - PATCH
        - None; keep the same version number
      answer: 1
      explanation: >-
        MINOR increments (e.g., 1.4.2 -> 1.5.0) indicate new backward-compatible
        functionality, resetting PATCH to 0.
    - question: 'What does a PATCH increment (e.g., 1.4.2 -> 1.4.3) represent?'
      options:
        - A breaking database schema rewrite
        - A pre-release alpha build
        - Backward-compatible bug fixes or security patches with no new features
        - Dropping support for an operating system
      answer: 2
      explanation: >-
        PATCH releases fix bugs or vulnerabilities in a backward-compatible way
        without adding new public features.
  intermediate:
    - question: 'Why do `0.y.z` versions (e.g., `0.4.1`) behave differently under SemVer?'
      options:
        - They are forbidden in npm and Cargo
        - Pre-release tags are not allowed on 0.y.z
        - PATCH increments are treated as MAJOR
        - >-
          Initial development `0.y.z` makes no stability guarantees; anything
          may break at any time, and package managers often treat `^0.4.1` as
          `<0.5.0`
      answer: 3
      explanation: >-
        In SemVer, `0.y.z` signals unstable initial development; npm/Cargo caret
        ranges treat minor bumps in `0.x` as potentially breaking.
    - question: 'In npm/semver ranges, what does `^1.2.3` allow?'
      options:
        - >-
          Any version `>=1.2.3` and `<2.0.0` (compatible MINOR and PATCH
          updates)
        - Only exact version 1.2.3
        - Any version `>=1.2.3` including `2.0.0` and `3.0.0`
        - Only PATCH updates `>=1.2.3` and `<1.3.0`
      answer: 0
      explanation: >-
        Caret (`^`) allows updates that do not change the leftmost non-zero
        digit (`>=1.2.3 <2.0.0`), while tilde (`~1.2.3`) restricts to `<1.3.0`.
    - question: >-
        What is Hyrum's Law, and how does it challenge strict Semantic
        Versioning?
      options:
        - All bugs are shallow with enough eyeballs
        - >-
          With enough users, any observable behavior—even an unintended bug or
          timing quirk—will be depended on by someone, making 'non-breaking'
          fixes occasionally break callers
        - Code complexity doubles every 18 months
        - Version numbers must always be prime
      answer: 1
      explanation: >-
        Even a well-intentioned PATCH fix (like fixing an edge-case error
        message or sort order) can break consumers who accidentally relied on
        the buggy behavior.
scenario:
  prompt: >
    You maintain an internal SDK currently at `v2.4.1` used by 15 microservices.

    Your upcoming release includes three changes:

    1. A bug fix for a retry memory leak.

    2. A new optional `timeoutMs` parameter on `client.fetch()`.

    3. Removing the deprecated `client.getLegacyUser()` method.


    Determine the exact next SemVer version, explain why, and describe how you
    would communicate and ship it safely.
  hints:
    - Check which of the three changes is breaking.
    - >-
      Remember that removing a public method requires a MAJOR bump even if it
      was marked deprecated.
  answer: >
    - **Next version:** `v3.0.0` (MAJOR bump, resetting MINOR and PATCH to `0`).

    - **Why:** Even though items 1 and 2 are PATCH and MINOR changes
    respectively, item 3 removes a public method (`getLegacyUser()`), which is a
    breaking change for any caller still invoking it. Under SemVer, the
    highest-impact change dictates the bump.


    **Safe shipping plan**

    1. **Consider shipping `v2.4.2` or `v2.5.0` first** with the memory-leak fix
    and `timeoutMs` so teams get the urgent fix immediately without being
    blocked by the breaking upgrade.

    2. **Release `v3.0.0`** with a clear `CHANGELOG.md` listing the breaking
    removal and a copy-paste migration snippet.

    3. **Verify dependents** via lockfiles/code search across the 15 services
    before deleting `getLegacyUser()`, or run a pre-release (`v3.0.0-rc.1`) for
    early adopters.
---

## Beginner

**Semantic Versioning (SemVer)** is a universal numbering convention—`MAJOR.MINOR.PATCH` (for example, `2.4.1`)—that communicates the risk and compatibility of a software release at a glance.

- **MAJOR (`2.x.x` -> `3.0.0`):** Incompatible (breaking) changes to the public API.
- **MINOR (`x.4.x` -> `2.5.0`):** New features added in a backward-compatible way.
- **PATCH (`x.x.1` -> `2.4.2`):** Backward-compatible bug fixes or security patches.

**Analogy:** Think of editions of a textbook. A **PATCH** fixes typos on page 12. A **MINOR** adds a new bonus chapter at the end without changing existing page numbers. A **MAJOR** reorganizes every chapter so old page references no longer match.

```mermaid
flowchart LR
  Start["Current: v2.4.1"] --> Q1{"Breaks public API?"}
  Q1 -- "Yes" --> Major["Bump MAJOR: v3.0.0"]
  Q1 -- "No" --> Q2{"Adds new feature?"}
  Q2 -- "Yes" --> Minor["Bump MINOR: v2.5.0"]
  Q2 -- "No" --> Patch["Bump PATCH: v2.4.2"]
```

### Pre-release and build metadata
- **Pre-release (`3.0.0-rc.1`, `3.0.0-alpha.2`):** Signals unstable preview releases that have lower precedence than `3.0.0`.
- **Never mutate a published version:** Once `2.4.1` is tagged and published, never overwrite it; publish `2.4.2` instead.

## Intermediate

SemVer is a **social contract** between library authors and consumers. Automated dependency tools (`npm`, `pip`, `cargo`, `go`) rely on authors honoring SemVer accurately; a single accidental breaking change in a PATCH release can break thousands of downstream CI pipelines.

### Trade-offs and failure modes
- **Accidental breaking changes in PATCH/MINOR:** Changing a dependency's minimum runtime version (e.g., dropping Node 18), tightening input validation, or altering default behavior breaks callers even if function signatures look identical.
- **Hyrum's Law:** With enough consumers, users will depend on every observable behavior—including bugs, JSON key order, or undocumented error strings. Document what is **public API** vs. internal.
- **`0.y.z` trap:** Staying on `0.x` for years forces consumers into brittle exact pinning because `0.y.z` signals unstable APIs. Graduate to `1.0.0` once production users depend on you.
- **Bundling urgent fixes with breaking changes:** If you put a critical security fix inside `v3.0.0` alongside breaking removals, consumers cannot patch safely without migrating. Backport critical fixes to `v2.x` as a PATCH release.

### SemVer range operators

| Operator | Example | Resolves to | Risk |
| --- | --- | --- | --- |
| Exact pin | `1.4.2` | Only `1.4.2` | Safe, but misses security patches without updates |
| Tilde | `~1.4.2` | `>=1.4.2 <1.5.0` | Low risk (PATCH only) |
| Caret | `^1.4.2` | `>=1.4.2 <2.0.0` | Medium risk (trusts MINOR is non-breaking) |
| Caret on `0.x` | `^0.4.2` | `>=0.4.2 <0.5.0` | `0.5.0` is treated as breaking |

### Common mistakes
- **Using SemVer for marketing:** Skipping from `v2.0.0` to `v10.0.0` or holding back a breaking change to avoid bumping MAJOR confuses automated tooling.
- **Forgetting to reset lower digits:** Bumping MINOR from `2.4.3` produces `2.5.0`, never `2.5.3`.
- **No changelog:** A version number tells *how risky* an upgrade is; a `CHANGELOG.md` tells *what* changed and *how* to migrate.

## Worked Example

Below is a SemVer bump decision table followed by a clean `CHANGELOG.md` entry following Keep a Changelog conventions.

### Bump decision table

| Proposed change | Public API impact | Required bump |
| --- | --- | --- |
| Fix null-pointer crash in `parseToken()` | Backward-compatible fix | `PATCH` (`1.4.1` -> `1.4.2`) |
| Add optional `retryCount` option to `fetch()` | Backward-compatible feature | `MINOR` (`1.4.2` -> `1.5.0`) |
| Mark `oldAuth()` as `@deprecated` (still works) | Backward-compatible | `MINOR` (`1.5.0` -> `1.6.0`) |
| Remove `oldAuth()` or rename required field | Breaking change | `MAJOR` (`1.6.0` -> `2.0.0`) |
| Require Node 20+ (dropping Node 18) | Breaking environment change | `MAJOR` (`2.0.0` -> `3.0.0`) |

### Example `CHANGELOG.md`

```markdown
## [2.0.0] - 2026-04-15

### Breaking Changes
- Removed deprecated `oldAuth()` helper. Migrate to `authenticate(opts)`.
- Minimum supported Node.js version is now `20.0.0`.

### Added
- Added optional `timeoutMs` parameter (default `5000`) to `authenticate()`.

### Fixed
- Prevented connection leak when upstream returns HTTP `503`.
```
