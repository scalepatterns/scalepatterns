import type { CatalogTopic, Track } from "./catalog";

export const SEC_TRACKS: Track[] = [
  {
    number: 22,
    slug: "security-engineering",
    stream: "security-engineering",
    title: "Security Engineering & DevSecOps",
    folder: "08-security",
    description:
      "Threat modeling, attack surface, trust boundaries, IAM, cryptography, AppSec, supply chain, Zero Trust, observability, containers, and R-C-V-T.",
    sharedTopics: [
      "iam",
      "oauth",
      "jwt-rotation",
      "encryption-at-rest",
      "encryption-in-transit",
      "tls",
      "secrets-management",
      "sql-injection",
      "prompt-injection",
      "xss",
      "csrf",
      "ssrf",
      "waf",
      "ddos-protection",
      "rate-limiting",
      "cors",
      "backups",
    ],
  },
];

export const SEC_TOPICS: CatalogTopic[] = [
  {
    number: 320,
    slug: "threat-modeling",
    title: "Threat Modeling",
    track: "security-engineering",
    summary:
      "Structured analysis of assets, data flows, trust boundaries, and STRIDE threats to prioritize mitigations and residual risk.",
  },
  {
    number: 321,
    slug: "attack-surface",
    title: "Attack Surface",
    track: "security-engineering",
    summary:
      "The sum of exposed entry points, APIs, identities, and dependencies an attacker can probe to reach sensitive systems.",
  },
  {
    number: 322,
    slug: "trust-boundaries",
    title: "Trust Boundaries",
    track: "security-engineering",
    summary:
      "Interfaces where data or requests cross between different trust levels, requiring explicit authentication, authorization, and validation.",
  },
  {
    number: 323,
    slug: "least-privilege",
    title: "Least Privilege",
    track: "security-engineering",
    summary:
      "Granting users, services, and workloads only the exact permissions required for their task and only for as long as needed.",
  },
  {
    number: 324,
    slug: "defense-in-depth",
    title: "Defense in Depth",
    track: "security-engineering",
    summary:
      "Layering independent preventive, detective, and corrective controls across identity, network, application, data, and monitoring.",
  },
  {
    number: 325,
    slug: "authentication-vs-authorization",
    title: "Authentication vs Authorization",
    track: "security-engineering",
    summary:
      "Authentication establishes who or what is making a request; authorization enforces what that identity is permitted to do.",
  },
  {
    number: 326,
    slug: "session-management",
    title: "Session Management",
    track: "security-engineering",
    summary:
      "Maintaining authenticated state safely with unpredictable IDs, hardened cookies, timeouts, rotation, and server-side revocation.",
  },
  {
    number: 327,
    slug: "mfa",
    title: "MFA & Why SMS is Weaker",
    track: "security-engineering",
    summary:
      "Multi-factor authentication combines independent factors, preferring phishing-resistant FIDO2/passkeys over TOTP and SMS.",
  },
  {
    number: 328,
    slug: "passkeys",
    title: "Passkeys",
    track: "security-engineering",
    summary:
      "Passwordless FIDO2/WebAuthn credentials using device-held private keys and origin-bound cryptographic challenges.",
  },
  {
    number: 329,
    slug: "password-hashing",
    title: "Password Hashing: Bcrypt vs Argon2",
    track: "security-engineering",
    summary:
      "One-way, salted, deliberately expensive password hashing using memory-hard Argon2id or properly configured bcrypt.",
  },
  {
    number: 330,
    slug: "key-rotation",
    title: "Key Rotation",
    track: "security-engineering",
    summary:
      "Automated, minimally disruptive replacement of cryptographic keys and credentials to limit exposure and recover from compromise.",
  },
  {
    number: 331,
    slug: "short-lived-credentials",
    title: "Short-Lived Credentials",
    track: "security-engineering",
    summary:
      "Dynamically issued, automatically expiring credentials (such as AWS STS tokens) that shrink the attacker exposure window.",
  },
  {
    number: 332,
    slug: "iam-roles-vs-static-keys",
    title: "IAM Roles vs Static Keys",
    track: "security-engineering",
    summary:
      "Replacing long-lived static access keys with IAM roles and workload identity (IRSA / EKS Pod Identity) for cloud workloads.",
  },
  {
    number: 333,
    slug: "idor-bola",
    title: "Broken Object-Level Authorization (IDOR / BOLA)",
    track: "security-engineering",
    summary:
      "Preventing unauthorized access or modification of specific objects by enforcing server-side ownership and tenant checks.",
  },
  {
    number: 334,
    slug: "supply-chain-attacks",
    title: "Supply Chain Attacks",
    track: "security-engineering",
    summary:
      "Defending dependencies, registries, CI/CD pipelines, and build artifacts against tampering through isolation, signing, and provenance.",
  },
  {
    number: 335,
    slug: "dependency-pinning",
    title: "Lockfiles & Dependency Pinning",
    track: "security-engineering",
    summary:
      "Using lockfiles and deterministic installs so builds use reviewed, reproducible dependency versions instead of floating releases.",
  },
  {
    number: 336,
    slug: "sboms",
    title: "SBOMs (Software Bill of Materials)",
    track: "security-engineering",
    summary:
      "Structured inventories (SPDX, CycloneDX) of OS packages and libraries used to rapidly identify affected apps during CVE disclosures.",
  },
  {
    number: 337,
    slug: "network-segmentation",
    title: "Network Segmentation",
    track: "security-engineering",
    summary:
      "Dividing infrastructure into isolated zones with subnets, security groups, and Kubernetes NetworkPolicies to block lateral movement.",
  },
  {
    number: 338,
    slug: "zero-trust",
    title: "Zero Trust",
    track: "security-engineering",
    summary:
      "Removing implicit network trust and explicitly verifying identity, device posture, context, and authorization on every request.",
  },
  {
    number: 339,
    slug: "audit-logs",
    title: "Audit Logs",
    track: "security-engineering",
    summary:
      "Centralized, tamper-resistant records of who did what, on which resource, when, from where, and with what outcome.",
  },
  {
    number: 340,
    slug: "detection-vs-prevention",
    title: "Detection vs Prevention",
    track: "security-engineering",
    summary:
      "Combining preventive guardrails that block attacks with detective telemetry and SIEM alerts that shrink dwell time.",
  },
  {
    number: 341,
    slug: "security-incident-response",
    title: "Security Incident Response",
    track: "security-engineering",
    summary:
      "Coordinated detection, analysis, containment, eradication, recovery, and post-incident hardening while preserving forensic evidence.",
  },
  {
    number: 342,
    slug: "blast-radius",
    title: "Blast Radius",
    track: "security-engineering",
    summary:
      "Limiting the maximum damage a single compromised identity, pod, or service can cause through isolation and scoped permissions.",
  },
  {
    number: 343,
    slug: "security-headers-csp",
    title: "Security Headers & CSP",
    track: "security-engineering",
    summary:
      "Browser-enforced HTTP defenses including Content-Security-Policy, HSTS, X-Content-Type-Options, Referrer-Policy, and frame-ancestors.",
  },
  {
    number: 344,
    slug: "jwt-pitfalls",
    title: "JWT Pitfalls",
    track: "security-engineering",
    summary:
      "Avoiding classic JWT flaws by enforcing trusted algorithms, signature verification, iss/aud/exp/nbf claims, and revocation.",
  },
  {
    number: 345,
    slug: "phishing-social-engineering",
    title: "Phishing & Social Engineering",
    track: "security-engineering",
    summary:
      "Defending against credential harvesting, vishing, and help-desk manipulation with phishing-resistant MFA and verification workflows.",
  },
  {
    number: 346,
    slug: "cvss-scores",
    title: "CVSS Scores",
    track: "security-engineering",
    summary:
      "Using CVSS severity as one input alongside exploitability, exposure, business criticality, and CISA KEV for risk-based triage.",
  },
  {
    number: 347,
    slug: "patch-management",
    title: "Patch Management",
    track: "security-engineering",
    summary:
      "Risk-based identification, testing, rollout, and runtime verification to ensure vulnerable processes and images are actually replaced.",
  },
  {
    number: 348,
    slug: "sandboxing",
    title: "Sandboxing",
    track: "security-engineering",
    summary:
      "Isolating untrusted code or workloads using seccomp, namespaces, hardened runtimes, or VMs to block host and network access.",
  },
  {
    number: 349,
    slug: "container-security",
    title: "Container Security",
    track: "security-engineering",
    summary:
      "Securing the full container lifecycle across minimal signed images, Pod Security Standards, non-root execution, and runtime detection.",
  },
  {
    number: 350,
    slug: "security-interview-framework",
    title: "Security Interview Framework (R-C-V-T & Key Distinctions)",
    track: "security-engineering",
    summary:
      "Structuring senior security engineering answers with Risk, Controls, Validation, and Trade-offs plus the 10 core security distinctions.",
  },
];
