---
slug: supply-chain-attacks
number: 334
title: Supply Chain Attacks
track: security-engineering
summary: >-
  Defending dependencies, registries, CI/CD pipelines, and build artifacts
  against tampering through isolation, signing, and provenance.
prerequisites: []
related:
  - dependency-pinning
  - sboms
  - container-security
quiz:
  beginner:
    - question: What is a software supply chain attack?
      options:
        - >-
          An attack that compromises trusted components used to build,
          distribute, or deploy software (dependencies, registries, CI/CD,
          container images)
        - An attack targeting only end-user passwords
        - A DDoS flood against a load balancer
        - A physical power outage in a data center
      answer: 0
      explanation: >-
        Attackers compromise upstream libraries, build runners, or artifact
        registries so malicious code ships inside your legitimate, signed
        application.
    - question: >-
        Which control verifies that a container image deployed to production
        was built by your trusted CI pipeline and not tampered with?
      options:
        - Base64-encoding the Dockerfile
        - >-
          Artifact signing and verification (e.g., Sigstore Cosign) paired with
          Kubernetes admission policies
        - Disabling TLS on the registry
        - Using `latest` image tags
      answer: 1
      explanation: >-
        Cryptographic signatures and provenance attestations let admission
        controllers reject unsigned or tampered images before they run.
    - question: >-
        What is "dependency confusion" in package management?
      options:
        - Forgetting to install `node_modules`
        - >-
          An attacker publishing a malicious package with the same name as an
          internal private package to a public registry at a higher version
        - Using two different programming languages in one repo
        - Pinning exact dependency versions in a lockfile
      answer: 1
      explanation: >-
        If a package manager resolves public registries before or alongside
        private ones, it may pull the attacker's higher-version public package.
  intermediate:
    - question: >-
        How do SLSA provenance attestations strengthen CI/CD supply chain
        security?
      options:
        - They compress container layers
        - >-
          They provide verifiable metadata proving which source repo, commit,
          and isolated builder produced an artifact
        - They replace unit tests
        - They store plaintext secrets inside the image
      answer: 1
      explanation: >-
        Provenance lets deployment gates verify not just *who* signed an image,
        but *how* and *from what commit* it was built.
    - question: >-
        Why should CI/CD runners use ephemeral, isolated build environments and
        least-privileged OIDC identities?
      options:
        - To make builds run without internet access
        - >-
          So a malicious PR or compromised build step cannot persist across jobs
          or steal long-lived deployment credentials
        - To allow developers to SSH into production from CI
        - To skip dependency scanning
      answer: 1
      explanation: >-
        Persistent shared runners and static deploy keys allow a single
        compromised PR build to poison future releases or pivot into production.
    - question: >-
        What is the best defense against compromised GitHub Actions or third-party
        CI plugins?
      options:
        - Reference actions by `@main` so you always get the latest code
        - >-
          Pin third-party actions to full immutable commit SHAs, review updates,
          and restrict `GITHUB_TOKEN` permissions to read-only by default
        - Grant `write-all` permissions to every workflow
        - Run untrusted fork PRs with production secrets
      answer: 1
      explanation: >-
        Mutable tags like `@v3` can be force-pushed by an attacker; pinning to
        full 40-character commit SHAs prevents silent upstream tampering.
scenario:
  prompt: >
    Your engineering team builds Docker images in GitHub Actions and pushes them
    to Amazon ECR, where EKS pulls them using `:latest` tags. Third-party
    GitHub Actions are referenced as `@v2`, developers can push directly to ECR
    from laptops, and there is no image signing or dependency scanning.

    Design a supply-chain hardening plan from source commit to EKS admission.
  hints:
    - >-
      Cover pinned CI actions, private registry/lockfiles, SCA + container
      scanning, ephemeral OIDC builds, Cosign signing + SLSA provenance, and
      EKS admission verification (Kyverno/OPA) using immutable digests.
  answer: >
    1. **Source & Dependencies:** Enforce branch protection + code review, pin
    dependencies with lockfiles, configure private registry scoping to block
    dependency confusion, and run automated SCA/malware scanning in CI.

    2. **CI/CD Hardening:** Pin all third-party GitHub Actions to immutable
    commit SHAs, set minimal `GITHUB_TOKEN` permissions, and use OIDC federation
    to push to ECR (removing developer/laptop push access to prod ECR).

    3. **Build Integrity & Signing:** Generate an SBOM and SLSA provenance
    attestation, scan the image for critical CVEs, and sign the image digest
    with Sigstore Cosign (keyless OIDC or KMS key).

    4. **Deployment Enforcement:** Deploy via immutable `@sha256:...` digests
    instead of `:latest`, and enforce a Kubernetes admission policy
    (Kyverno/Gatekeeper) that rejects any pod whose image lacks a valid
    signature from your trusted CI pipeline.
---

## Beginner

**Software supply chain attacks** compromise the trusted components, tools, or pipelines used to build, package, and deploy software—rather than attacking the running application directly.

Attackers commonly target:
- **Open-source dependencies** (typosquatting, hijacked maintainer accounts, dependency confusion).
- **Package registries** (npm, PyPI, Maven, Docker Hub).
- **CI/CD pipelines & build runners** (malicious plugins, leaked deploy tokens, poisoned caches).
- **Container base images & artifact repositories**.

```mermaid
flowchart LR
  Code["Source + Lockfiles"] -->|"1. Branch protection + SCA"| CI["Isolated CI Build"]
  CI -->|"2. Ephemeral OIDC + SHA-pinned plugins"| Sign["SBOM + Cosign Signature"]
  Sign -->|"3. Immutable @sha256 digest"| Admission["K8s Admission Policy (Kyverno)"]
  Admission -->|"4. Verified only"| EKS["Production EKS"]
```

The security of your production application depends directly on the integrity of the entire software delivery process—from the developer's commit and open-source registries through CI/CD runners and container admission. If an attacker poisons a single build step or third-party dependency, even a cleanly written application will ship malicious code straight to your production users.

## Intermediate

Securing the supply chain requires controls across **three stages**:

| Stage | Key Risks | Controls |
| --- | --- | --- |
| **Dependencies** | Malicious packages, typosquatting, dependency confusion | Lockfiles, private registry proxy/scoping, SCA scanning |
| **Build (CI/CD)** | Compromised runners, mutable action tags, stolen deploy keys | Ephemeral runners, SHA-pinned CI actions, OIDC short-lived creds, build isolation |
| **Artifact & Deploy** | Tampered images, `:latest` tag mutation, unverified manual pushes | Immutable digests (`@sha256`), Cosign signing, SLSA provenance, admission control |

### Common Mistakes and Validation
- **Deploying `:latest` or mutable tags:** Even if an image was scanned yesterday, `:latest` can be overwritten before pod restart. Always deploy by immutable digest.
- **Pinning CI actions to `@v3` instead of commit SHA:** If an upstream action maintainer is compromised, `@v3` can be moved to malicious code.
- **Allowing laptops to push to production registries:** Production registries should only accept artifacts built and signed by the isolated CI pipeline.
- **Validation:** Test Kubernetes admission policies by attempting to deploy an unsigned or locally pushed image to staging and confirming the admission controller rejects it, and audit CI workflows automatically for unpinned third-party actions and overly broad workflow tokens.

## Worked Example

Pin third-party CI steps to full commit SHAs, sign the built container digest with Cosign, and enforce signature verification at Kubernetes admission time:

```yaml
# Example Kyverno ClusterPolicy requiring signed ECR images in production
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-ecr-image-signature
spec:
  validationFailureAction: Enforce
  rules:
    - name: verify-cosign-signature
      match:
        any:
          - resources:
              kinds: ["Pod"]
              namespaces: ["prod-*"]
      verifyImages:
        - imageReferences: ["123456789012.dkr.ecr.us-east-1.amazonaws.com/*"]
          attestors:
            - entries:
                - keys:
                    kms: "arn:aws:kms:us-east-1:123456789012:alias/cosign-ci-key"
```
