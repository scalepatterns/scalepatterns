---
slug: long-polling
number: 23
title: Long Polling
track: messaging
summary: >-
  With long polling, the client makes a request that the server holds until an
  event arrives or a timeout expires.
prerequisites:
  - timeouts
related:
  - server-sent-events
  - websockets
  - load-balancing
quiz:
  beginner:
    - question: How does long polling differ from short (regular) polling?
      options:
        - >-
          In long polling, the server holds the HTTP request open until new data
          is available or a timeout expires, rather than returning empty
          immediately
        - 'Short polling uses UDP, while long polling uses FTP'
        - Long polling never closes the HTTP connection
        - Long polling only works for static image files
      answer: 0
      explanation: >-
        Short polling wastes bandwidth with frequent empty responses; long
        polling waits on the server until an event arrives (or a 25–30 s
        timeout), cutting wasted requests and latency.
    - question: >-
        What does the client do immediately after receiving a long-poll response
        (or timeout)?
      options:
        - It shuts down the browser tab
        - >-
          It processes any events and issues a new long-poll HTTP request (with
          backoff on errors)
        - It switches to SMTP
        - It deletes its session cookie
      answer: 1
      explanation: >-
        Each long-poll request delivers at most one response batch; the client
        loops by opening the next request right away—using backoff if the server
        returned an error.
    - question: Why is long polling still useful as a fallback transport?
      options:
        - It requires zero server memory
        - It supports binary video streaming natively
        - >-
          It uses plain HTTP request/response semantics that pass through
          virtually all corporate proxies and firewalls
        - It eliminates the need for authentication
      answer: 2
      explanation: >-
        Some restrictive proxies strip WebSocket upgrade headers or buffer
        streaming SSE responses; standard HTTP long polling works almost
        everywhere.
  intermediate:
    - question: >-
        What happens if a client misses events between receiving one long-poll
        response and sending the next request?
      options:
        - HTTP automatically buffers missed events in DNS
        - TCP replays application-level JSON automatically
        - The server reboots the client
        - >-
          Events can be lost unless the client passes a cursor/offset (e.g.,
          `since_seq`) and the server retains recent events briefly
      answer: 3
      explanation: >-
        Because there is a brief gap between responses and the next HTTP
        request, passing a monotonic cursor (`since`) lets the server return any
        events produced during the gap.
    - question: >-
        Why must a long-poll server's hold timeout (e.g., 25 s) be shorter than
        the load balancer / proxy idle timeout (e.g., 60 s)?
      options:
        - >-
          So the server returns a clean 204/empty response before the proxy
          abruptly kills the connection with a 504 Gateway Timeout
        - So the client switches to HTTP/0.9
        - To disable TLS session resumption
        - To double the database connection pool size
      answer: 0
      explanation: >-
        If the proxy's read timeout fires first, clients see noisy 504 errors
        and proxies may mark upstreams unhealthy; returning a clean `204 No
        Content` at 25 s avoids proxy timeouts.
    - question: >-
        What is the main scalability bottleneck of long polling under high
        message rates?
      options:
        - Long polling cannot send JSON
        - >-
          Every single event forces a full HTTP request/response cycle with
          headers, routing, and auth checks
        - Browsers limit long polling to 1 request per day
        - Long polling requires a dedicated kernel module
      answer: 1
      explanation: >-
        When events arrive every 50 ms, long polling degenerates into rapid HTTP
        request loops; batching events or using SSE/WebSockets is much more
        efficient.
scenario:
  prompt: >
    Your notification service uses HTTP long polling behind an Nginx reverse
    proxy with a default `proxy_read_timeout` of 60 seconds.

    The backend holds poll requests for up to 75 seconds waiting for new
    notifications.

    Users see frequent `504 Gateway Timeout` errors in their browser console,
    and your error-rate alert pages on-call every 10 minutes even though the
    backend is healthy.


    Also, users occasionally miss notifications that arrive right after a poll
    completes.

    Explain both problems and how to fix them.
  hints:
    - >-
      Compare the 75-second backend hold time against Nginx's 60-second
      `proxy_read_timeout`.
    - >-
      Think about what happens to events generated during the milliseconds
      between two poll requests.
  answer: >
    1. **Proxy timeout mismatch (`504 Gateway Timeout`):** Because the backend
    holds requests for 75 s while Nginx times out at 60 s, Nginx aborts idle
    polls with `504`.
       - **Fix:** Set the backend long-poll hold timeout to **25–30 seconds** (well below Nginx's 60 s timeout) and return `204 No Content` (or `200 OK` with `events: []`) when no events arrive.
    2. **Missed events between polls:** Events arriving during the client's
    round-trip gap are lost if the server only pushes to currently waiting
    sockets.
       - **Fix:** Include a monotonic `cursor` / `since_id` query parameter on each poll and keep a short-lived event buffer (e.g., Redis stream or DB ring buffer) so the next poll immediately returns any events produced during the gap.
---

## Beginner

**Long polling** is a technique for receiving near-real-time updates over standard HTTP. Instead of the client asking "Anything new?" every second and getting mostly empty replies (short polling), the client sends one HTTP request and the server **holds it open** until a new event arrives or a timeout expires. As soon as the client gets a response, it immediately sends the next request.

**Analogy:** Short polling is like checking your mailbox every five minutes and finding it empty. Long polling is like standing by the door waiting for the mail carrier: as soon as they hand you a letter (or after 30 seconds of waiting), you step inside, read it, and walk back to the door to wait for the next one.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: GET /events?since=10
  Note over S: Holds request (up to 25s)
  S-->>C: 200 OK (event 11)
  C->>S: GET /events?since=11
  Note over S: No events for 25s
  S-->>C: 204 No Content
  C->>S: GET /events?since=11
```

### When to use long polling
- **Low-to-moderate update frequency:** Job status pages, async report completion, or occasional notifications where updates happen every few seconds or minutes.
- **Strict corporate networks:** Works over plain HTTP/1.1 or HTTP/2 without special `Upgrade` headers or unbuffered streaming support.

### When not to use long polling
- **High-frequency streams:** If updates arrive many times per second, re-issuing full HTTP requests with headers and auth checks wastes CPU and bandwidth; use **SSE** or **WebSockets**.
- **Bidirectional chat/gaming:** Long polling only optimizes server-to-client delivery; client-to-server messages still need separate HTTP POSTs.

## Intermediate

Long polling trades **per-message HTTP overhead and server connection concurrency** for **universal HTTP proxy compatibility and simple statelessness**.

### Trade-offs and failure modes
- **Timeout alignment across hops:** Every proxy, CDN, and load balancer along the path has a read timeout (commonly 30–60 s). The server's hold duration must be strictly shorter (e.g., 25 s) and return a clean `204 No Content` or empty `200 OK` so proxies never emit `504 Gateway Timeout`.
- **Gap-induced event loss:** Between receiving response $N$ and sending request $N+1$, the client is not connected. Without a monotonic cursor (`?since=seq`) backed by a short-term event buffer (such as a Redis Stream or bounded DB log), events emitted during that gap are silently lost.
- **Abort / cleanup leaks:** If the client closes the browser tab mid-poll, the server must listen for the request `close`/`abort` signal and unsubscribe its listener immediately, or closed sockets will leak memory and listeners.
- **Batching under burst:** If 50 events arrive at once, returning them as a single array in one response prevents degenerating into 50 consecutive HTTP round-trips.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Server hold timeout | `20s–30s` | Returns cleanly before 60 s LB/proxy timeouts |
| Event buffer TTL | `1–5` minutes | Bridges client reconnect gaps via `since` cursor |
| Error retry backoff | `1s–30s` + jitter | Prevents tight-loop hammering when the server returns 5xx |
| Max batch size | `50–200` events | Caps response payload size during bursts |

### Common mistakes
- **Omitting `since` cursors:** Relying solely on in-memory "wait for next event" drops messages whenever a client reconnects.
- **Forgetting error backoff in the client loop:** A `while (true)` fetch loop without backoff on `500`/`503` turns a brief blip into a self-inflicted DDoS.
- **Holding thread-per-request blocking servers:** Long polling requires async/non-blocking I/O (or goroutines/event loops) so holding 50,000 idle requests does not exhaust OS threads.

## Worked Example

Below is an annotated TypeScript/Express-style long-poll server endpoint and a matching browser client loop with **cursor tracking**, **request abort cleanup**, and **exponential backoff with jitter**.

```ts
// Server: GET /api/events?since=42
app.get("/api/events", async (req, res) => {
  const since = Number(req.query.since ?? 0);

  // 1. Check short-term buffer first to catch events missed between polls
  const buffered = eventBuffer.getAfter(since);
  if (buffered.length > 0) {
    return res.json({ events: buffered, cursor: buffered.at(-1)!.id });
  }

  // 2. Otherwise hold the request for up to 25s (below 60s proxy timeout)
  let settled = false;
  const cleanup = () => {
    settled = true;
    clearTimeout(timer);
    eventBus.off("new_event", onEvent);
  };

  const onEvent = (evt: AppEvent) => {
    if (settled || evt.id <= since) return;
    cleanup();
    res.json({ events: [evt], cursor: evt.id });
  };

  const timer = setTimeout(() => {
    if (settled) return;
    cleanup();
    res.status(204).end(); // Clean timeout: client immediately re-polls
  }, 25_000);

  // Clean up listener if the client disconnects early
  req.on("close", cleanup);
  eventBus.on("new_event", onEvent);
});
```

```ts
// Client: resilient long-poll loop
async function pollLoop(initialCursor: number, signal: AbortSignal) {
  let cursor = initialCursor;
  let errorAttempt = 0;

  while (!signal.aborted) {
    try {
      const resp = await fetch(`/api/events?since=${cursor}`, { signal });
      if (resp.status === 200) {
        const data = await resp.json();
        handleEvents(data.events);
        cursor = data.cursor;
        errorAttempt = 0;
      } else if (resp.status === 204) {
        errorAttempt = 0; // Normal idle timeout; loop immediately
      } else {
        throw new Error(`HTTP ${resp.status}`);
      }
    } catch (err) {
      if (signal.aborted) break;
      const base = Math.min(30_000, 1000 * 2 ** errorAttempt++);
      await new Promise((r) => setTimeout(r, Math.random() * base)); // Full jitter
    }
  }
}
```

**Why this works:**
- The 25-second `204 No Content` avoids 60-second proxy `504` errors.
- `since` + `eventBuffer` ensures zero missed events during the round-trip gap.
- `req.on("close", cleanup)` prevents listener leaks when users close tabs.
