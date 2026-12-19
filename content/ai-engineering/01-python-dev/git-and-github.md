---
slug: git-and-github
number: 119
title: Git and GitHub
track: ai-python-dev
summary: >-
  Branching, atomic commits, pull request reviews, and rebasing for
  collaborative engineering.
prerequisites: []
related:
  - github-actions
  - ci-cd
  - clean-code
quiz:
  beginner:
    - question: What does git status show you?
      options:
        - >-
          Which branch you are on, staged changes, unstaged modifications, and
          untracked files
        - The full commit history of every branch on GitHub
        - Only files that have been pushed to origin
        - The GitHub pull request review comments
      answer: 0
      explanation: >-
        git status inspects the working tree and staging area (index) so you
        know exactly what will or will not be included in your next commit.
    - question: >-
        Why should you stage specific files with git add <path> instead of
        blindly running git add .?
      options:
        - git add . deletes untracked files
        - >-
          Staging specific files prevents accidentally committing secrets
          (.env), debug prints, or unrelated changes
        - git add <path> automatically pushes to GitHub
        - git add . only stages Python files
      answer: 1
      explanation: >-
        Explicitly reviewing git status and git diff before staging avoids
        leaking .env files, large artifacts, or unrelated edits into a commit.
    - question: What is a Pull Request (PR) on GitHub?
      options:
        - A command that deletes a remote branch
        - A local backup of your .git directory
        - >-
          A proposal to merge changes from a feature branch into a target branch
          with diff review and automated CI checks
        - A way to bypass branch protection rules
      answer: 2
      explanation: >-
        Pull requests provide a collaborative review surface where teammates
        inspect diffs and CI workflows run tests before code merges into main.
  intermediate:
    - question: >-
        Why is force-pushing (git push --force) onto a shared main branch
        dangerous?
      options:
        - It converts all commits into merge commits
        - It disables GitHub Actions permanently
        - It deletes the local .git/config file
        - >-
          It rewrites shared commit history, causing divergent histories and
          potential lost work for teammates
      answer: 3
      explanation: >-
        Rewriting history on shared branches breaks other developers' local
        branches; on personal feature branches, prefer git push
        --force-with-lease to avoid overwriting unexpected remote updates.
    - question: >-
        What is the difference between git merge and git rebase when updating a
        feature branch with main?
      options:
        - >-
          merge creates a merge commit preserving both histories; rebase replays
          your feature commits on top of the latest main
        - rebase deletes all local commits and resets to origin/main
        - 'merge can only be run on GitHub, never locally'
        - rebase automatically resolves all conflicts without user input
      answer: 0
      explanation: >-
        Rebasing produces a clean linear history by replaying your commits onto
        the updated base, whereas merging preserves the exact branching topology
        via a merge commit.
    - question: >-
        What is the best immediate action if you accidentally commit an API key
        to a feature branch before pushing?
      options:
        - Add a second commit that deletes the key and push both
        - >-
          Amend or reset the commit locally before pushing; if already pushed,
          revoke and rotate the key immediately
        - Rename the file in a new commit
        - Run git gc and assume it is gone
      answer: 1
      explanation: >-
        Adding a later commit leaves the secret in git history forever. Before
        pushing you can rewrite the local commit; once pushed to a remote,
        assume the secret is compromised and rotate it immediately.
scenario:
  prompt: |
    You are working on `feat/rag-reranker` branched off `main`. Meanwhile, a
    teammate merged a refactor into `main` that touches `src/retriever.py`,
    which you also edited. When you open a PR on GitHub, it reports merge
    conflicts, and you also notice you accidentally staged a 12 MB `.log` file
    in your last commit.

    Walk through the safe Git commands to clean up your branch, resolve the
    conflict, and update the PR.
  hints:
    - >-
      Consider how to remove the unwanted file from your unpushed/feature commit
      and sync with `origin/main`.
    - >-
      Use `--force-with-lease` rather than `--force` if rewriting history on a
      personal feature branch.
  answer: |
    1. **Fetch latest `main`:** Run `git fetch origin` to get the updated
       `origin/main` without modifying your working tree yet.
    2. **Remove the `.log` file from the commit:** If it was the most recent
       commit, run `git rm --cached path/to/file.log`, add `*.log` to
       `.gitignore`, and run `git commit --amend --no-edit` (or use
       `git rebase -i` if it was an earlier commit).
    3. **Sync with `main`:** Run `git rebase origin/main` (or `git merge
       origin/main`), resolve the conflict markers in `src/retriever.py`, run
       tests, then `git add src/retriever.py && git rebase --continue`.
    4. **Push safely:** Update your feature branch with `git push
       --force-with-lease` (if rebased/amended) so Git verifies no one else
       pushed unexpected commits to your branch.
---

## Beginner

**Git** is a distributed version control system that tracks snapshots (commits) of your codebase over time, while **GitHub** hosts remote repositories and adds pull requests, code review, and CI integration. Working on short-lived **feature branches** keeps `main` deployable and makes changes easy to review.

**Analogy:** Think of Git as a series of save points in a project notebook where you can try an experiment on a separate page (a branch), and a Pull Request as asking a colleague to proofread that page before gluing it into the master book.

```mermaid
flowchart LR
  Main["main branch"] --> Branch["git switch -c feat/add-cache"]
  Branch --> Commit["git add + git commit"]
  Commit --> Push["git push -u origin feat/add-cache"]
  Push --> PR["Open Pull Request + CI checks"]
  PR --> Merge["Merge back into main"]
```

### When to create a branch and commit
- **One logical change per commit (atomic commits):** Makes `git bisect` and `git revert` clean when a bug slips in.
- **Small, focused pull requests:** A 200-line PR gets thorough review; a 2,500-line PR gets rubber-stamped.

### When to pause before committing
- **Secrets or large artifacts:** Never commit `.env` files, API keys, model weights, or raw datasets; add them to `.gitignore` first.
- **Failing local checks:** Run tests and linters before pushing so you do not burn CI minutes on syntax errors.

## Intermediate

Mastering Git's mental model—**working tree**, **staging area (index)**, and **commit graph**—lets you recover cleanly from mistakes without deleting and re-cloning repositories.

### Trade-offs and failure modes
- **Rebase vs. Merge:** `git rebase origin/main` creates a linear, easy-to-read history, but rewrites commit hashes. `git merge origin/main` preserves exact branch history without rewriting hashes, at the cost of merge commits. Never rebase commits already shared with others on `main`.
- **`--force` vs. `--force-with-lease`:** Plain `--force` blindly overwrites the remote branch; `--force-with-lease` fails if the remote branch has commits you have not fetched yet.
- **Committed secrets:** Deleting a secret in a follow-up commit still leaves it visible in `git log -p`. If a key was ever pushed, rotate/revoke it immediately.

### Essential commands

| Command | Purpose | Safety note |
| --- | --- | --- |
| `git switch -c feat/x` | Create and switch to a branch | Replaces older `git checkout -b` |
| `git add -p` | Interactively stage hunks | Prevents staging debug code |
| `git rebase origin/main` | Replay branch onto latest `main` | Only on unshared feature branches |
| `git push --force-with-lease` | Update remote after rebase | Safer than `--force` |
| `git revert <sha>` | Create a new commit undoing `<sha>` | Safe for shared `main` branches |

### Common mistakes
- **Working directly on `main`:** Leads to messy pulls and bypasses PR review and branch protection.
- **Vague commit messages:** Messages like `fix` or `wip` make history useless during an incident; summarize *what* changed and *why*.
- **Blindly accepting "ours" or "theirs" in conflicts:** Always read both sides of a merge conflict so you do not accidentally delete a teammate's bug fix.

## Worked Example

A clean, repeatable workflow for creating a feature branch, making an atomic commit, syncing with `main`, and opening a pull request with the GitHub CLI (`gh`):

```bash
# 1. Start from an up-to-date main branch
git switch main
git pull --ff-only origin main
git switch -c feat/add-retry-budget

# 2. Inspect changes and stage intentionally
git status
git diff
git add src/client.py tests/test_client.py
git commit -m "Add token-bucket retry budget to LLM client"

# 3. Sync with any new commits on main before opening a PR
git fetch origin
git rebase origin/main

# 4. Push branch and open PR
git push -u origin feat/add-retry-budget
gh pr create --title "Add retry budget to LLM client" --body "Caps retries at 10% of traffic."
```
