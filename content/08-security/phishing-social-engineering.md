---
slug: phishing-social-engineering
number: 345
title: Phishing & Social Engineering
track: security-engineering
summary: >-
  Defending against credential harvesting, vishing, and help-desk manipulation
  with phishing-resistant MFA and verification workflows.
prerequisites:
  - mfa
related:
  - passkeys
  - security-incident-response
  - audit-logs
quiz:
  beginner:
    - question: What is phishing?
      options:
        - >-
          A social engineering technique where attackers impersonate trusted
          entities or create deceptive situations to steal credentials, deliver
          malware, or trigger unauthorized actions
        - A buffer overflow in C code
        - A type of TLS handshake
        - A Kubernetes scheduling algorithm
      answer: 0
      explanation: >-
        Phishing manipulates human trust via email, SMS (smishing), voice
        (vishing), malicious QR codes (quishing), or chat/help-desk
        impersonation.
    - question: >-
        Why is security awareness training alone insufficient to stop phishing?
      options:
        - Employees never read emails
        - >-
          Modern AitM phishing kits and convincing impersonation can fool even
          vigilant users; technical controls must make successful social
          engineering much harder
        - Training disables MFA
        - Attackers only target servers, not humans
      answer: 1
      explanation: >-
        Security should not rely solely on users spotting fake URLs—pair
        training with FIDO2/passkeys, email auth, and strict verification
        procedures.
    - question: >-
        Which technical control provides the strongest protection against
        credential-harvesting phishing sites?
      options:
        - 90-day password rotation
        - Phishing-resistant MFA (FIDO2 security keys or passkeys)
        - SMS OTP codes
        - Disabling HTTPS
      answer: 1
      explanation: >-
        FIDO2/WebAuthn binds credentials to the real domain origin, so a fake
        phishing domain cannot obtain a valid cryptographic signature.
  intermediate:
    - question: >-
        How do attackers bypass FIDO2 MFA using help-desk social engineering
        (vishing)?
      options:
        - They break RSA-2048 encryption
        - >-
          They impersonate an employee to IT support and convince the help desk
          to reset the user's password or enroll a new attacker-controlled MFA
          device
        - They guess the 6-digit TOTP code offline
        - They modify browser CSP headers
      answer: 1
      explanation: >-
        Help-desk recovery is a frequent weak link; high-assurance recovery
        requires strict multi-party or live identity verification.
    - question: >-
        What role do SPF, DKIM, and DMARC play in defending against email
        phishing?
      options:
        - They encrypt every attachment with AES-256
        - >-
          They authenticate email senders and allow receiving servers to reject
          or quarantine spoofed emails pretending to come from your domain
        - They block SMS SIM swapping
        - They replace endpoint EDR agents
      answer: 1
      explanation: >-
          Publishing DMARC (`p=reject`) with valid SPF and DKIM stops attackers
          from spoofing your exact corporate domain to employees or customers.
    - question: >-
        How should an organization validate its phishing and social-engineering
        defenses?
      options:
        - Send one PDF handbook per year
        - >-
          Run realistic phishing/vishing simulations, audit help-desk MFA reset
          logs, test DMARC enforcement, and measure reporting speed
        - Disable external email completely
        - Punish employees who click test links without improving controls
      answer: 1
      explanation: >-
        Test both technical controls (FIDO2 blocking AitM, DMARC rejecting
        spoofs) and operational processes (help-desk verification).
scenario:
  prompt: >
    An attacker calls your IT help desk pretending to be a senior SRE who lost
    their phone while traveling, convinces the agent to issue a temporary MFA
    bypass, and logs into the corporate SSO and AWS console.

    Design technical and operational controls to prevent help-desk social
    engineering and mitigate credential phishing across the company.
  hints:
    - >-
      Combine FIDO2/passkeys (with backup keys), strict out-of-band help-desk
      verification, IdP alerts on MFA resets, and email authentication
      (SPF/DKIM/DMARC).
  answer: >
    1. **Technical Controls:**
       - Enforce **FIDO2/passkeys** for all SSO/AWS logins and issue two
         hardware keys per engineer so lost-device resets are rare.
       - Enforce **DMARC (`p=reject`) + SPF + DKIM** on corporate domains and
         deploy email link/attachment sandboxing.

    2. **Help-Desk & Recovery Controls:**
       - Prohibit help-desk agents from disabling MFA or issuing bypasses for
         privileged users based on phone calls alone.
       - Require live video verification against HR directory photo + manager
         out-of-band approval (or hardware-verified identity) before issuing a
         short-lived Temporary Access Pass.

    3. **Detection & Validation:** Alert security/SOC immediately on any MFA
    factor reset or new device enrollment, and run periodic vishing/help-desk
    red-team exercises to verify agents follow the verification playbook.
---

## Beginner

**Phishing** and **social engineering** exploit human trust rather than software bugs. Attackers impersonate IT support, executives, vendors, or login portals to steal credentials, trick users into approving fraudulent MFA prompts, or run malicious payloads.

Common vectors include:
- **Credential-harvesting & AitM phishing:** Lookalike domains that proxy real logins to capture passwords and TOTP/session cookies.
- **Vishing (voice phishing) & help-desk manipulation:** Calling IT support to reset MFA or passwords for a targeted employee.
- **Quishing & chat phishing:** Malicious QR codes or compromised Slack/Teams accounts used to trick employees into approving fraudulent requests.
- **MFA fatigue:** Bombarding users with push notifications until someone taps Approve.
- **Business email compromise (BEC):** Spoofing or hijacking executive accounts to authorize fraudulent wire transfers or urgent credential resets.

```mermaid
flowchart LR
  Attack["Phishing / Vishing Attempt"] -->|"Email Spoof"| EmailAuth["SPF / DKIM / DMARC p=reject"]
  Attack -->|"Fake Login Portal"| FIDO["FIDO2 / Passkeys (Origin-Bound)"]
  Attack -->|"Help-Desk Call"| Verify["Strict Video + Manager Out-of-Band Verification"]
  Attack -->|"If Clicked"| Det["IdP Anomaly Alerts + Fast Reporting"]
```

## Intermediate

**Training is important, but security should never rely solely on users spotting attacks.** Technical controls and operational workflows must absorb human error.

### Layered Anti-Phishing Controls

| Control Area | Specific Safeguard | Why It Works |
| --- | --- | --- |
| **Authentication** | FIDO2 security keys / passkeys | Cryptographic origin binding defeats AitM phishing proxies |
| **Email Auth** | SPF, DKIM, and DMARC (`p=reject`) | Blocks attackers from spoofing your exact domain |
| **Help Desk** | Live video + manager approval for MFA resets | Closes the vishing/SIM-swap backdoor |
| **Monitoring** | Alert on new MFA enrollment, impossible travel, OAuth app grants | Catches account takeover early |
| **Culture** | Blameless one-click phishing report button | Encourages fast reporting instead of hiding mistakes |

### Common Mistakes and Validation
- **Blaming users instead of fixing brittle auth:** If a single convincing email lets an attacker take over an account, the authentication architecture is too weak.
- **Unprotected MFA recovery:** Enforcing FIDO2 at login while allowing a help-desk agent to reset MFA with just an employee ID and birthday.
- **Validation:** Conduct periodic phishing and vishing red-team drills, verify DMARC reports show `p=reject` enforcement, and audit help-desk MFA reset tickets continuously to catch social-engineering bypasses.

## Worked Example

A DMARC DNS TXT record (`_dmarc.example.com`) enforcing strict rejection of spoofed emails pretending to come from your domain, paired with IdP alert triggers:

```text
v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; rua=mailto:dmarc-reports@example.com; pct=100
```

Alongside DMARC, configure your IdP to trigger a high-priority SIEM alert whenever `user.mfa.factor.reset` or `user.mfa.factor.deactivate` occurs for any engineer with production or cloud access.
