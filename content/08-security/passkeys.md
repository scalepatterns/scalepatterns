---
slug: passkeys
number: 328
title: Passkeys
track: security-engineering
summary: >-
  Passwordless FIDO2/WebAuthn credentials using device-held private keys and
  origin-bound cryptographic challenges.
prerequisites:
  - mfa
related:
  - phishing-social-engineering
  - authentication-vs-authorization
  - tls
quiz:
  beginner:
    - question: What cryptographic mechanism powers passkeys?
      options:
        - Symmetric AES keys shared in plaintext
        - >-
          FIDO2 and WebAuthn public-key cryptography where the device holds the
          private key and the server stores the public key
        - Base64-encoded passwords in URL parameters
        - MD5 hashes of the user's email
      answer: 1
      explanation: >-
        Passkeys prove possession of a device-held private key by signing a
        server challenge, without ever transmitting a reusable password.
    - question: Why are passkeys phishing-resistant?
      options:
        - They use 12-character random passwords
        - >-
          The browser/authenticator binds the credential to the exact
          legitimate origin (RP ID), so it will not sign for a lookalike phishing
          domain
        - They require SMS verification on every login
        - They disable TLS certificate checks
      answer: 1
      explanation: >-
        Because WebAuthn includes the browser's actual origin in the signed
        clientDataJSON and restricts keys by Relying Party ID, lookalike
        domains cannot trick the authenticator into signing.
    - question: >-
        Where does biometric data (like Touch ID or Face ID) go during a passkey
        login?
      options:
        - It is uploaded to the website's database on every login
        - >-
          It stays locally on the user's device to unlock the private key; the
          server only receives a cryptographic signature
        - It is embedded inside the JWT payload
        - It is sent to DNS servers
      answer: 1
      explanation: >-
        Biometric verification happens locally on the user's device (User
        Verification) and never leaves the secure enclave.
  intermediate:
    - question: >-
        How do device-bound passkeys differ from synced passkeys in enterprise
        security?
      options:
        - >-
          Device-bound keys stay on one hardware token/device (higher assurance),
          while synced passkeys replicate across a user's cloud keychain (better
          recovery/UX, broader trust surface)
        - Synced passkeys do not use public-key cryptography
        - Device-bound passkeys cannot be used with WebAuthn
        - Synced passkeys send private keys to every website
      answer: 0
      explanation: >-
        High-assurance environments may require device-bound hardware keys
        (via AAGUID allowlists) to prevent credentials from syncing to unmanaged
        personal devices.
    - question: >-
        What is the purpose of the server-generated challenge in a WebAuthn
        authentication flow?
      options:
        - To compress the HTTP response
        - >-
          To provide a fresh cryptographic nonce for every login attempt,
          preventing replay attacks
        - To store the user's password hash
        - To bypass CORS headers
      answer: 1
      explanation: >-
        A unique, single-use random challenge stored server-side ensures an
        attacker cannot replay a captured assertion.
    - question: >-
        What should a server validate when verifying a WebAuthn authentication
        assertion?
      options:
        - Only that the username exists in the database
        - >-
          The cryptographic signature against the stored public key, the fresh
          challenge, the expected origin/RP ID, and user verification/presence
          flags
        - Only the HTTP User-Agent header
        - That the password length is >= 8 characters
      answer: 1
      explanation: >-
        Skipping origin, RP ID, or challenge validation breaks WebAuthn's
        anti-phishing and anti-replay guarantees.
scenario:
  prompt: >
    Your engineering team is implementing WebAuthn passkeys for a customer-facing
    portal and an internal admin console. A product manager asks whether you
    should allow synced passkeys for both, and what the backend must verify on
    each login.

    Explain the WebAuthn verification steps and the policy difference between
    consumer UX and high-assurance admin access.
  hints:
    - >-
      Cover challenge/origin/RP ID/signature/UV validation, and contrast synced
      passkeys (great for consumer recovery) vs device-bound hardware keys for
      admins.
  answer: >
    1. **Backend Verification:** On login, generate a single-use random
    challenge stored in a short-lived server session. When the client returns
    the assertion, verify:
       - `challenge` matches and has not been replayed (delete after use).
       - `origin` and `rpIdHash` match your exact domain.
       - `UP` (User Present) and `UV` (User Verified) flags are set.
       - Signature validates using the stored public key for `credentialId`.

    2. **Synced vs Device-Bound Policy:**
       - *Customer portal:* Allow synced passkeys (iCloud Keychain / Google
         Password Manager) to maximize adoption and prevent lockouts when a
         phone is lost.
       - *Internal admin console:* Enforce **device-bound** FIDO2 keys (check
         attestation/AAGUID policy) so privileged credentials cannot sync to
         personal unmanaged devices.

    3. **Validation:** Unit-test assertion verification with mismatched origins,
    replayed challenges, and tampered signatures to confirm fail-closed behavior.
---

## Beginner

**Passkeys** are passwordless authentication credentials built on **FIDO2** and **WebAuthn** public-key cryptography. During registration, the user's device generates a unique public/private key pair: the **private key** stays securely on the device, while the service stores only the **public key**.

When logging in:
1. The server sends a fresh cryptographic **challenge** (nonce).
2. The user completes a local verification step (Face ID, Touch ID, or device PIN)—biometric data **never leaves the device**.
3. The authenticator signs the challenge + browser origin with the private key.
4. The server verifies the signature using the stored public key.

```mermaid
sequenceDiagram
  participant User as User Device (Private Key)
  participant Browser as Browser (Origin Check)
  participant Server as Backend (Public Key)
  Server->>Browser: 1. Fresh random challenge + RP ID
  Browser->>User: 2. Local biometric/PIN check (UV)
  User-->>Browser: 3. Sign(challenge + origin)
  Browser->>Server: 4. Assertion payload
  Server->>Server: 5. Verify signature, challenge, origin, flags
```

Because credentials are bound to the legitimate website's origin (Relying Party ID), passkeys are **phishing-resistant**—even if a user is tricked into visiting `examp1e.com`, the authenticator will not sign for `example.com`.

## Intermediate

When designing passkey systems, engineers must understand the difference between **synced passkeys** and **device-bound passkeys**:

| Property | Synced Passkeys | Device-Bound Passkeys |
| --- | --- | --- |
| **Storage** | Synced across user's cloud keychain (Apple/Google/1Password) | Locked to a single hardware token or TPM |
| **Recovery** | Seamless if one device is lost | Requires backup hardware key or recovery flow |
| **Best Fit** | Consumer applications, standard SaaS | Privileged admin access, regulated environments |

### Common Mistakes and Validation
- **Failing to bind challenges to a short-lived server session:** Allowing a challenge to be reused enables replay attacks. Every authentication attempt must generate a fresh CSPRNG challenge and delete it immediately after verification.
- **Skipping `origin` or `rpIdHash` validation:** Weakens domain binding and undermines anti-phishing guarantees.
- **Not requiring User Verification (`UV`):** Without `UV`, anyone holding an unlocked security key could authenticate without a PIN or biometric check.
- **Ignoring signature counter anomalies:** A cloned authenticator may present a lower or non-incrementing signature counter; log and investigate mismatches.
- **Validation:** Add automated unit and integration tests verifying that replayed challenges, mismatched `expectedOrigin` values, tampered signatures, and `uv: false` assertions all fail closed with HTTP `401`.

## Worked Example

Using a standard WebAuthn library (such as `@simplewebauthn/server`), the backend verifies the challenge, origin, RP ID, and signature before issuing a session:

```typescript
import { verifyAuthenticationResponse } from "@simplewebauthn/server";

app.post("/api/webauthn/login/verify", async (req, res) => {
  const expectedChallenge = await challengeStore.consume(req.session.challengeId);
  if (!expectedChallenge) return res.status(400).json({ error: "Expired challenge" });

  const passkey = await db.passkeys.findUnique({ where: { id: req.body.id } });
  if (!passkey) return res.status(401).end();

  const verification = await verifyAuthenticationResponse({
    response: req.body,
    expectedChallenge,
    expectedOrigin: "https://app.example.com",
    expectedRPID: "app.example.com",
    requireUserVerification: true,
    credential: {
      id: passkey.id,
      publicKey: passkey.publicKeyBytes,
      counter: passkey.counter,
    },
  });

  if (!verification.verified) return res.status(401).end();
  await db.passkeys.update({
    where: { id: passkey.id },
    data: { counter: verification.authenticationInfo.newCounter },
  });
  return res.status(200).json({ authenticated: true });
});
```
