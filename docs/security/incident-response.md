# Incident Response: Accidental Credential or Personal Data Exposure

Treat any credential pushed to a Git remote — even briefly or to a private repository — as **compromised**.

## 1. Immediate Containment (Do This First)

1. **Rotate or revoke the exposed credential immediately** at the provider (cloud IAM, API provider, database, webhook, SSH key, etc.).
   - Never test whether an exposed credential is active from untrusted tools.
   - Check provider audit logs for unauthorized use during the exposure window.
2. **Do not rely on `git revert` or a follow-up delete commit** to remediate an exposed secret — the secret remains in Git history, local clones, forks, and caches.

## 2. Assess Scope

- Determine whether the exposure occurred only locally (unstaged/staged/unpushed commit) or was pushed to a remote.
- Identify every affected commit SHA, file path, and branch.
- Check whether the generated static site (`out/` or deployed Pages build) included the value.

## 3. Clean Up Git History (When Authorized)

- **If never pushed:** Amend or recreate the commit after removing the value, then re-run `npm run security:verify`.
- **If already pushed:**
  1. Rotate the credential **before** rewriting history.
  2. Coordinate with all collaborators; rewriting history breaks downstream clones and open pull requests.
  3. Rewrite affected history carefully using `git filter-repo` (preferred over `git filter-branch`) in a fresh backup clone.
  4. Force-push rewritten branches only after explicit authorization.
  5. Note that GitHub caches, forks, search engine indexes, and CDN caches may still retain removed objects. Contact GitHub Support if sensitive objects remain cached on GitHub after a rewrite.

## 4. Rebuild & Re-Verify

1. Run `npm run security:verify` locally.
2. Add the exposed pattern or identifier (never the raw value in committed files!) to `.security-local/privacy.json` or a narrowly scoped detection rule in `.gitleaks.toml`.
3. Rebuild and redeploy the static site if `out/` was affected.
4. Record lessons learned and tighten guardrails without introducing broad scanner exclusions.
