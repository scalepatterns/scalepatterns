---
slug: waf
number: 74
title: WAF
track: security
summary: >-
  A web application firewall applies HTTP-layer rules to block or challenge
  common malicious patterns such as SQLi, XSS, and bots.
prerequisites:
  - tls
related:
  - ddos-protection
  - sql-injection
  - xss
quiz:
  beginner:
    - question: >-
        At which network layer does a Web Application Firewall (WAF) primarily
        inspect traffic?
      options:
        - 'Layer 7 (HTTP/HTTPS headers, paths, query strings, and request bodies)'
        - Layer 3 (IP packets only)
        - Layer 2 (MAC addresses)
        - Physical fiber-optic signaling
      answer: 0
      explanation: >-
        Unlike traditional L3/L4 firewalls that filter IPs and ports, a WAF
        parses HTTP requests to detect application-layer attacks like SQLi, XSS,
        and credential stuffing.
    - question: >-
        Why should a new WAF rule typically be deployed in 'count'
        (detection/log-only) mode before 'block' mode?
      options:
        - Because WAFs cannot block requests on the first day
        - >-
          To measure false positives against real production traffic before
          accidentally blocking legitimate users
        - To disable TLS decryption
        - To increase database query speed
      answer: 1
      explanation: >-
        Strict WAF rules (like SQLi regexes) often match legitimate inputs such
        as prose containing 'SELECT' or JSON payloads. Running in count mode
        first lets you tune exceptions safely.
    - question: >-
        Can a WAF replace parameterized SQL queries and output encoding in your
        application code?
      options:
        - 'Yes, a WAF catches 100% of injection payloads'
        - 'Yes, if placed in front of a CDN'
        - >-
          No; a WAF is defense-in-depth and can be bypassed by encoding tricks
          or parser differentials, so secure coding is still mandatory
        - Only if the application uses GraphQL
      answer: 2
      explanation: >-
        WAFs provide valuable virtual patching and noise reduction, but
        attackers regularly find parser bypasses. The application itself must
        fix root-cause vulnerabilities.
  intermediate:
    - question: What is a 'parser differential' bypass against a WAF?
      options:
        - When a browser blocks a CORS preflight
        - When two load balancers use different TLS certificates
        - When a SQL database runs out of disk space
        - >-
          When the WAF and the backend application interpret an ambiguous HTTP
          request (e.g., Content-Type, chunked encoding, or Unicode
          normalization) differently, letting a payload slip past
      answer: 3
      explanation: >-
        If a WAF inspects a body as form-encoded while the backend parses it as
        JSON (or normalizes Unicode differently), malicious payloads can evade
        WAF signatures.
    - question: >-
        How do you safely handle a legitimate rich-text endpoint (e.g.,
        `/api/articles`) that triggers a managed SQLi/XSS WAF rule?
      options:
        - >-
          Scope a narrow exception (bypassing only the specific rule ID on that
          specific path/field) while keeping other protections active
        - Turn off the entire WAF globally
        - Ask users not to type SQL keywords in articles
        - Switch the endpoint to HTTP port 80
      answer: 0
      explanation: >-
        Surgical scoping—excluding only the colliding rule on the exact URI path
        or JSON field—preserves WAF protection for the rest of the application.
    - question: What is 'virtual patching' with a WAF?
      options:
        - Installing OS kernel updates automatically
        - >-
          Using a targeted WAF rule to block exploitation of a newly disclosed
          vulnerability immediately while the engineering team builds and
          deploys the code fix
        - Replacing a broken TLS certificate
        - Rewriting SQL queries inside the load balancer
      answer: 1
      explanation: >-
        Virtual patching buys time during zero-day or urgent CVE incidents by
        blocking known exploit patterns at the edge before a code deploy is
        ready.
scenario:
  prompt: >
    You enable the OWASP Core Rule Set (CRS) on your CDN's WAF in `Block` mode
    for `api.example.com`. Ten minutes later, customer support reports that
    users cannot save blog comments containing words like "select" or "union",
    and mobile app uploads to `/api/v1/receipts` are failing with `403
    Forbidden`.

    Explain what went wrong and walk through how you would stabilize production
    and tune the WAF properly.
  hints:
    - >-
      Think about rollout mode (`Count` vs. `Block`), anomaly scoring, and
      surgical rule exclusions.
    - >-
      Consider why binary/multipart uploads trigger body-inspection size limits
      or false positives.
  answer: >
    1. **Immediate stabilization:** Switch the newly enabled CRS rule group from
    `Block` to `Count` (log-only) mode immediately to restore legitimate user
    traffic while keeping visibility.

    2. **Analyze WAF logs:** Inspect the `403` events to identify the exact
    triggered rule IDs, matched request fields (`ARGS:comment`, `REQUEST_BODY`),
    and anomaly scores.

    3. **Tune surgical exceptions:**
       - For `/api/v1/comments`, tune or exclude the specific SQLi rule IDs on `ARGS:comment` only (while ensuring the backend uses parameterized SQL and HTML sanitization).
       - For `/api/v1/receipts`, configure binary/multipart body handling or raise/bypass body inspection on `multipart/form-data` image payloads while enforcing strict `Content-Type` and file-size limits.
    4. **Re-enable in `Block` mode gradually:** Tune the anomaly score
    threshold, verify zero false positives in `Count` mode over 24–48 hours, and
    then re-enable `Block` mode.
---

## Beginner

A **Web Application Firewall (WAF)** sits at the HTTP/HTTPS edge (in front of your load balancer or inside your CDN) and inspects incoming requests for malicious patterns—such as SQL injection, cross-site scripting (XSS), path traversal, and automated scanner/bot traffic—before they reach your application servers.

**Analogy:** A WAF is like airport security screening bags before passengers board the plane. It catches obvious prohibited items (known attack signatures and bots) at the gate, though you still lock the cockpit door (secure coding in the app itself) in case something slips through.

```mermaid
flowchart TD
  Client["Client Request (HTTPS)"] --> WAF["WAF (Inspects Headers, URI, Body)"]
  WAF -- "Matches block rule / high anomaly score" --> Block["403 Forbidden or Challenge"]
  WAF -- "Clean or Count-mode match" --> Origin["Origin API / App"]
  WAF -- "Logs rule ID + matched field" --> SIEM["Security Logs / Metrics"]
```

### When to use a WAF
- **Defense-in-depth and virtual patching:** Quickly block exploit attempts against a newly disclosed framework CVE while your team prepares a code fix.
- **Bot and scanner noise reduction:** Filter automated vulnerability scanners, credential stuffers, and L7 abuse before they consume app CPU or DB connections.

### When not to rely on a WAF alone
- **Replacing secure code:** A WAF cannot fix broken authorization (IDOR), flawed business logic, or unparameterized SQL—it only reduces noise and buys time.

## Intermediate

Operating a WAF in production is a continuous balance between **catch rate (true positives)** and **false positives** that break legitimate users.

### Trade-offs and failure modes
- **False positives on rich inputs:** Signature rules (like OWASP CRS) often flag normal English ("select the union of..."), source code snippets, or large JSON/multipart payloads. Always roll out new rules in **Count** mode first.
- **Body inspection limits:** Most managed WAFs only inspect the first 8–128 KB of a request body; attackers can pad payloads past the inspection limit unless your origin also rejects oversized bodies or validates strictly.
- **Parser differentials:** If the WAF parses a request differently from your backend (e.g., duplicate query parameters, non-standard `Content-Type`, or chunked encoding), an attacker can smuggle payloads past the WAF.
- **Latency & TLS decryption:** The WAF must terminate TLS to inspect HTTP payloads, adding a small edge latency (typically 1–5 ms).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Rule action mode | `Count` -> `Challenge` -> `Block` | Safely validates rules before blocking real users |
| Anomaly score threshold | `5` (strict) to `15` (permissive) | Blocks only when multiple weak signals fire together |
| Max inspected body size | `16–128 KB` | Bounds WAF memory/CPU while covering typical API JSON |
| Rate-based rule window | `60–300 seconds` | Throttles brute-force logins and scraping per IP/ASN |

### Common mistakes
- **Turning on `Block` mode on day one:** Almost always causes an immediate customer-facing outage from false positives.
- **Disabling the entire WAF when one endpoint breaks:** Instead, exclude only the specific rule ID on the specific path/parameter.
- **Allowing origin IP bypass:** If attackers discover your origin server's public IP, they can connect directly and bypass the CDN/WAF completely. Lock origin ingress to WAF IP ranges or mTLS.

## Worked Example

A WAF rule + false-positive tuning example (using ModSecurity/OWASP CRS-style syntax):

```apache
# 1. Virtual patch: Block Log4j-style JNDI lookup attempts in any header or body
SecRule REQUEST_HEADERS|REQUEST_BODY "@rx \$\{jndi:(ldap|rmi|dns):" \
  "id:100100,phase:2,deny,status:403,log,msg:'Blocked JNDI injection attempt'"

# 2. False-positive tuning:
# Users posting technical articles to /api/v1/articles legitimately write SQL words
# like "SELECT" and "UNION" in the JSON body field `content`.
# Disable ONLY SQLi rule 942100 for that specific URI, keeping all other rules active.
SecRule REQUEST_URI "@beginsWith /api/v1/articles" \
  "id:100101,phase:1,pass,nolog,ctl:ruleRemoveTargetById=942100;ARGS:content"
```

1. **Targeted virtual patch (`100100`):** Blocks a specific high-confidence exploit pattern immediately at the edge.
2. **Surgical exclusion (`100101`):** Removes rule `942100` *only* for `ARGS:content` on `/api/v1/articles`—never globally—so XSS rules and all other endpoints remain fully protected.
3. **Origin protection:** Pair this with firewall rules on the origin load balancer allowing port `443` traffic only from the WAF's egress IP ranges.
