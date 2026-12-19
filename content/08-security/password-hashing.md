---
slug: password-hashing
number: 329
title: "Password Hashing: Bcrypt vs Argon2"
track: security-engineering
summary: >-
  One-way, salted, deliberately expensive password hashing using memory-hard
  Argon2id or properly configured bcrypt.
prerequisites: []
related:
  - authentication-vs-authorization
  - passkeys
  - secrets-management
quiz:
  beginner:
    - question: Why should passwords never be stored using plain SHA-256?
      options:
        - SHA-256 is reversible with a decryption key
        - >-
          SHA-256 is designed to be fast, allowing attackers with GPUs/ASICs to
          crack billions of passwords per second from a leaked database
        - SHA-256 produces hashes that are too long for SQL
        - SHA-256 only works on ASCII letters
      answer: 1
      explanation: >-
        Fast cryptographic hashes are built for integrity checks, not password
        storage; password hashing requires deliberately slow, salted functions.
    - question: What is the purpose of a unique per-password salt?
      options:
        - To encrypt the password reversibly
        - >-
          To ensure identical passwords produce different hashes, defeating
          precomputed rainbow tables and hiding duplicate passwords
        - To shorten the password to 8 characters
        - To allow the server to email the plaintext password back to the user
      answer: 1
      explanation: >-
        A unique random salt per user forces attackers to crack each password
        hash individually.
    - question: Which password-hashing algorithm is generally preferred for new systems?
      options:
        - MD5
        - SHA-1
        - Argon2id
        - Base64
      answer: 2
      explanation: >-
        Argon2id is memory-hard and resists both GPU/ASIC brute-force attacks
        and side-channel attacks.
  intermediate:
    - question: >-
        Why does Argon2id provide stronger resistance against GPU/ASIC cracking
        than bcrypt?
      options:
        - Argon2id is reversible
        - >-
          Argon2id is memory-hard (configurable RAM cost), making massively
          parallel GPU/ASIC cracking far more expensive than bcrypt's small
          4 KB memory footprint
        - Bcrypt does not support salts
        - Argon2id runs in 1 microsecond
      answer: 1
      explanation: >-
        GPUs excel at compute-bound tasks with small memory; requiring tens of
        megabytes of RAM per hash severely limits parallel cracking throughput.
    - question: How does a "pepper" differ from a salt?
      options:
        - A pepper is stored in the same database column as the hash
        - >-
          A pepper is a secret application-level key stored separately from the
          database (e.g., in KMS/Secrets Manager) so a SQL dump alone isn't
          enough to crack hashes
        - A pepper is only used with MD5
        - A pepper replaces the need for unique salts
      answer: 1
      explanation: >-
        If an attacker only dumps the database via SQL injection, they still
        lack the separately stored pepper.
    - question: >-
        What is a key operational trade-off when tuning Argon2id parameters
        (memory, iterations, parallelism)?
      options:
        - Higher cost slows down attackers AND consumes more server CPU/RAM per login, risking DoS if unthrottled
        - Higher cost makes passwords shorter
        - Lower memory cost makes GPU cracking harder
        - Argon2id parameters cannot be upgraded for existing users
      answer: 0
      explanation: >-
        Always benchmark Argon2id on target hardware (aiming for ~100–300ms per
        hash) and pair login endpoints with rate limiting to prevent CPU/RAM
        exhaustion.
scenario:
  prompt: >
    You inherit a legacy authentication service that stores user passwords as
    unsalted `SHA-256(password)`. Management wants to migrate to Argon2id
    without forcing all 2 million users to reset their passwords immediately.

    Design a zero-downtime migration strategy and explain how you would tune and
    validate the new hashing implementation.
  hints:
    - >-
      Consider wrapping legacy hashes immediately (`Argon2id(SHA-256(pw))`)
      offline, then transparently upgrading to `Argon2id(pw)` on each user's
      next successful login.
  answer: >
    1. **Immediate Offline Hardening:** Before waiting for users to log in,
    hash every existing `sha256_hex` column value in the database with Argon2id
    (marking the record `hash_version = "sha256+argon2id"`). This immediately
    protects the database at rest against offline cracking.

    2. **Transparent Upgrade on Login:** When a user logs in:
       - If `hash_version == "sha256+argon2id"`, verify `Argon2id(SHA-256(input))`,
         then re-hash the raw `input` directly with `Argon2id(input)` and
         update `hash_version = "argon2id"`.
       - For all new registrations, hash directly with Argon2id (with a unique
         16-byte CSPRNG salt and optional KMS/HMAC pepper).

    3. **Tuning & Validation:** Benchmark Argon2id parameters (e.g., 19–64 MiB
    memory, 2–3 iterations, 1 thread) on production pods to target ~150ms per
    login, enforce rate limiting to prevent memory-exhaustion DoS, and add unit
    tests verifying constant-time comparison and automatic re-hashing on login.
---

## Beginner

Passwords must **never** be stored in plaintext or with reversible encryption. If a database is leaked, attackers should not be able to decrypt or rapidly guess user passwords.

Instead, applications use specialized **password-hashing functions** that are:
1. **One-way:** Hashing cannot be reversed back to the plaintext password.
2. **Salted:** A unique random salt per password ensures identical passwords produce completely different hashes, defeating precomputed rainbow tables.
3. **Deliberately expensive:** Slowing down each hash attempt (e.g., 100–300 ms) is imperceptible to a logging-in user, but makes brute-forcing billions of guesses infeasible.

**Argon2id** is the modern standard for new systems because it is **memory-hard** (expensive for GPUs/ASICs). **Bcrypt** remains a solid, widely supported alternative when properly configured (cost factor 12+, watching out for bcrypt's 72-byte input truncation).

## Intermediate

| Property | Argon2id | Bcrypt | Plain SHA-256 |
| --- | --- | --- | --- |
| **Purpose** | Password hashing | Password hashing | Fast integrity/checksums (NOT passwords) |
| **Memory-Hard?** | Yes (configurable MiB) | No (~4 KB state) | No |
| **Built-in Salt** | Yes | Yes | No |
| **GPU/ASIC Resistance** | High | Moderate | Very Low |

### Adding a Pepper for Defense in Depth
A **salt** is unique per user and stored alongside the hash. A **pepper** is a secret application key stored separately from the database (e.g., in AWS Secrets Manager or KMS). If an attacker dumps the database via SQL injection without compromising the application runtime, they still cannot crack hashes offline without the pepper.

### Common Mistakes and Validation
- **Using SHA-256 or MD5 for passwords:** Even salted SHA-256 can be cracked at billions of guesses per second on modern GPUs.
- **Setting Argon2 memory too high without rate limiting:** An attacker flooding `/login` could exhaust pod memory (OOMKill). Pair password hashing with strict rate limiting and concurrency caps.
- **Forgetting bcrypt's 72-byte limit:** Inputs longer than 72 bytes are silently truncated by many bcrypt implementations.
- **Validation:** Benchmark hashing latency on target production containers (aiming for ~100–250ms), write unit tests confirming identical passwords produce distinct salted hashes, and verify legacy hashes upgrade transparently on login.

## Worked Example

Using `argon2` in Node.js with recommended OWASP-aligned parameters and a constant-time verification check:

```typescript
import argon2 from "argon2";

// Benchmark on target container CPU/RAM to keep login latency ~100-250ms
const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(storedHash: string, candidate: string): Promise<boolean> {
  return argon2.verify(storedHash, candidate);
}
```
