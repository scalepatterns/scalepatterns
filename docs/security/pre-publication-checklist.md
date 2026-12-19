# Pre-Publication Checklist

Run through every step below before making the first push to GitHub and before future releases.

## 1. Repository Isolation & Identity

- [ ] Confirm Git root is the ScalePatterns directory: `git rev-parse --show-toplevel`
- [ ] Confirm active branch is `main`: `git branch --show-current`
- [ ] Confirm no unintended remotes exist: `git remote -v`
- [ ] Confirm privacy-safe local identity: `node scripts/security/verify-identity.mjs`
- [ ] Confirm no personal email exists in history: `git log --format="%an <%ae>" | sort -u`

## 2. Review Staged Files

- [ ] Run `git status` and review every untracked/staged file.
- [ ] Confirm `.env`, `.security-local/`, `.security-reports/`, `.agents/`, `out/`, `.next/`, `node_modules/`, and `.DS_Store` are **not** staged.
- [ ] Verify with: `npm run security:staged`

## 3. Run Full Verification Suite

```bash
npm run security:verify
```

This runs:
1. Gitleaks secret scan across repository files (`--redact`)
2. Custom privacy & sensitive-file scan (local + generic rules)
3. Gitleaks secret scan across Git history
4. Automated security regression tests (`tests/security/privacy-and-hooks.test.mjs`)
5. TypeScript typecheck
6. Production static export build (`npm run build`)
7. Generated `out/` privacy & artifact scan
8. Full application test suite (`npm test`)

## 4. Inspect Generated Output (`out/`)

- [ ] Confirm zero personal identifiers or local filesystem paths in `out/`.
- [ ] Confirm zero `.map` source maps or unexpected files copied from `public/`.
- [ ] Confirm `out/about/index.html` contains `Organization` JSON-LD (not `Person`).
- [ ] Confirm `out/robots.txt` and `out/sitemap.xml` reference `https://scalepatterns.in`.
- [ ] Review all `NEXT_PUBLIC_*` environment variables (everything prefixed with `NEXT_PUBLIC_` is embedded publicly in client JS).

## 5. First Publication Strategy

1. Create the GitHub repository as **private** first.
2. Enable free repository security settings (see `docs/security/github-security-settings.md`).
3. Push `main` and verify all GitHub Actions checks (`Verify Content & Build` and `Security Checks`) pass.
4. Manually inspect the remote repository tree, commit metadata, and deployed preview.
5. Switch repository visibility to **public** only after all checks are green and you have reviewed the full published tree.
