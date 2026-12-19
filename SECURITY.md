# Security Policy

ScalePatterns is an independent educational platform delivered as a static Next.js export with no server-side database, user accounts, or runtime secrets.

## Reporting a Vulnerability or Sensitive Data Exposure

If you discover a security vulnerability, accidental secret exposure, or unintended personal information in this repository or on `https://scalepatterns.in`:

1. Do **not** open a public issue containing sensitive values or exploit details.
2. Open a private vulnerability report via GitHub Security Advisories (once enabled on the repository).
3. Include the affected file path or URL, issue category, and recommended remediation — never include raw credentials or private data.

## Supported Content and Examples

Security tutorials in this repository include deliberately fictional, non-functional examples (such as placeholder URLs, synthetic regex patterns, and documentation-only IP ranges) solely for educational purposes.

## Security Architecture

- **Static-only hosting:** No backend API keys, session secrets, or persistent user data are processed server-side. Progress data stays in browser `localStorage`.
- **Automated scanning:** Both local Git hooks (`.githooks/`) and GitHub Actions (`.github/workflows/security.yml`) run Gitleaks secret scanning and privacy/sensitive-file checks.
- **Least privilege CI:** Workflows default to `permissions: contents: read` and pin third-party actions to immutable commit SHAs.
- **HTTP security headers:** Reference headers are maintained in `public/_headers` and `deploy/nginx.conf`. Note that GitHub Pages does not natively support custom HTTP response headers (see `docs/security/github-security-settings.md`).
