# AGENTS.md — ScalePatterns Security Guardrails

All coding agents working in this repository must follow these permanent security rules:

1. **Never hardcode credentials** — API keys, tokens, passwords, private keys, webhook URLs, or database connection strings with real passwords.
2. **Never include personal or employer-specific information** — names, personal emails, phone numbers, home locations, exact job titles, education details, personal photos, personal social profiles, or employer/internal infrastructure identifiers.
3. **Never publish local filesystem paths** — macOS, Windows, or personal Linux user home directory paths.
4. **Never commit `.env` or private configuration files** — including `.security-local/`, `.security-reports/`, `.agents/`, credentials, keys, logs, or backups.
5. **Use fictional examples in educational content** — use reserved documentation domains (`example.com`, `example.org`, `db.internal`), RFC 5737 documentation IPs, and clearly synthetic placeholders.
6. **Run security checks before proposing commits** — run `npm run security:staged` (or `npm run security:verify` before publication) and report any failures accurately.
7. **Never disable security controls to make tests pass** — do not bypass hooks (`--no-verify`), weaken `.gitleaks.toml`, or disable checks to silence failures.
8. **Never add broad scanner exclusions** — do not ignore `content/`, `src/`, or `*.md` wholesale. Use narrow, documented exceptions only for verified false positives.
9. **Never expose sensitive information in logs or responses** — redact matched values and never echo secrets or private identifiers.
10. **Never commit, push, publish, or deploy without explicit user authorization.**
11. **Review generated website output (`out/`) before publication** — run `npm run security:build` after building, and treat every `NEXT_PUBLIC_*` variable as public.
12. **Do not modify global Git configuration or parent repositories.**
