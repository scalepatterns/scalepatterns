---
slug: linux-and-terminal
number: 125
title: Linux and the Terminal
track: ai-python-dev
summary: >-
  Shell pipelines, process inspection, permissions, ports, and logs for
  debugging AI services.
prerequisites: []
related:
  - docker-compose
  - logging
  - git-and-github
quiz:
  beginner:
    - question: >-
        Which command lets you search recursively for the text "LLMTimeoutError"
        inside the src/ directory?
      options:
        - chmod +x src/
        - ls -la src/
        - grep -rn "LLMTimeoutError" src/
        - mkdir -p src/
      answer: 2
      explanation: >-
        grep -rn searches recursively (-r) and prints line numbers (-n) for
        every matching line in src/ (ripgrep rg is a faster alternative when
        installed).
    - question: What does tail -f app.log do?
      options:
        - Deletes the last 10 lines of app.log
        - Searches for the first occurrence of "f" in app.log
        - Compresses app.log into a .gz archive
        - >-
          Prints the end of app.log and streams new lines in real time as they
          are written
      answer: 3
      explanation: >-
        tail -f follows a log file live, which is essential when watching live
        API logs or worker output during debugging.
    - question: What does the pipe operator | do in bash or zsh?
      options:
        - >-
          Sends the standard output (stdout) of the left command into the
          standard input (stdin) of the right command
        - Writes stderr to /dev/null
        - Runs both commands on separate remote servers
        - Restarts the terminal session
      answer: 0
      explanation: >-
        Unix pipes chain small single-purpose tools together—for example, piping
        grep output into sort | uniq -c | head.
  intermediate:
    - question: >-
        Your FastAPI dev server fails with "Address already in use" on port
        8000. Which command finds the process listening on TCP port 8000 on
        Linux?
      options:
        - 'df -h :8000'
        - 'ss -tulpn | grep :8000 (or lsof -i :8000)'
        - 'chmod 755 :8000'
        - export PORT=8000
      answer: 1
      explanation: >-
        ss -tulpn (Linux) and lsof -i :8000 (Linux/macOS) show which PID and
        program hold the listening socket on port 8000.
    - question: >-
        What is the difference between SIGTERM (kill <pid>) and SIGKILL (kill -9
        <pid>)?
      options:
        - >-
          SIGKILL allows the process to flush buffers and close DB connections;
          SIGTERM does not
        - They are identical signals
        - >-
          SIGTERM asks the process to shut down gracefully so it can finish
          in-flight requests; SIGKILL terminates it immediately at the kernel
          level
        - SIGTERM only works on background cron jobs
      answer: 2
      explanation: >-
        Always send SIGTERM first so services can close database pools and
        finish active requests; reserve kill -9 (SIGKILL) for hung processes
        that ignore SIGTERM.
    - question: >-
        Why is chmod 777 on an application directory or SSH key a security
        mistake?
      options:
        - It prevents the owner from reading files
        - It disables TCP networking
        - It deletes hidden dotfiles
        - >-
          It grants read, write, and execute permissions to every local user on
          the system (and SSH rejects overly permissive keys)
      answer: 3
      explanation: >-
        777 gives world-writable access to all users; use minimal permissions
        like 600 for private keys/secrets, 644 for config files, and 755 for
        executable scripts/directories.
scenario:
  prompt: |
    In a Linux container or VM, your AI worker service stopped responding on
    port `8000`, disk usage alerts are firing, and you have a 400 MB JSONL log
    file at `/var/log/worker.log`.

    List the terminal commands you would run to:
    1. Check which process is holding port `8000` and inspect its memory/CPU.
    2. Find which directory is filling the disk.
    3. Count the top 5 most frequent error messages in `/var/log/worker.log`.
  hints:
    - >-
      Use `ss` or `lsof` for ports, `ps` / `top` for processes, and `df` / `du`
      for disk usage.
    - 'Combine `grep`, `sort`, `uniq -c`, and `head` via pipes for log triage.'
  answer: |
    1. **Inspect port and process:** Run `ss -tulpn | grep :8000` (or `lsof -i
       :8000`) to get the PID, then `ps -fp <pid>` or `top -p <pid>` to check
       CPU/memory. If it is hung and must be restarted, send `kill <pid>`
       (SIGTERM) first before `kill -9 <pid>`.
    2. **Check disk usage:** Run `df -h` to see full filesystems, then `du -sh
       /var/log/* | sort -h` (or `du -xh --max-depth=1 /`) to locate the
       largest directories.
    3. **Triage the log file:** Run `grep "ERROR" /var/log/worker.log | sort |
       uniq -c | sort -rn | head -n 5` (or use `jq` if lines are structured
       JSON) to surface the top 5 recurring errors without loading 400 MB into
       an editor.
---

## Beginner

**Linux and the terminal** are the daily operating environment for deploying, inspecting, and debugging Python and AI services. Even when you develop on macOS or Windows, production containers and cloud VMs almost always run Linux—so knowing how to navigate files, chain commands with pipes, inspect processes, and read logs saves hours during incidents.

**Analogy:** Think of a GUI file manager as driving an automatic car around a neighborhood, and the terminal as having direct diagnostic gauges under the hood—you can inspect exact pressures, filter thousands of log lines in one command, and automate repeatable tasks.

```mermaid
flowchart LR
  Logs["app.log"] --> Grep["grep ERROR"]
  Grep --> Sort["sort"]
  Sort --> Uniq["uniq -c"]
  Uniq --> Top["head -n 5"]
```

### When to reach for the terminal
- **Debugging containers and servers:** Checking why a service failed to bind a port, ran out of disk space, or exited with a non-zero code.
- **Fast log triage:** Filtering gigabytes of logs with `grep`, `tail -f`, or `jq` without crashing a text editor.
- **Automation:** Combining `uv`, `pytest`, `git`, and `docker` in repeatable shell scripts or CI steps.

### When not to hand-hack in the terminal
- **Ad-hoc production edits:** Never SSH into a production server to edit Python files by hand; fix it in Git and redeploy cleanly.

## Intermediate

Effective terminal debugging relies on **composition** (pipes `|`, redirection `>`, `2>&1`) and knowing which kernel/OS resource to inspect: **processes** (`ps`, `top`), **sockets/ports** (`ss`, `lsof`, `curl`), **disk** (`df`, `du`), and **permissions** (`chmod`, `chown`).

### Trade-offs and failure modes
- **Loading huge logs in an editor:** Opening a 2 GB log file in a GUI editor or `cat` freezes your terminal; stream with `less`, `tail -n 200`, or `grep`.
- **Reaching straight for `kill -9`:** `SIGKILL` (`-9`) gives Python zero chance to close database connections or flush logs; send `SIGTERM` (`kill <pid>`) first.
- **Overly broad permissions (`chmod 777`):** Grants write access to every user in the container/host; use `600` for secrets/keys and `755` for executables.

### Essential debugging commands

| Command | Purpose | Typical example |
| --- | --- | --- |
| `ss -tulpn` / `lsof -i :8000` | Find process listening on a port | `ss -tulpn \| grep :8000` |
| `ps aux \| grep uvicorn` | Inspect running processes & PIDs | `ps -fp <pid>` |
| `df -h` & `du -sh *` | Check filesystem & directory disk usage | `du -sh /var/log/* \| sort -h` |
| `tail -f` / `grep -rn` | Follow live logs or search code/logs | `grep -rn "Timeout" src/` |
| `curl -i` | Test HTTP endpoint + inspect headers | `curl -i http://localhost:8000/health` |

### Common mistakes
- **Forgetting `stderr` when redirecting:** Running `python app.py > out.log` misses tracebacks written to `stderr`; use `> out.log 2>&1` to capture both streams.
- **Running `rm -rf` with unquoted or empty variables:** `rm -rf "$BUILD_DIR/"*` can wipe `/` if `$BUILD_DIR` is unset; use `set -euo pipefail` in bash scripts.
- **Ignoring exit codes in scripts:** Without `set -e` (or `&&`), a script continues running even after an earlier step failed.

## Worked Example

A practical terminal triage sequence for diagnosing a stalled Python API service and analyzing its logs:

```bash
# 1. Check if port 8000 is already bound and inspect the process
lsof -i :8000
ps -fp <PID>

# 2. Verify the local health endpoint and response headers
curl -i http://127.0.0.1:8000/health

# 3. Check disk space before suspecting database/log write failures
df -h
du -sh ./logs/* | sort -h

# 4. Find the top 5 error lines in a large log file
grep "ERROR" ./logs/api.log | sort | uniq -c | sort -rn | head -n 5
```
