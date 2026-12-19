---
slug: sboms
number: 336
title: SBOMs (Software Bill of Materials)
track: security-engineering
summary: >-
  Structured inventories (SPDX, CycloneDX) of OS packages and libraries used to
  rapidly identify affected apps during CVE disclosures.
prerequisites:
  - dependency-pinning
related:
  - supply-chain-attacks
  - patch-management
  - container-security
quiz:
  beginner:
    - question: What is a Software Bill of Materials (SBOM)?
      options:
        - >-
          A structured, machine-readable inventory of software components,
          versions, and their relationships inside an application or container
        - A cloud billing invoice
        - A list of employee passwords
        - A firewall rule table
      answer: 0
      explanation: >-
        Like an ingredients label on food, an SBOM lists every OS package,
        library, and dependency version shipped in an artifact.
    - question: What are the two most common industry-standard SBOM formats?
      options:
        - JSON-LD and YAML
        - SPDX and CycloneDX
        - CSV and PDF
        - XML-RPC and SOAP
      answer: 1
      explanation: >-
        SPDX (Linux Foundation / ISO) and CycloneDX (OWASP) are the standard
        machine-readable SBOM formats.
    - question: How does an SBOM help when a critical zero-day CVE (like Log4Shell) is disclosed?
      options:
        - It automatically patches the running server
        - >-
          Security teams can query their centralized SBOM inventory to
          immediately see which applications and container images contain the
          affected package and version
        - It blocks all internet traffic
        - It encrypts the container registry
      answer: 1
      explanation: >-
        Without SBOMs, teams waste days grepping repos or rebuilding images just
        to find out where a vulnerable library is deployed.
  intermediate:
    - question: >-
        Does generating an SBOM by itself make an application secure?
      options:
        - Yes, SBOMs block exploits at runtime
        - >-
          No; an SBOM provides visibility—vulnerability matching, integrity
          verification, prioritization, and patching are separate activities
        - Yes, SBOMs remove unused packages
        - Yes, SBOMs replace IAM policies
      answer: 1
      explanation: >-
        An SBOM is an inventory; its value comes from integrating it with CVE
        matching, VEX/exploitability triage, and remediation workflows.
    - question: >-
        Why is generating an SBOM from the built container image/artifact
        better than only scanning `package.json`?
      options:
        - It is slower
        - >-
          The final container image also includes OS packages (OpenSSL, glibc,
          apt/apk packages) and compiled binaries not listed in `package.json`
        - "`package.json` does not list versions"
        - Container images cannot contain OS packages
      answer: 1
      explanation: >-
        Runtime vulnerabilities often live in base-image OS libraries (like
        OpenSSL or curl) rather than application-level manifests.
    - question: >-
        What is VEX (Vulnerability Exploitability eXchange) in relation to
        SBOMs?
      options:
        - A type of container runtime
        - >-
          A companion attestation stating whether a specific CVE present in an
          SBOM is actually exploitable or not affected in that product
        - A password hashing algorithm
        - A replacement for TLS
      answer: 1
      explanation: >-
        VEX helps cut through CVE noise by documenting when a flagged component
        is unreachable or mitigated in your build.
scenario:
  prompt: >
    A critical vulnerability in `openssl` / `libcurl` is announced Friday
    afternoon. Your organization runs 120 microservices on EKS across multiple
    languages (Node, Python, Go), and currently has no centralized inventory of
    what libraries or OS packages are inside running containers.

    Explain how you would implement SBOM generation, storage, and CVE
    correlation in CI/CD so future disclosures take minutes instead of days.
  hints:
    - >-
      Generate CycloneDX/SPDX SBOMs per container build (e.g., Syft/Trivy),
      attach/attest them to the OCI registry or store in Dependency-Track/Guac,
      and correlate against running image digests in EKS.
  answer: >
    1. **CI Generation:** Add an SBOM generation step (e.g., `syft` or `trivy
    sbom`) after every container build, outputting **CycloneDX** or **SPDX**
    JSON covering both OS packages and language dependencies.

    2. **Storage & Attestation:** Attach the SBOM as a signed OCI attestation
    alongside the image in ECR (via Cosign) and ingest it into a centralized
    inventory (e.g., OWASP Dependency-Track or GUAC) tagged with the image
    digest and service owner.

    3. **Runtime Correlation & Response:** Query the centralized SBOM store
    filtered to **currently running EKS image digests** (via Kubernetes API) to
    instantly list every affected service, its owner, and its exact package
    version, then trigger targeted patch rebuilds.
---

## Beginner

A **Software Bill of Materials (SBOM)** is a structured, machine-readable inventory of all software components, versions, and relationships inside an application or container image.

When a new critical CVE is announced (for example, in OpenSSL, Log4j, or a widely used npm package), organizations without SBOMs scramble to inspect hundreds of repositories and running containers. With SBOMs, security teams can query their inventory in seconds to identify exactly which services are affected.

```mermaid
flowchart LR
  Build["Container Build (CI)"] --> Syft["Generate SBOM (SPDX / CycloneDX)"]
  Syft --> Store["Central SBOM Store + Signed OCI Attestation"]
  CVE["New CVE Disclosed"] --> Query["Correlate CVE vs Running SBOMs"]
  Store --> Query
  Query --> Alert["Pinpoint Affected Services & Owners"]
```

The two standard SBOM formats are **SPDX** and **CycloneDX**. Both provide machine-readable schemas so security scanners, compliance tools, and asset inventories can ingest component data uniformly across Node, Python, Go, Java, and container OS layers without brittle custom parsers, manual spreadsheets, or ad-hoc guesswork.

## Intermediate

An SBOM provides **visibility**, not protection on its own. Vulnerability assessment, integrity verification, and remediation are separate activities built on top of that visibility.

### Best Practices for Production SBOMs
- **Generate at build time on the final artifact:** Scanning only `package.json` misses OS-level libraries (`glibc`, `openssl`, `zlib`) inside your container base image.
- **Include Package URLs (`purl`):** Standardized identifiers (like `pkg:npm/express@4.19.2` or `pkg:apk/alpine/openssl@3.1.4`) make automated CVE matching reliable across tools.
- **Correlate with what is actually running:** Keep track of which image digests are currently deployed in production EKS clusters so you prioritize live exposure over archived builds.
- **Pair with VEX when triaging:** Vulnerability Exploitability eXchange (VEX) documents when a component is present in the SBOM but unreachable or mitigated.

### Common Mistakes and Validation
- **Generating SBOMs and throwing them away as CI logs:** Store SBOMs in a searchable system (like Dependency-Track) or attach them as signed OCI attestations to the container image.
- **Ignoring transitive dependencies:** Ensure your SBOM tool resolves the full dependency tree, not just direct dependencies.
- **Validation:** Periodically run a mock CVE query against your SBOM store for a known library (e.g., `openssl`) and verify it returns every running EKS service and owner within minutes.

## Worked Example

Generate a CycloneDX SBOM for a container image in CI, attach it as an attestation, and scan it for vulnerabilities:

```bash
# 1. Generate a CycloneDX SBOM from the built container image
syft 123456789012.dkr.ecr.us-east-1.amazonaws.com/orders-api@sha256:abc123... \
  -o cyclonedx-json=sbom.cdx.json

# 2. Scan the SBOM directly with Grype or Trivy (fast, repeatable even weeks later)
grype sbom:./sbom.cdx.json --fail-on high

# 3. Attach the SBOM as a signed attestation to the OCI image
cosign attest --predicate sbom.cdx.json --type cyclonedx \
  123456789012.dkr.ecr.us-east-1.amazonaws.com/orders-api@sha256:abc123...
```
