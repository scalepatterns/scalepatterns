---
slug: secrets-management
number: 67
title: Secrets Management
track: security
summary: "Secrets should live in a controlled vault or secret manager with rotation and audit logs, never in source code or images."
prerequisites: []
related:
  - iam
  - encryption-at-rest
  - jwt-rotation
quiz:
  beginner:
    - question: "Where should production database passwords and API keys be stored?"
      options:
        - "Committed in a private Git repository inside .env files"
        - "Baked into the Docker image during CI build"
        - "In a dedicated secret manager or vault injected at runtime"
        - "In client-side JavaScript bundles for faster startup"
      answer: 2
      explanation: "Dedicated secret managers encrypt secrets at rest, enforce IAM access policies, produce audit logs, and allow rotation without rebuilding images or committing credentials to Git."
    - question: "Why is removing a secret in a new Git commit not enough after an accidental leak?"
      options:
        - "Git refuses to push commits that delete lines"
        - "The secret remains in Git history, forks, and developer clones, so it must be rotated immediately"
        - "Secret managers automatically re-insert deleted lines"
        - "Deleting a line invalidates all TLS certificates"
      answer: 1
      explanation: "Git preserves commit history; anyone with repository access or cached clones can still read the old commit, so revoking and rotating the leaked credential is mandatory."
    - question: "What is the main advantage of dynamic (short-lived) secrets over static long-lived passwords?"
      options:
        - "They eliminate the need for TLS"
        - "They limit the blast radius because leaked credentials expire automatically"
        - "They allow every microservice to share a single admin password"
        - "They disable audit logging to save disk space"
      answer: 1
      explanation: "Dynamic secrets are issued per workload with a short TTL (minutes or hours), so if one is exposed, its window of misuse is strictly bounded."
  intermediate:
    - question: "How can a service rotate a database password without dropping active connections or causing an outage?"
      options:
        - "Restart all database replicas simultaneously"
        - "Use dual-credential (two-slot) rotation where old and new passwords are valid during a grace window"
        - "Disable database authentication during deployments"
        - "Hardcode both passwords in the application binary"
      answer: 1
      explanation: "Dual-slot rotation creates a new credential (or activates slot B), lets applications refresh their secret cache and open new connections, and only then revokes the old credential (slot A)."
    - question: "Why should an application fetch secrets via workload identity (e.g., IAM role or OIDC) rather than a static bootstrap API key?"
      options:
        - "Workload identity removes the 'secret zero' problem of storing a static master key on disk"
        - "Workload identity bypasses all network firewalls"
        - "Static API keys cannot be encrypted with AES"
        - "OIDC tokens never expire"
      answer: 0
      explanation: "Using platform-attested identity (instance metadata, Kubernetes ServiceAccount OIDC) avoids storing a long-lived bootstrap secret on the host to authenticate to the vault."
    - question: "What is a common failure mode when every incoming HTTP request fetches secrets synchronously from a remote secret manager?"
      options:
        - "Secrets become too short to crack"
        - "Added latency per request and cascading outages if the secret manager rate-limits or slows down"
        - "TLS handshakes stop working"
        - "Environment variables overwrite the database schema"
      answer: 1
      explanation: "Applications should cache secrets in memory with a TTL and background refresh (plus circuit breaking/fallback to the last valid cached secret during brief vault hiccups) rather than calling the vault on every request."
scenario:
  prompt: |
    During a security audit, you discover that your payment service reads a static `STRIPE_API_KEY` and `DB_PASSWORD` from a `.env` file baked into its Docker image. Last month, a contractor left the company, and the team is unsure whether they ever pulled the container image or cloned the repo.
    Design a remediation plan covering immediate containment, secret storage, runtime delivery, and zero-downtime rotation.
  hints:
    - "Treat existing credentials as potentially compromised even without proof of exfiltration."
    - "Think about how the container authenticates to the secret manager without another static secret."
  answer: |
    1. **Immediate containment & rotation:** Assume both `STRIPE_API_KEY` and `DB_PASSWORD` are compromised. Create new keys/credentials, roll them out, revoke the old ones, and scrub `.env` from future builds (and enable secret scanning in CI/Git).
    2. **Centralized secret manager:** Store secrets in a vault/secret manager encrypted with KMS, with strict IAM policies scoped to the payment service's workload identity (e.g., AWS IAM role or Kubernetes OIDC ServiceAccount) and full audit logging enabled.
    3. **Runtime injection & caching:** Fetch secrets at startup or via a sidecar/agent into memory (never write to image layers or Git), cache in memory with a TTL, and refresh on a schedule or upon auth-failure signal.
    4. **Zero-downtime rotation:** Use dual-user/two-slot database rotation (create `app_user_b`, update secret manager, wait for connection pool refresh, then drop `app_user_a`) and automate rotation on a 30–90 day cadence.
---

## Beginner

**Secrets management** is the practice of securely storing, distributing, rotating, and auditing sensitive credentials—such as database passwords, API keys, TLS private keys, and signing secrets—throughout their lifecycle. Secrets must never be hardcoded in source code, committed to Git, or baked into container images.

**Analogy:** Instead of taping your house key to the front door (hardcoding in source code) or handing the same master key to every delivery driver (shared static secrets), a secret manager acts like a staffed hotel front desk: it checks who you are, hands you a temporary keycard for only your room, logs when you took it, and deactivates it when you check out.

```mermaid
flowchart TD
  App["Application Pod / VM"] -- "1. Attest workload identity (OIDC / IAM)" --> Vault["Secret Manager / Vault"]
  Vault -- "2. Verify IAM policy + log access" --> KMS["KMS Encryption Key"]
  Vault -- "3. Return short-lived secret" --> App
  App -- "4. Authenticate with secret" --> DB["Database / External API"]
  Rotator["Rotation Lambda / Job"] -- "5. Rotate dual credentials" --> DB
  Rotator -- "6. Update current version" --> Vault
```

### When to use a secret manager
- **Production credentials:** Database passwords, third-party API keys, webhook signing secrets, and SSH/TLS private keys.
- **Compliance & auditing:** Whenever you need a tamper-evident log of which service or engineer read a secret and when.

### When not to overcomplicate
- **Non-sensitive configuration:** Feature flags, public URLs, port numbers, and log levels belong in regular config maps or environment config, not a secret manager.

## Intermediate

Effective secrets management balances **blast-radius reduction** (short TTLs, tight scoping) against **availability** (the app must still start and serve traffic if the vault has a brief blip).

### Trade-offs and failure modes
- **Static vs. dynamic secrets:** Static secrets are simple and work with any legacy dependency, but require orchestration to rotate. Dynamic secrets (generated on demand per lease) minimize blast radius, but increase dependency on the vault's availability and lease-renewal loop.
- **Secret zero (bootstrap problem):** A service needs an initial credential to talk to the vault. Solve this using platform-attested workload identity (cloud IAM instance profiles, Kubernetes OIDC tokens) rather than another static API key.
- **Vault on the critical path:** Fetching secrets synchronously on every user request adds latency and couples your uptime to the secret manager. Cache secrets in memory with a TTL and refresh asynchronously.
- **Accidental leakage via logs or crash dumps:** Passing secrets through process command-line arguments (`--db-pass=...`) exposes them in `ps` output; dumping `process.env` in error handlers leaks them to log aggregators.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Rotation interval | `30–90 days` (static), `1–24 hours` (dynamic) | Bounds exposure window if a secret leaks |
| In-memory cache TTL | `5–15 minutes` | Balances vault load against rotation propagation speed |
| Grace / overlap window | `15–60 minutes` | Allows old and new credentials to coexist during rotation |
| Lease renewal threshold | `~70–80%` of TTL | Renews dynamic leases before expiry without busy polling |

### Common mistakes
- **Baking `.env` files into Docker images:** Image layers are cached in registries and readable by anyone with pull access.
- **Logging environment variables on startup:** Debug dumps often ship straight to third-party log platforms.
- **Single-slot rotation:** Overwriting a database password in place breaks existing connection pools until pods restart.

## Worked Example

A common pattern is fetching a versioned secret at startup (or via periodic refresh) using workload identity, paired with dual-slot rotation configuration.

Secret manager rotation configuration (e.g., AWS Secrets Manager / Vault):

```json
{
  "SecretId": "prod/payments/db-credentials",
  "RotationRules": {
    "AutomaticallyAfterDays": 30
  },
  "RotationStrategy": "alternating-users",
  "GracePeriodMinutes": 30
}
```

```typescript
// Application secret loader with in-memory TTL cache and safe fallback
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";

interface DbSecret {
  username: string;
  password: string;
  host: string;
}

const client = new SecretsManagerClient({}); // Uses IAM workload identity, no static keys
let cachedSecret: DbSecret | null = null;
let expiresAt = 0;

export async function getDbSecret(): Promise<DbSecret> {
  const now = Date.now();
  if (cachedSecret && now < expiresAt) {
    return cachedSecret;
  }

  try {
    const res = await client.send(
      new GetSecretValueCommand({ SecretId: "prod/payments/db-credentials" })
    );
    cachedSecret = JSON.parse(res.SecretString!) as DbSecret;
    expiresAt = now + 5 * 60 * 1000; // 5-minute TTL cache
    return cachedSecret;
  } catch (err) {
    // Keep serving with last known good secret during brief vault hiccups
    if (cachedSecret) return cachedSecret;
    throw err;
  }
}
```

1. **Workload identity:** `SecretsManagerClient` authenticates using the pod/instance IAM role—no static vault token is stored in code.
2. **Alternating-users rotation:** Every 30 days, the rotator updates an inactive DB user (`app_b` while `app_a` is active), stores the new credentials as `AWSCURRENT`, and leaves `app_a` valid during the 30-minute grace period.
3. **Resilient caching:** The app caches the secret for 5 minutes and falls back to `cachedSecret` if a transient vault timeout occurs, preventing a secret-manager blip from taking down the payment service.
