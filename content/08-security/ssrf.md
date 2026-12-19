---
slug: ssrf
number: 80
title: SSRF
track: security
summary: >-
  Server-side request forgery exploits a server's ability to fetch
  attacker-influenced URLs, potentially reaching internal metadata or services.
prerequisites:
  - iam
related:
  - waf
  - secrets-management
  - tls
quiz:
  beginner:
    - question: What is Server-Side Request Forgery (SSRF)?
      options:
        - >-
          Tricking a backend server into making HTTP/network requests to an
          unintended destination chosen by an attacker (such as internal
          services or cloud metadata)
        - Tricking a browser into submitting a form with cookies
        - Injecting SQL into a login query
        - Flooding a firewall with UDP packets
      answer: 0
      explanation: >-
        Because backend servers sit inside private VPCs and can reach internal
        endpoints like `169.254.169.254` or `10.0.0.0/8`, letting users supply
        arbitrary URLs lets attackers pivot inside your network.
    - question: >-
        Why is `http://169.254.169.254/latest/meta-data/` a high-value target in
        cloud SSRF attacks?
      options:
        - It contains the user's browser cookies
        - >-
          It serves the Instance Metadata Service (IMDS), which can expose
          temporary IAM role credentials to workloads on the host
        - It hosts the public DNS root zone
        - It stores TLS private keys for all customers
      answer: 1
      explanation: >-
        Cloud IMDSv1 responds to simple GET requests from the instance with IAM
        role credentials unless IMDSv2 (session-token required) is enforced.
    - question: >-
        Which approach is strongest for preventing SSRF when your server must
        fetch external URLs?
      options:
        - Checking if the URL string contains `localhost`
        - Enabling CORS on the server
        - >-
          Enforcing an exact domain/IP allowlist, blocking private/link-local IP
          ranges after DNS resolution, and disabling HTTP redirects
        - 'Requiring `Content-Type: application/json`'
      answer: 2
      explanation: >-
        String checks are easily bypassed (`127.1`, `0.0.0.0`, IPv6 `::1`, or
        302 redirects). Defense requires resolving DNS, validating the
        destination IP is public, and blocking redirects.
  intermediate:
    - question: What is a DNS rebinding (TOCTOU) attack against an SSRF filter?
      options:
        - TLS refuses to verify the hostname
        - The attacker steals the DNS registrar password
        - The server caches DNS records for 30 days
        - >-
          The attacker's domain resolves to a public IP during the validation
          check, then changes its DNS answer (0s TTL) to `127.0.0.1` or
          `169.254.169.254` right before the HTTP client connects
      answer: 3
      explanation: >-
        If you validate `dns.lookup(host)` and then pass the hostname string to
        `fetch(url)`, `fetch` resolves DNS a *second* time. Connect directly to
        the validated IP (or use an egress proxy that enforces IP rules at
        connect time).
    - question: How does IMDSv2 mitigate SSRF credential theft on cloud VMs?
      options:
        - >-
          It requires a `PUT` request with a
          `X-aws-ec2-metadata-token-ttl-seconds` header to obtain a session
          token before reading metadata, blocking simple `GET` SSRF and open
          proxies
        - It moves metadata to port 443
        - It encrypts the VM's root disk
        - It disables outbound internet access
      answer: 0
      explanation: >-
        Most SSRF vectors only allow `GET` requests without custom headers, so
        requiring a `PUT` + custom token header blocks IMDSv1-style credential
        exfiltration.
    - question: >-
        Why should an SSRF-protected fetcher disable automatic HTTP 301/302
        redirects?
      options:
        - Redirects break TLS 1.3
        - >-
          An attacker's allowed public URL can return `302 Found` pointing to
          `http://169.254.169.254/`, tricking the HTTP client into following it
          internally
        - HTTP clients cannot parse 302 headers
        - Redirects bypass DNS completely
      answer: 1
      explanation: >-
        If redirects are followed automatically without re-validating the
        `Location` target, any open redirect or attacker-controlled server
        bypasses the initial URL check.
scenario:
  prompt: >
    Your app has a "Fetch link preview" endpoint `POST /api/preview` that takes
    `{ "url": "..." }` and runs `await fetch(url)` from an API pod inside your
    private VPC. A pentester uses it to hit
    `http://169.254.169.254/latest/meta-data/iam/security-credentials/` and also
    scans internal Redis on `http://10.0.4.12:6379/`.

    Design a complete fix covering application validation, HTTP client behavior,
    and infrastructure/IMDS controls.
  hints:
    - >-
      Think about DNS rebinding, HTTP redirects, private IPv4/IPv6 CIDR blocks,
      and IMDSv2.
    - >-
      Consider running untrusted outbound fetches through a dedicated isolated
      egress proxy.
  answer: >
    1. **Application URL & IP validation:** Allow only `https:` (or `http:` if
    required) on ports `443`/`80`. Resolve DNS once, reject all private,
    loopback, link-local, and multicast IPs (`127.0.0.0/8`, `10.0.0.0/8`,
    `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`,
    `fe80::/10`), and connect to the validated IP (with `Host` header + TLS SNI)
    to prevent DNS rebinding.

    2. **Disable automatic redirects:** Set `redirect: "manual"` (or re-validate
    every `Location` hop).

    3. **Infrastructure isolation:** Route link-preview fetches through a
    dedicated egress proxy/sandbox outside the private VPC (with Kubernetes
    `NetworkPolicy` blocking pod egress to `10.0.0.0/8` and
    `169.254.169.254/32`).

    4. **Enforce IMDSv2:** Require IMDSv2 (`http-tokens: required`, hop limit
    `1` for containers) so pods cannot read host metadata even if an egress rule
    is misconfigured.
verifiedAt: "2026-12-02"
sources:
  - title: "Server-Side Request Forgery Prevention Cheat Sheet"
    org: "OWASP"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html"
    type: "standard"
    verifiedAt: "2026-12-02"
  - title: "Configure the Instance Metadata Service (IMDSv2)"
    org: "AWS"
    url: "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html"
    type: "official-doc"
    verifiedAt: "2026-12-02"
---

## Beginner

**Server-Side Request Forgery (SSRF)** happens when an attacker can influence a URL that your backend server fetches—such as webhook callbacks, link-preview scrapers, PDF generators, or image importers—causing the server to send requests to internal services, localhost ports, or cloud metadata endpoints that are unreachable from the public internet.

**Analogy:** You are standing outside a locked office building and ask a friendly security guard inside the lobby to "go fetch the file from Room 101 (the vault) and read it to me." Because the guard is already inside the building, they can reach rooms you cannot.

```mermaid
flowchart TD
  Attacker["Attacker sends url=http://169.254.169.254/..."] --> App["Backend Fetcher"]
  App -- "Vulnerable: direct fetch" --> IMDS["Cloud Metadata / Internal VPC"]
  App -- "Fixed: allowlist + public-IP check + no redirects" --> Egress["Isolated Egress Proxy"]
  Egress -- "Only public HTTPS allowed" --> Web["External Website"]
```

### When SSRF risk arises
- **User-supplied URLs:** Webhooks, OAuth dynamic registration, RSS/feed readers, link previews, and HTML-to-PDF renderers.
- **File imports by URL:** Importing avatars, CSVs, or XML/SVG documents from remote URLs.

### When SSRF risk is low
- **Static or allowlisted integrations:** Calling a hardcoded vendor URL or selecting from a fixed enum of partner domains.

## Intermediate

Naive SSRF filters (like checking `if (url.includes("localhost"))`) are notoriously easy to bypass using alternative IP notations (`http://2130706433/`, `http://0.0.0.0/`, `http://[::1]/`), DNS records pointing to `127.0.0.1`, HTTP `302` redirects, or DNS rebinding.

### Trade-offs and failure modes
- **Allowlist vs. Blocklist:** If your feature only needs to talk to specific partners (e.g., `hooks.slack.com`), use an **allowlist**—it is vastly stronger than blocking private IP ranges. When arbitrary public URLs are required (link previews), combine strict IP blocklisting with network isolation.
- **DNS rebinding (TOCTOU):** Resolving a hostname to check its IP and then calling `fetch(hostname)` leaves a race window where a 0-second TTL DNS record flips from a public IP to `169.254.169.254`. Connect using the resolved IP directly or enforce the IP check inside your HTTP agent's socket `lookup` hook.
- **Redirects & non-HTTP schemes:** Attackers use `302 Found` to redirect from an allowed public server to an internal IP, or supply `file:///etc/passwd` or `gopher://` schemes. Restrict schemes to `https:`/`http:` and disable automatic redirects.
- **Blind SSRF:** Even if the server does not return the response body to the attacker, timing differences or out-of-band DNS/HTTP callbacks still let attackers scan internal ports and trigger internal state changes.

### Tunable knobs

| Control | Recommended setting | Purpose |
| --- | --- | --- |
| Allowed schemes | `https:` (or `http:`, `https:`) | Blocks `file://`, `gopher://`, `ftp://` |
| Redirect handling | `manual` (0 redirects or re-validated) | Prevents redirect-to-internal bypass |
| Request timeout & max bytes | `3–5 seconds`, `1–5 MB` | Prevents slowloris/memory exhaustion from malicious servers |
| Cloud IMDS | `IMDSv2 required`, hop limit `1` | Blocks container/SSRF access to host IAM credentials |

### Common mistakes
- **Checking the URL string instead of the resolved IP:** `http://localtest.me` resolves to `127.0.0.1` without containing "localhost" or "127".
- **Allowing IPv6 or IPv4-mapped IPv6 (`::ffff:169.254.169.254`):** Block both IPv4 and IPv6 private/link-local ranges.
- **Running untrusted fetchers inside the main private VPC:** Always isolate outbound user-URL fetchers behind a dedicated egress proxy with `NetworkPolicy`/firewall rules denying RFC1918 and link-local CIDRs.

## Worked Example

Vulnerable URL fetcher next to a hardened fetcher that validates scheme, port, and resolved IP (preventing DNS rebinding) and disables redirects:

```typescript
import dns from "node:dns/promises";
import net from "node:net";

// VULNERABLE: Directly fetches any user-supplied URL, following redirects to internal IPs
async function fetchPreviewVulnerable(userUrl: string) {
  return fetch(userUrl);
}

// FIXED: Validate scheme, port, resolved IP, and disable automatic redirects
function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) || // Cloud IMDS link-local
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  // Block IPv6 loopback, link-local (fe80::/10), and unique-local (fc00::/7)
  const lower = normalized.toLowerCase();
  return lower === "::1" || lower === "::" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd");
}

export async function fetchPreviewSafe(userUrl: string) {
  const parsed = new URL(userUrl);
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS is allowed");
  if (parsed.port && parsed.port !== "443") throw new Error("Only port 443 is allowed");

  // Resolve once and verify all returned A/AAAA records are public
  const records = await dns.lookup(parsed.hostname, { all: true });
  if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new Error("Blocked private or reserved destination IP");
  }

  // In production, route through an isolated egress proxy or custom undici/https Agent
  // whose lookup() returns only the pre-validated IP above, and disable redirects:
  return fetch(parsed.toString(), {
    redirect: "manual",
    signal: AbortSignal.timeout(3000),
  });
}
```
