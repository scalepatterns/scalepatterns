# Content Authoring & Anti-Hallucination Rules (`content/`)

These rules are mandatory for every AI agent creating, updating, or reviewing topic files under `content/`.

## 1. Retrieve Primary Sources Before Writing

- **Never write protocol details, security recommendations, RFC/NIST/CWE/OWASP identifiers, CLI flags, config keys, or framework APIs from memory alone.**
- Before authoring or editing technical claims in a topic, fetch or read the authoritative primary documentation (e.g., IETF RFCs, WHATWG/W3C specs, OWASP Cheat Sheets, NIST SPs, Google SRE Book, AWS Builders' Library, or official library/database docs).
- Only cite URLs you directly retrieved and verified during the session. Every URL in `sources` must use `https://` and belong to an authoritative domain in `src/lib/sources.ts`.

## 2. Cite Sources & Date Verification in Frontmatter

- Every new or updated topic must populate:
  - `verifiedAt`: `"YYYY-MM-DD"`
  - `sources`: at least 2 entries (`title`, `org`, `url`, `type`, `verifiedAt`) pointing to primary industrial or standards-body references.
- Never invent paper titles, arXiv IDs, RFC numbers, CVE/CWE IDs, or URLs.

## 3. Separate Specs, Heuristics, and Illustrative Examples

- **Specification Facts** (e.g., CORS `Access-Control-Allow-Credentials` forbids `*`, HTTP `429` + `Retry-After`) must strictly match the cited primary specification.
- **Production Heuristics** (*Tunable knobs* tables, typical backoff/pool/cache ranges) must be presented as typical engineering ranges with trade-offs—not immutable constants.
- **Illustrative Scenarios & Quizzes** must be clearly framed as hypothetical examples and must never present fabricated percentages or benchmarks as measured industry fact.

## 4. Quiz & Worked Example Rigor

- Check every quiz distractor to ensure it is genuinely false or inappropriate in the stated context (avoid vague "always/never" absolutes that fail under edge cases).
- Security topics must show vulnerable code only immediately paired with the safe fix.
- Keep `## Worked Example` code blocks syntactically valid (valid JSON, YAML, TypeScript/JavaScript, Python, SQL) without mixing comments into strict JSON or broken snippets.

## 5. Mandatory Verification Commands After Edits

After editing any topic under `content/`:
1. Run `npm run lint:content`
2. Run `npm run audit:claims -- --slug <slug>`
3. Run `npm run check:links` (when network access is available)
4. Run `npm test`
