---
slug: server-sent-events
number: 24
title: Server-Sent Events
track: messaging
summary: >-
  SSE sends one-way server-to-browser updates over an HTTP text/event-stream
  connection.
prerequisites:
  - reverse-proxies
related:
  - websockets
  - long-polling
  - pub-sub
quiz:
  beginner:
    - question: Which direction of communication does Server-Sent Events (SSE) support?
      options:
        - Client-to-server only
        - Peer-to-peer browser-to-browser without a server
        - One-way server-to-client streaming over a persistent HTTP connection
        - Full-duplex binary audio/video streaming
      answer: 2
      explanation: >-
        SSE streams UTF-8 text events from the server to the client over HTTP;
        if the client needs to send data, it uses normal HTTP POST/PUT requests.
    - question: What HTTP `Content-Type` header must a server return for an SSE stream?
      options:
        - application/octet-stream
        - multipart/form-data
        - application/json
        - text/event-stream
      answer: 3
      explanation: >-
        Browsers' native `EventSource` API requires `Content-Type:
        text/event-stream` to parse `id:`, `event:`, and `data:` lines.
    - question: >-
        What built-in feature does the browser `EventSource` API provide
        automatically on disconnect?
      options:
        - >-
          It automatically reconnects and sends the `Last-Event-ID` header so
          the server can resume missed events
        - It converts the connection to WebSockets
        - It caches the stream in DNS
        - It restarts the backend server
      answer: 0
      explanation: >-
        When each SSE event includes an `id:` field, the browser automatically
        sends `Last-Event-ID` on reconnect, enabling seamless catch-up.
  intermediate:
    - question: >-
        Why can an SSE stream appear 'frozen' behind Nginx or a CDN even when
        the backend is writing events?
      options:
        - Browsers ignore `text/event-stream` over HTTPS
        - >-
          Reverse proxies often buffer upstream responses by default unless
          `X-Accel-Buffering: no` (or proxy buffering off) is configured
        - SSE requires UDP port 53
        - JSON payloads cannot contain newlines
      answer: 1
      explanation: >-
        Response buffering waits for a buffer (e.g., 4–32 KB) to fill before
        flushing to the client, stalling small real-time events unless proxy
        buffering is disabled.
    - question: >-
        What happens if an SSE service runs over HTTP/1.1 and a user opens 8
        browser tabs to the same origin?
      options:
        - The server deletes the oldest user account
        - All 8 tabs automatically multiplex onto one TCP socket in HTTP/1.1
        - >-
          HTTP/1.1 browsers typically limit concurrent connections per origin to
          ~6, starving the 7th and 8th tabs or normal API calls
        - TLS certificates expire immediately
      answer: 2
      explanation: >-
        HTTP/1.1's ~6-connection-per-origin limit can exhaust browser sockets
        across tabs; serving SSE over HTTP/2 multiplexes streams over a single
        TCP connection.
    - question: How do SSE servers prevent idle proxies from closing quiet streams?
      options:
        - By closing and reopening the stream every 100 ms
        - By disabling TCP keepalive
        - 'By switching to `Content-Type: text/plain`'
        - >-
          By sending periodic SSE comment lines (`: keepalive\n\n`) every 15–30
          seconds
      answer: 3
      explanation: >-
        Lines starting with `:` are ignored by `EventSource` as comments,
        keeping the HTTP stream active across proxies without triggering client
        message handlers.
scenario:
  prompt: >
    You built an AI chat streaming endpoint using Server-Sent Events
    (`text/event-stream`).

    In local testing, tokens appear word-by-word immediately. In production
    behind Nginx, users see nothing for 15 seconds and then receive the entire
    paragraph in one giant burst.

    Additionally, when mobile users briefly switch apps and return, their stream
    reconnects from scratch instead of resuming where it left off.


    Diagnose both issues and explain how to fix them.
  hints:
    - >-
      Think about what reverse proxies do to HTTP responses by default before
      sending bytes to the client.
    - >-
      Look at how SSE `id:` fields and the `Last-Event-ID` header enable
      resume-on-reconnect.
  answer: >
    1. **Proxy response buffering:** Nginx buffers upstream responses before
    flushing, holding small SSE token chunks until the buffer fills or the
    stream ends.
       - **Fix:** Set `X-Accel-Buffering: no`, `Cache-Control: no-cache`, and configure Nginx with `proxy_buffering off;` and an appropriate `proxy_read_timeout` (paired with `: keepalive\n\n` comments every 15–20 s).
    2. **Lost stream position on reconnect:** Without event IDs, `EventSource`
    reconnects blindly.
       - **Fix:** Emit an `id: <seq>\n` line with every event, retain recent stream events briefly (e.g., in Redis), and read the `Last-Event-ID` request header on reconnect to replay missed tokens before resuming live streaming.
---

## Beginner

**Server-Sent Events (SSE)** is a standard HTTP mechanism for pushing real-time, one-way updates from a server to a client. The client opens a single HTTP request, the server responds with `Content-Type: text/event-stream`, and the server keeps the response open—streaming lightweight text events (`data: ...`) whenever new information is ready.

**Analogy:** SSE is like a live sports ticker at the bottom of a TV screen. You tune in once, and updates flow continuously from the broadcaster to your screen. You cannot talk back through the ticker itself; if you want to place a vote or send a message, you use a separate channel (like a normal HTTP POST request).

```mermaid
sequenceDiagram
  participant C as Browser (EventSource)
  participant S as SSE Server
  C->>S: GET /stream (Accept: text/event-stream)
  S-->>C: 200 OK (Content-Type: text/event-stream)
  S-->>C: id: 1 / data: {"step":"queued"}
  S-->>C: : keepalive
  S-->>C: id: 2 / data: {"step":"done"}
  Note over C,S: Network drop -> browser reconnects
  C->>S: GET /stream (Last-Event-ID: 2)
```

### When to use Server-Sent Events
- **One-way live updates:** AI token streaming, live dashboards, CI/CD build logs, stock/crypto tickers, and notification feeds.
- **Simple HTTP infrastructure:** Uses standard HTTP/HTTPS without WebSocket upgrade protocols, and browsers' built-in `EventSource` handles reconnection automatically.

### When not to use Server-Sent Events
- **High-frequency client-to-server messaging:** Gaming, collaborative cursors, or voice/binary protocols belong on **WebSockets** or **WebRTC**.
- **Binary payloads:** SSE is UTF-8 text only; sending binary data requires Base64 encoding, which adds ~33% overhead.

## Intermediate

SSE trades **bidirectional messaging and binary framing** for **simplicity, native browser reconnection (`Last-Event-ID`), and seamless HTTP/2 multiplexing**.

### Trade-offs and failure modes
- **HTTP/1.1 connection limit vs. HTTP/2:** Browsers cap HTTP/1.1 connections to ~6 per domain. Opening multiple tabs with SSE over HTTP/1.1 can block normal API fetches in the same browser. Serving SSE over **HTTP/2** multiplexes all streams over a single TCP connection (though watch `MAX_CONCURRENT_STREAMS`, typically 100).
- **Proxy and gzip buffering:** Reverse proxies (Nginx, Envoy, CDNs) often buffer responses or compress chunks before flushing, stalling real-time delivery. Disable buffering (`X-Accel-Buffering: no`) and flush after every event.
- **Silent idle timeouts:** Proxies drop quiet streams after ~60 seconds. Sending SSE comment heartbeats (`: keepalive\n\n`) every 15–25 seconds keeps connections alive without firing `onmessage` in the browser.
- **Auth header limitation in `EventSource`:** The browser's native `EventSource` API does not let you set custom `Authorization: Bearer ...` headers—it sends cookies automatically, or requires `fetch()` streaming if bearer headers are mandatory.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Keepalive comment interval | `15s–25s` | Prevents 60 s proxy idle disconnects |
| `retry:` directive | `2000–5000` ms | Hints browser reconnect delay on drop |
| Replay buffer TTL | `1–10` minutes | Supports `Last-Event-ID` catch-up after brief disconnects |
| Proxy buffering | `off` (`X-Accel-Buffering: no`) | Ensures events flush immediately to clients |

### Common mistakes
- **Forgetting `\n\n` at the end of an event:** SSE frames are delimited by a blank line (`\n\n`). Missing the double newline causes the browser to wait indefinitely for the event to finish.
- **Not handling `req.on("close")`:** Failing to unsubscribe from internal pub/sub listeners when a client closes the tab leaks memory rapidly.
- **Leaving gzip/proxy buffering enabled:** Causes events to arrive in delayed batches instead of real time.

## Worked Example

Below is an annotated Node.js/Express SSE endpoint demonstrating **`text/event-stream` headers**, **proxy buffering opt-out**, **`Last-Event-ID` replay**, and **comment keepalives**.

```ts
app.get("/api/stream", (req, res) => {
  // 1. Required SSE headers + disable proxy buffering
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Instructs Nginx not to buffer
  res.flushHeaders?.();

  // Suggest 3s reconnect delay to browser EventSource
  res.write("retry: 3000\n\n");

  // 2. Replay missed events if browser sent Last-Event-ID on reconnect
  const lastId = Number(req.header("Last-Event-ID") ?? 0);
  for (const evt of eventBuffer.getAfter(lastId)) {
    res.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt.data)}\n\n`);
  }

  // 3. Subscribe to live events
  const onEvent = (evt: StreamEvent) => {
    res.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt.data)}\n\n`);
  };
  eventBus.on("stream_event", onEvent);

  // 4. Send comment keepalive every 20s so proxies do not close idle streams
  const keepalive = setInterval(() => {
    res.write(": keepalive\n\n");
  }, 20_000);

  // 5. Clean up when client disconnects
  req.on("close", () => {
    clearInterval(keepalive);
    eventBus.off("stream_event", onEvent);
    res.end();
  });
});
```

**Why this works:**
- `X-Accel-Buffering: no` + `flushHeaders()` ensures tokens/events reach the client immediately.
- `id: <seq>` paired with `Last-Event-ID` lets `EventSource` resume seamlessly after mobile network switches.
- `: keepalive\n\n` keeps proxies alive without triggering client event listeners.
