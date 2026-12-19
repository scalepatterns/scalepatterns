---
slug: mfa
number: 327
title: MFA & Why SMS is Weaker
track: security-engineering
summary: >-
  Multi-factor authentication combines independent factors, preferring
  phishing-resistant FIDO2/passkeys over TOTP and SMS.
prerequisites:
  - authentication-vs-authorization
related:
  - passkeys
  - phishing-social-engineering
  - zero-trust
quiz:
  beginner:
    - question: What are the three classic categories of authentication factors?
      options:
        - >-
          Something you know (password), something you have (security key/phone),
          and something you are (biometrics)
        - Username, email, and phone number
        - HTTP, HTTPS, and DNS
        - Public key, IP address, and browser user-agent
      answer: 0
      explanation: >-
        True MFA requires at least two independent factors from different
        categories.
    - question: Why is SMS-based MFA generally weaker than FIDO2/passkeys?
      options:
        - SMS messages cannot contain numbers
        - >-
          SMS can be intercepted or redirected via SIM swapping, telecom SS7
          attacks, and social engineering, and it is not phishing-resistant
        - SMS expires after 10 years
        - SMS requires a hardware USB-C port
      answer: 1
      explanation: >-
        Telecom carriers and SS7 routing are outside your security boundary,
        making SMS vulnerable to SIM swapping and interception.
    - question: Which MFA method is preferred for privileged AWS or production access?
      options:
        - Email magic links
        - SMS one-time codes
        - FIDO2 hardware security keys or passkeys
        - Security questions ("mother's maiden name")
      answer: 2
      explanation: >-
        FIDO2/WebAuthn credentials are cryptographically bound to the legitimate
        origin, making them phishing-resistant.
  intermediate:
    - question: >-
        Why is TOTP (authenticator app) vulnerable to real-time adversary-in-the-middle
        (AitM) phishing?
      options:
        - TOTP codes are stored in plaintext in DNS
        - >-
          A reverse-proxy phishing site can capture the user's password and TOTP
          code and immediately replay both to the real identity provider
        - TOTP uses the same code for 30 days
        - TOTP only works over HTTP
      answer: 1
      explanation: >-
        Because TOTP is just a 6-digit string typed by the user, it is not
        bound to the destination domain; an AitM proxy can relay it in real time.
    - question: What is MFA fatigue (push bombing), and how do you mitigate it?
      options:
        - >-
          Flooding a user with push prompts until they accidentally approve;
          mitigated by number matching, context display, rate limiting, or
          switching to FIDO2
        - Forgetting a password after 90 days
        - Running out of SMS credits
        - Rotating TLS certificates too frequently
      answer: 0
      explanation: >-
        Simple "Approve / Deny" push notifications can be spammed until a tired
        user taps Approve; number matching or FIDO2 stops blind approvals.
    - question: >-
        How should an organization roll out phishing-resistant MFA without
        locking out users who lose a device?
      options:
        - Disable MFA for all admins
        - >-
          Require at least two enrolled FIDO2 keys/passkeys per user, provide
          verified help-desk recovery workflows, and monitor MFA changes
        - Fall back to SMS without verification
        - Share one hardware key across the engineering team
      answer: 1
      explanation: >-
        Backup FIDO2 keys and strict identity-verified recovery procedures
        maintain availability without weakening authentication to SMS fallback.
scenario:
  prompt: >
    Your company currently enforces password + SMS OTP for all engineers
    accessing the corporate IdP and AWS production accounts. Several employees
    recently received targeted AitM phishing links, and one contractor was hit
    by a SIM-swap attack.

    Design a migration plan to phishing-resistant MFA, including recovery and
    validation.
  hints:
    - >-
      Compare FIDO2/passkeys vs TOTP/push vs SMS, address legacy apps that don't
      support WebAuthn yet, and ensure account recovery doesn't become a weak
      backdoor.
  answer: >
    1. **Target State:** Enforce phishing-resistant MFA (FIDO2 hardware security
    keys / platform passkeys) via the corporate IdP for all AWS, production, and
    admin access.

    2. **Phased Migration:**
       - Issue two FIDO2 keys (or primary + backup passkey) to every engineer.
       - Remove SMS as an allowed MFA factor for workforce/admin logins.
       - For any legacy app that cannot use SSO/OIDC, place it behind an
         identity-aware proxy or use TOTP/number-matching push temporarily while
         migrating it to SSO.

    3. **Hardened Recovery:** Require out-of-band identity verification (e.g.,
    live video + manager approval or hardware-issued Temporary Access Pass)
    rather than SMS/email reset.

    4. **Validation:** Enforce IdP Conditional Access policies requiring FIDO2
    assurance (`aal3`/phishing-resistant), audit MFA enrollment logs, and run
    simulated phishing exercises to confirm AitM proxies fail against FIDO2.
---

## Beginner

**Multi-factor authentication (MFA)** requires a user to present at least two independent authentication factors from distinct categories:
- **Something you know:** password or PIN.
- **Something you have:** hardware security key, phone, or authenticator device.
- **Something you are:** biometrics (fingerprint, face).

Not all MFA methods offer the same protection. **SMS-based verification** is generally weaker because SMS messages travel over telecom networks that can be intercepted or redirected through **SIM swapping**, SS7 telecom attacks, and carrier social engineering. Even **TOTP** (6-digit authenticator apps) can be phished in real time by adversary-in-the-middle (AitM) reverse-proxy kits. By contrast, **FIDO2 hardware security keys and passkeys** cryptographically bind authentication to the legitimate domain origin, making them phishing-resistant.

```mermaid
flowchart LR
  SMS["SMS OTP (Weakest)"] -->|"Vulnerable to SIM swap & AitM phishing"| Risk1["High Risk"]
  TOTP["TOTP / Push (Better)"] -->|"Vulnerable to real-time AitM proxy & MFA fatigue"| Risk2["Medium Risk"]
  FIDO2["FIDO2 / Passkeys (Strongest)"] -->|"Origin-bound public-key crypto"| Safe["Phishing-Resistant"]
```

## Intermediate

For privileged access (AWS, production Kubernetes, corporate IdP, source control), **FIDO2 security keys or passkeys** are the gold standard because they are **phishing-resistant**.

### Comparing MFA Methods

| Method | Phishing-Resistant? | Key Weaknesses | Best Use Case |
| --- | --- | --- | --- |
| **FIDO2 / Passkeys** | Yes (origin-bound) | Device loss requires backup key/recovery | Workforce SSO, AWS/prod admins, high-value accounts |
| **Number-Matching Push** | Partial | Still vulnerable if user types number into AitM proxy | Transitional workforce MFA |
| **TOTP (6-digit app)** | No | Real-time AitM reverse-proxy phishing | Legacy apps without WebAuthn/SSO |
| **SMS / Voice OTP** | No | SIM swapping, SS7 interception, social engineering | Last-resort consumer fallback only |

Note that **push authentication without number matching** is also vulnerable to **MFA fatigue** (bombarding a user with prompts until they tap Approve).

### Common Mistakes and Validation
- **Leaving SMS enabled as a fallback:** Attackers simply click "Try another way" and downgrade the login to SMS.
- **Weak account recovery:** Enforcing FIDO2 at login while allowing self-service MFA reset via email or SMS creates a trivial bypass.
- **Validation:** Audit IdP Conditional Access policies to confirm SMS/TOTP are blocked for privileged groups and test simulated AitM phishing proxies to verify WebAuthn origin checks reject them.

## Worked Example

In a corporate Identity Provider (Okta, Entra ID, or AWS IAM Identity Center), enforce phishing-resistant MFA via Conditional Access / Authentication Policy rather than trusting any MFA factor:

```yaml
# Conceptual IdP Policy for Production & AWS Access
policy_name: "Require Phishing-Resistant MFA for Production"
applies_to:
  groups: ["sre", "security-engineers", "aws-prod-admins"]
  apps: ["AWS IAM Identity Center", "Production EKS OIDC", "GitHub Enterprise"]
requirements:
  authentication_strength: "phishing_resistant" # FIDO2 / WebAuthn only
  disallowed_factors: ["sms", "voice", "email_otp", "totp"]
  session_lifetime: "8h"
validation:
  - "Verify policy rejects TOTP/SMS enrollment for admin group"
  - "Test login via simulated AitM proxy domain -> WebAuthn origin check blocks signature"
```
