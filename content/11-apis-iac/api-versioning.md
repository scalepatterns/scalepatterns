---
slug: api-versioning
number: 102
title: API Versioning
track: apis-iac
summary: >-
  API versioning lets clients evolve without immediate breakage during breaking
  contract changes.
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 8594: The Sunset HTTP Header Field"
    org: "IETF"
    url: "https://www.rfc-editor.org/info/rfc8594"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "RFC 9110: HTTP Semantics"
    org: "IETF"
    url: "https://www.rfc-editor.org/info/rfc9110"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "RFC 1123: Requirements for Internet Hosts — Application and Support"
    org: "IETF"
    url: "https://www.rfc-editor.org/info/rfc1123"
    type: "standard"
    verifiedAt: "2026-12-04"
prerequisites:
  - api-gateways
related:
  - schema-versioning
  - semantic-versioning
  - webhooks
quiz:
  beginner:
    - question: >-
        What is the best first strategy before creating a brand-new /v2 API
        version?
      options:
        - Delete all existing endpoints and force clients to rewrite
        - Change HTTP methods from GET to POST
        - >-
          Prefer backward-compatible additive changes (such as adding optional
          fields) so existing clients keep working
        - Require every client to upgrade within 24 hours
      answer: 2
      explanation: >-
        Additive, backward-compatible evolution avoids forcing clients to
        migrate and prevents maintaining duplicate API versions unnecessarily.
    - question: Which of the following is a breaking API change?
      options:
        - Adding a new optional property to a JSON response object
        - Improving server-side query performance
        - 'Adding a new, separate endpoint'
        - >-
          Renaming or removing a required field in a JSON response, or changing
          a field's type
      answer: 3
      explanation: >-
        Renaming, removing, or changing the data type of an existing field
        breaks clients that deserialize or validate against the original
        contract.
    - question: 'What is the main advantage of URI path versioning (e.g., /v1/orders)?'
      options:
        - >-
          It is explicit, easy to route at API gateways, and trivial to test in
          browsers or curl
        - It hides the version from logs and caches
        - It eliminates the need for deprecation policies
        - It automatically converts JSON to Protobuf
      answer: 0
      explanation: >-
        URI versioning makes the contract version immediately visible in URLs,
        CDN cache keys, access logs, and gateway routing rules.
  intermediate:
    - question: >-
        When using header-based or media-type versioning (e.g., Accept:
        application/vnd.api+json;version=2), what HTTP header must responses
        include for shared caches/CDNs?
      options:
        - 'Cache-Control: public-forever'
        - 'Vary: Accept (or the custom version header)'
        - 'X-Powered-By: v2'
        - 'Access-Control-Allow-Origin: *'
      answer: 1
      explanation: >-
        Without `Vary`, a CDN or reverse proxy may cache a v2 response and serve
        it to a v1 client requesting the same URL.
    - question: >-
        What is the 'Expand and Contract' or 'Transformer/Adapter' pattern for
        maintaining multiple API versions?
      options:
        - Copying the entire codebase into two separate Git repositories
        - Disabling authentication on /v1
        - >-
          Running one canonical internal implementation and translating older
          versioned requests/responses at the edge or controller layer
        - Shutting down /v1 without warning
      answer: 2
      explanation: >-
        Translating v1 payloads to/from the canonical internal model avoids
        duplicating business logic across N versions.
    - question: What is a responsible deprecation lifecycle for retiring /v1?
      options:
        - Return 404 immediately after deploying /v2
        - Keep /v1 unpatched forever with no monitoring
        - Silently redirect /v1 to /v2 even though schemas differ
        - >-
          Announce sunset dates, emit Sunset/Deprecation headers, track v1
          traffic by client, notify remaining callers, and brownout before final
          removal
      answer: 3
      explanation: >-
        Observing per-client usage, communicating clear timelines with standard
        `Deprecation`/`Sunset` headers, and running scheduled brownouts prevent
        surprise customer outages.
scenario:
  prompt: >
    Your public REST API `/v1/invoices` returns `"amount": 1999` (cents as
    integer) and `"status": "paid"`.

    Mobile apps (which users update slowly over months) and enterprise B2B
    partners rely on `/v1/invoices`.

    Product now wants `"amount"` returned as an object `{"cents": 1999,
    "currency": "USD"}` and `"status"` split into `"payment_status"` and
    `"fulfillment_status"`.


    Design a versioning and migration strategy that avoids breaking mobile and
    B2B clients.
  hints:
    - Decide whether to evolve additively or introduce `/v2/invoices`.
    - >-
      Think about `Deprecation`/`Sunset` headers, per-client telemetry, and
      avoiding duplicated business logic.
  answer: >
    - **Why `/v1` cannot be mutated:** Changing `amount` from an integer to an
    object and removing `status` are breaking changes that will crash mobile
    apps and B2B parsers.


    **Recommended plan**

    1. **Option A (Additive, if acceptable):** Keep `amount` and `status`
    untouched in `/v1/invoices` and add `amount_detail` +
    `payment_status`/`fulfillment_status` as new fields—zero version bump
    needed.

    2. **Option B (Explicit `/v2/invoices` if a clean contract is required):**
       - Introduce `/v2/invoices` backed by the **same core service**, using a thin edge/controller adapter to serialize `/v1` responses from the canonical model.
       - Publish migration guides and emit `Deprecation: true` and `Sunset: <RFC 1123 date>` headers on `/v1` responses.
       - Track `/v1` usage by API key / mobile app version, proactively contact remaining B2B partners, and run short scheduled brownouts before retiring `/v1` once traffic drops below threshold.
---

## Beginner

**API versioning** is the practice of managing breaking changes to an API's contract—URLs, request parameters, response fields, or status codes—so existing clients do not break when the server evolves.

**Analogy:** When a power company updates plug shapes in new buildings, it does not immediately rip out every old outlet in the city. It supports both or provides adapters for a transition period until everyone has upgraded.

```mermaid
flowchart TD
  Change["Proposed API Change"] --> Breaking{"Is it backward compatible?"}
  Breaking -- "Yes: add optional field or endpoint" --> Evolve["Evolve in place without new version"]
  Breaking -- "No: rename, remove, or change type" --> Version["Introduce new version e.g. /v2"]
  Version --> Adapter["Keep /v1 via compatibility adapter"]
  Adapter --> Sunset["Announce Sunset header and migrate clients"]
```

### Common versioning styles
- **URI path (`/v1/orders`, `/v2/orders`):** Explicit, easy to route, and cache-friendly. Most common for public REST APIs.
- **Header or media type (`Accept: application/vnd.myapi.v2+json`):** Keeps URLs clean, but harder to test in a browser and requires `Vary` headers for caching.
- **Date-based versions (`Stripe-Version: 2026-01-15`):** Popular for developer platforms with frequent incremental changes and per-account pinned versions.

## Intermediate

The best API version is often **the one you never had to create**. Every active API version multiplies testing, documentation, security patching, and support surface.

### Trade-offs and failure modes
- **Codebase duplication:** Forking controllers and business logic into `v1/` and `v2/` folders causes bug fixes to drift. Instead, maintain one canonical domain model and translate older versions at the boundary.
- **CDN cache poisoning with header versioning:** If `/orders` returns different schemas based on an `Accept` or `API-Version` header without `Vary: API-Version`, caches will serve `v2` JSON to `v1` clients.
- **Zombie versions:** Without per-client version metrics and a clear deprecation policy, `/v1` lives forever because nobody knows who still calls it.
- **Silent breaking changes:** Tightening validation (making an optional field required), changing date formats, or altering error codes are all breaking changes even if field names stay the same.

### Versioning approaches compared

| Approach | Cacheability | Discoverability | Operational overhead | Best fit |
| --- | --- | --- | --- | --- |
| Additive evolution | High | High | Lowest | Most internal & SaaS APIs |
| URI path (`/v1`, `/v2`) | High (URL key) | Very high | Medium | Public REST APIs |
| Header / Media type | Needs `Vary` | Lower | Medium | Strict RESTful hypermedia APIs |
| Date-pinned (`YYYY-MM-DD`) | Needs `Vary` | Medium | High (adapter chain) | Rapidly evolving developer platforms |

### Common mistakes
- **Bumping the major version for additive fields:** Adding an optional JSON field should not require `/v2`; clients should ignore unknown fields.
- **Breaking undocumented behavior:** Clients often depend on default sort order, pagination limits, or exact error messages—treat them as part of your contract.
- **Retiring a version without telemetry:** Always log client ID / user-agent per version before announcing a sunset date.

## Worked Example

Below is a comparison of **additive evolution** (no version bump) versus **URI/header versioning** with a compatibility adapter in Express/TypeScript.

```typescript
// Canonical internal domain model
interface Invoice {
  id: string;
  amountCents: number;
  currency: string;
  paymentStatus: "paid" | "open";
  fulfillmentStatus: "shipped" | "pending";
}

// 1. Additive evolution on /v1/invoices (NO breaking change)
function serializeV1Additive(inv: Invoice) {
  return {
    id: inv.id,
    amount: inv.amountCents, // preserved for old clients
    status: inv.paymentStatus, // preserved for old clients
    // New additive fields: old clients ignore, new clients adopt
    amount_detail: { cents: inv.amountCents, currency: inv.currency },
    payment_status: inv.paymentStatus,
    fulfillment_status: inv.fulfillmentStatus,
  };
}

// 2. Explicit /v2/invoices + /v1/invoices adapter with Sunset headers
function handleGetInvoice(req: { path: string; headers: Record<string, string> }, res: any, inv: Invoice) {
  const isV2 = req.path.startsWith("/v2/") || req.headers["api-version"] === "2";

  if (isV2) {
    return res.json({
      id: inv.id,
      amount: { cents: inv.amountCents, currency: inv.currency },
      payment_status: inv.paymentStatus,
      fulfillment_status: inv.fulfillmentStatus,
    });
  }

  // Tell v1 callers when this version will retire
  res.setHeader("Deprecation", "true");
  res.setHeader("Sunset", "Wed, 01 Oct 2026 00:00:00 GMT");
  res.setHeader("Vary", "API-Version");
  return res.json({
    id: inv.id,
    amount: inv.amountCents,
    status: inv.paymentStatus,
  });
}
```
