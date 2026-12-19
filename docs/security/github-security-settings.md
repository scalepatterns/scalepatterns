# GitHub Security Settings Checklist

Configure these settings manually in the GitHub repository UI before switching the repository from private to public.

## Feature Availability Notes (GitHub Plans)

Based on current GitHub documentation:

| Setting | Private Repo (GitHub Free) | Public Repo (GitHub Free) |
| --- | --- | --- |
| Dependabot alerts | Free (manual enable) | Free |
| Dependabot security updates | Free (manual enable) | Free |
| Dependabot version updates | Free | Free |
| Secret scanning | Paid tier required (Secret Protection / GHAS) | Free (automatic) |
| Push protection | Paid tier required (Secret Protection / GHAS) | Free (automatic) |
| Branch protection / rulesets | Paid tier required (Pro / Team / Enterprise) | Free |
| GitHub Actions `contents: read` default | Free | Free |

## Checklist

- [ ] **Start private:** Create the repository with **Private** visibility for the initial push and audit.
- [ ] **Two-factor authentication (2FA):** Confirm 2FA is enabled on your GitHub account.
- [ ] **Commit email privacy:** Under **Account Settings → Emails**, enable *"Keep my email addresses private"* and *"Block command line pushes that expose my email"*. Use the provided `@users.noreply.github.com` email locally.
- [ ] **Dependabot alerts:** Under **Settings → Code security**, enable **Dependency graph** and **Dependabot alerts**.
- [ ] **Dependabot security updates:** Enable **Dependabot security updates** to receive automated PRs for vulnerable dependencies.
- [ ] **Secret scanning & push protection:** Enable immediately if available on your plan, and verify both are active once the repository becomes public.
- [ ] **Branch protection / rulesets (on `main`):**
  - Require pull requests before merging.
  - Require status checks to pass (`Secret, Privacy & Static Export Security` and `verify`).
  - Block force pushes and branch deletions.
- [ ] **GitHub Actions permissions:** Under **Settings → Actions → General**:
  - Set default `GITHUB_TOKEN` workflow permissions to **Read repository contents and packages permissions**.
  - Do not allow GitHub Actions to approve pull requests.
  - Keep third-party actions pinned to immutable commit SHAs.
- [ ] **GitHub Pages deployment permissions:**
  - If deploying via GitHub Actions, restrict deployment to the `main` branch using a protected `github-pages` environment.
  - Only grant `pages: write` and `id-token: write` to the dedicated deploy job (not globally).
- [ ] **Private vulnerability reporting:** Enable **Private vulnerability reporting** under **Settings → Code security** once public.

## Static Hosting Security Header Limitation (GitHub Pages)

GitHub Pages **does not** natively support custom HTTP response headers from `public/_headers` (that file is honored by Cloudflare Pages and Netlify; `deploy/nginx.conf` is for nginx). On GitHub Pages:

- `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and HTTP `Content-Security-Policy` headers cannot be customized directly.
- To enforce full HTTP response headers in production, place a CDN/reverse proxy (such as Cloudflare) in front of the site or deploy the static `out/` export to a host that honors `public/_headers` or `deploy/nginx.conf`.
