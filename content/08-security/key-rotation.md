---
slug: key-rotation
number: 330
title: Key Rotation
track: security-engineering
summary: >-
  Automated, minimally disruptive replacement of cryptographic keys and
  credentials to limit exposure and recover from compromise.
prerequisites:
  - secrets-management
related:
  - jwt-rotation
  - encryption-at-rest
  - short-lived-credentials
quiz:
  beginner:
    - question: Why do organizations rotate cryptographic keys and credentials?
      options:
        - >-
          To limit the exposure window of any key, meet cryptographic lifecycle
          requirements, and recover from suspected compromise
        - To make encryption algorithms run faster
        - To delete old database records automatically
        - To avoid using TLS certificates
      answer: 0
      explanation: >-
        Rotation limits how much data is protected by one key version and
        ensures teams can replace compromised credentials safely.
    - question: >-
        What happens to previously encrypted data when you rotate an encryption
        key (e.g., in AWS KMS)?
      options:
        - All existing data is immediately deleted
        - >-
          Rotating the key creates a new active key version for future writes;
          old key versions must be retained to decrypt existing ciphertext until
          re-encrypted
        - Old ciphertext becomes impossible to decrypt
        - All clients are logged out
      answer: 1
      explanation: >-
        Key rotation does not automatically re-encrypt existing data at rest;
        older key versions remain needed for decryption unless you run a
        re-encryption job.
    - question: Which property is essential for production key rotation?
      options:
        - Manual SSH edits at 2 AM
        - >-
          Automated, auditable, and zero-downtime (overlapping validity window
          before revoking the old credential)
        - Sharing the new key in Slack
        - Rotating keys only once every 10 years
      answer: 1
      explanation: >-
        An overlap window lets running services transition to the new key
        before the old key is revoked.
  intermediate:
    - question: >-
        What is the safe 5-step sequence for rotating a database credential in
        production?
      options:
        - >-
          Revoke old credential -> restart app -> generate new credential ->
          update secrets manager -> test
        - >-
          1) Generate new credential, 2) store/distribute to app, 3) switch
          connections gracefully, 4) verify successful auth, 5) revoke old
          credential
        - Delete the database user and recreate it with the same password
        - Hardcode both passwords in Git
      answer: 1
      explanation: >-
        Dual-credential / overlapping rotation prevents outages because existing
        connections drain cleanly while new connections use the new credential.
    - question: >-
        Why is routine scheduled rotation insufficient by itself when a key is
        suspected to be compromised?
      options:
        - Routine rotation is too fast
        - >-
          A compromised key requires an immediate emergency revocation,
          re-encryption of sensitive data if exposed, and forensic audit of
          what the key accessed
        - Scheduled rotation automatically patches CVEs
        - Compromised keys expire after 5 seconds
      answer: 1
      explanation: >-
        Compromise response requires immediate containment, invalidating the
        leaked key, and investigating blast radius—not waiting for the next
        annual rotation.
    - question: >-
        How do you validate that key rotation actually works before an emergency
        occurs?
      options:
        - Wait for an attacker to leak a key
        - >-
          Run automated rotation in staging and production on a regular cadence,
          monitoring auth errors and verifying old credentials fail after
          revocation
        - Disable secrets caching
        - Store keys in environment variables only
      answer: 1
      explanation: >-
        Automated, frequent rotation exercises the entire pipeline so emergency
        rotation is routine rather than risky.
scenario:
  prompt: >
    Your payment service uses a static PostgreSQL password stored in AWS
    Secrets Manager and a KMS CMK to encrypt customer PII. A developer
    accidentally commits an old `.env` file containing the database password to
    a public GitHub fork.

    Walk through both the immediate compromise response and how you design
    zero-downtime automated rotation going forward.
  hints:
    - >-
      Separate emergency revocation/audit from routine dual-user rotation, and
      note that KMS key rotation doesn't invalidate leaked DB credentials.
  answer: >
    1. **Immediate Containment:** Treat the committed DB password as compromised
    even if the commit is deleted. Immediately create a new DB user/password
    (or rotate via Secrets Manager), update the running pods to pick up the new
    secret, verify healthy DB connections, and **revoke/drop the leaked DB
    credential**.

    2. **Forensic Audit:** Check RDS/VPC flow logs and CloudTrail for any
    unauthorized logins or secret reads using the leaked credential.

    3. **Preventive & Automated Rotation:**
       - Enable AWS Secrets Manager automatic rotation using dual-user (alternating
         `AWSCURRENT` / `AWSPENDING`) rotation every 30 days, or migrate to IAM
         database authentication for short-lived tokens.
       - Enable automatic KMS key rotation (which preserves old key versions for
         decryption of existing ciphertext).
       - Add pre-commit + GitHub secret scanning to block future commits.
---

## Beginner

**Key rotation** is the process of replacing cryptographic keys or credentials to limit their exposure window, meet cryptographic lifecycle policies, and recover from compromise.

Whether rotating an API key, database password, TLS certificate, or encryption key, production rotation should be:
- **Automated:** Manual rotation is error-prone and frequently skipped.
- **Auditable:** Every rotation event is logged.
- **Minimally disruptive:** Services should not experience downtime during rotation.

```mermaid
flowchart LR
  Gen["1. Generate New Credential"] --> Store["2. Publish to Secrets Manager"]
  Store --> Roll["3. App Loads New Credential"]
  Roll --> Verify["4. Verify Auth Succeeds"]
  Verify --> Revoke["5. Revoke Old Credential"]
```

**Important distinction:** Rotating an encryption key (like an AWS KMS key) creates a new key version for *new* writes, but **does not automatically re-encrypt existing data** or invalidate old ciphertext. Old key versions must be kept for decryption unless you explicitly run a background re-encryption job. Similarly, a compromised key requires an immediate containment and recovery plan rather than waiting for the next scheduled rotation window.

## Intermediate

### Database & Secret Rotation vs. Encryption Key Rotation

| Asset Type | Rotation Mechanism | What Happens to Old Version? |
| --- | --- | --- |
| **DB Passwords / API Keys** | Dual-credential overlap (`AWSCURRENT` + `AWSPENDING`) | Revoked once all workloads switch |
| **JWT Signing Keys** | Publish new public key in JWKS, sign new tokens, wait `max_ttl` | Removed from JWKS after old tokens expire |
| **Data Encryption Keys (KMS)** | Envelope encryption / new key version | Retained in KMS to decrypt historical data |

### Common Mistakes and Validation
- **Rotating in place without overlap:** Overwriting a single password immediately breaks all running pods until they restart and re-fetch secrets.
- **Assuming rotation = compromise recovery:** If a key is leaked, you must also audit what was accessed with it, revoke active sessions, and—for leaked encryption keys—re-encrypt affected data with a fresh key.
- **Skipping rotation drills:** An untested rotation script often fails in an emergency due to missing permissions or hard-coded connection pools.
- **Validation:** Exercise automated rotation regularly in staging and production, monitor authentication error rates during cutover, and verify the revoked credential fails immediately afterward while historical encrypted records remain readable.

## Worked Example

AWS Secrets Manager uses an alternating dual-stage pattern (`AWSCURRENT` and `AWSPENDING`) so rotation happens with zero downtime:

```python
# Conceptual 4-step Secrets Manager rotation Lambda flow:
# 1. create_secret: Generate a new random password under label AWSPENDING
# 2. set_secret: Create/update the alternating DB user with the AWSPENDING password
# 3. test_secret: Connect to RDS using AWSPENDING to prove authentication works
# 4. finish_secret: Atomically promote AWSPENDING -> AWSCURRENT (old becomes AWSPREVIOUS)
```

Pair this with **short-lived secret caching** (or signal-based reload) in the application and automated CloudWatch alarms if rotation fails.
