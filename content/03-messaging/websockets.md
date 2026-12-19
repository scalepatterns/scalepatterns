---
slug: websockets
number: 22
title: WebSockets
track: messaging
summary: >-
  WebSockets provide long-lived, bidirectional communication after an HTTP
  upgrade, useful for live collaboration or chat.
prerequisites:
  - load-balancing
  - backpressure
related:
  - server-sent-events
  - long-polling
  - pub-sub
quiz:
  beginner:
    - question: How does a WebSocket connection begin?
      options:
        - With a raw UDP broadcast packet
        - By opening a new connection for every single message
        - >-
          With an HTTP/1.1 Upgrade handshake that switches the TCP connection to
          the WebSocket protocol
        - By polling a SQL database directly from the browser
      answer: 2
      explanation: >-
        A client sends an HTTP request with `Upgrade: websocket` and
        `Connection: Upgrade`; if the server returns `101 Switching Protocols`,
        the underlying TCP socket stays open for full-duplex frames.
    - question: >-
        What is the key communication advantage of WebSockets over Server-Sent
        Events (SSE)?
      options:
        - WebSockets are strictly one-way from server to client
        - WebSockets automatically cache responses in CDNs
        - WebSockets do not require a TCP connection
        - >-
          WebSockets support full-duplex (simultaneous bidirectional) messaging
          over a single socket
      answer: 3
      explanation: >-
        Both client and server can push binary or text frames independently at
        any time over the same open connection.
    - question: Why do WebSocket servers send periodic Ping/Pong frames?
      options:
        - >-
          To detect half-open dead connections and keep NATs/load balancers from
          closing idle sockets
        - To compress JSON payloads
        - To downgrade the connection back to HTTP/1.0
        - To rotate TLS certificates on every message
      answer: 0
      explanation: >-
        Intermediate proxies and NAT gateways often drop idle TCP connections
        after 60 seconds, and mobile clients can vanish without sending TCP FIN;
        heartbeats detect dead peers promptly.
  intermediate:
    - question: >-
        What happens if a WebSocket server keeps pushing messages to a slow
        client whose `bufferedAmount` / socket write buffer is full?
      options:
        - The browser automatically upgrades to QUIC
        - >-
          Server memory grows unboundedly per connection until the server hits
          OOM
        - The load balancer converts the socket to SSE
        - TCP automatically drops the oldest frames without affecting memory
      answer: 1
      explanation: >-
        Without checking write-buffer backpressure and disconnecting or shedding
        slow clients, one slow consumer can cause gigabytes of queued frames in
        server RAM.
    - question: >-
        Why does horizontal scaling of WebSocket servers typically require an
        external pub/sub layer (like Redis Pub/Sub or NATS)?
      options:
        - Browsers cannot connect to more than one IP address
        - WebSockets cannot use TLS behind a load balancer
        - >-
          User A may be connected to Pod 1 while User B is connected to Pod 2,
          so Pod 1 needs pub/sub to route a message to User B's pod
        - WebSocket frames expire after 1 hop
      answer: 2
      explanation: >-
        Stateful TCP connections are pinned to specific backend instances; a
        shared pub/sub bus lets any instance broadcast to sockets held by other
        instances.
    - question: >-
        Why can deploying a new version of a WebSocket service cause a
        'thundering herd' if handled carelessly?
      options:
        - Browsers clear localStorage on WebSocket close
        - WebSockets disable DNS caching
        - Load balancers block all HTTP GET requests during deploys
        - >-
          All clients reconnect at the exact same millisecond when a pod
          terminates unless reconnects use exponential backoff with jitter
      answer: 3
      explanation: >-
        Draining thousands of sockets simultaneously triggers instant mass
        reconnects (and auth/initial-state fetches); staggered draining plus
        client jitter smooths the spike.
scenario:
  prompt: >
    You run a live collaborative whiteboard app using WebSockets across 8
    backend pods behind a Layer 7 load balancer.

    Users report two issues:

    1. After 90 seconds of inactivity, connections silently drop without any
    error event until the user tries to draw.

    2. During a rolling deployment, restarting pods causes CPU to spike to 100%
    and database auth queries jump 20x for 30 seconds.


    Diagnose both issues and explain the exact fixes.
  hints:
    - >-
      Check idle timeouts on proxies/load balancers and how heartbeats prevent
      silent drops.
    - >-
      Think about what thousands of clients do simultaneously when a pod closes
      all its sockets at once.
  answer: >
    1. **Silent 90-second drops:** Intermediate load balancers/NATs close idle
    TCP connections (often at 60 s). Implement server-initiated WebSocket `ping`
    frames every 25–30 seconds and close/reconnect if no `pong` arrives within a
    10-second deadline.

    2. **Deployment reconnect storm:** When a pod shuts down, all connected
    clients lose their sockets at once and immediately reconnect +
    re-authenticate against the DB.
       - **Server-side:** Drain connections gradually (e.g., send a `reconnect` control frame with a randomized delay across 10–30 s before closing).
       - **Client-side:** Always reconnect with **exponential backoff + full jitter** (e.g., `1s` to `30s`), and cache/validate lightweight JWTs at the edge to avoid hammering the DB on reconnects.
---

## Beginner

**WebSockets** (`ws://` or `wss://`) provide a persistent, **full-duplex** communication channel between a client and a server over a single TCP connection. A WebSocket starts as a standard HTTP request asking to "upgrade" the connection; once accepted, both the client and server can send messages back and forth at any time without HTTP header overhead.

**Analogy:** Traditional HTTP is like sending letters back and forth—every message needs a full envelope, address, and round-trip. A WebSocket is like picking up a phone call: once the call connects (the HTTP upgrade), both people can talk and listen simultaneously until someone hangs up.

```mermaid
sequenceDiagram
  participant C as Browser Client
  participant S as WebSocket Server
  C->>S: GET /ws (Upgrade: websocket)
  S-->>C: 101 Switching Protocols
  C->>S: Frame: join room-42
  S-->>C: Frame: user-9 joined
  S->>C: Ping
  C-->>S: Pong
```

### When to use WebSockets
- **True bidirectional real-time apps:** Live chat, multiplayer games, collaborative document editing, or interactive whiteboards where the client frequently sends updates too.
- **High-frequency low-overhead streams:** Sub-second trading feeds or telemetry where per-message HTTP framing is too expensive.

### When not to use WebSockets
- **One-way server-to-client feeds:** If the client only listens (live notifications, AI token streaming, order status), **Server-Sent Events (SSE)** are simpler and work over standard HTTP.
- **Infrequent updates:** Holding millions of stateful sockets open for updates that happen once an hour wastes memory and connection limits.

## Intermediate

WebSockets trade **stateless HTTP scalability and CDN cacheability** for **low-latency, bidirectional push**. Operating WebSockets at scale requires managing stateful connections, backpressure, and cross-node routing.

### Trade-offs and failure modes
- **Stateful connection routing:** Unlike stateless REST calls, a WebSocket pins a client to one backend process. To deliver a message from User A (on Pod 1) to User B (on Pod 2), pods must coordinate through a shared pub/sub bus (such as Redis Pub/Sub or NATS).
- **Slow-client memory exhaustion:** If a client stops reading (bad mobile network) while the server keeps writing, the server's socket send buffer fills up and heap memory grows until OOM. Servers must inspect `bufferedAmount` / high-water marks and drop or pause slow consumers.
- **Silent half-open connections:** NATs, firewalls, and load balancers routinely drop idle TCP flows without sending FIN/RST packets. Periodic `ping`/`pong` heartbeats are mandatory to detect dead peers and keep proxies alive.
- **Reconnect storms:** Pod restarts or network blips disconnect thousands of clients simultaneously. Without **exponential backoff + jitter** on the client and staggered connection draining on the server, reconnects overwhelm auth and state-sync endpoints.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Heartbeat (`ping`) interval | `20s–30s` | Keeps LB/NATs open (typically 60 s idle timeout) |
| Pong timeout | `5s–10s` | Evicts dead half-open sockets promptly |
| Max payload size | `64 KB–1 MB` | Protects server memory from oversized frames |
| `bufferedAmount` cap | `1–4 MB` per socket | Disconnects slow consumers before OOM |

### Common mistakes
- **Skipping auth at the upgrade handshake (or never re-validating):** Authenticate during the HTTP upgrade (and check token expiry or revocation on long-lived sessions).
- **Sticky sessions without a pub/sub backplane:** Sticky sessions keep a client on one pod, but still fail when two users on *different* pods need to communicate.
- **Unbounded reconnect loops:** Client `onclose` handlers that call `connect()` immediately in a tight loop DDoS your own servers during outages.

## Worked Example

Below is an annotated Node.js (`ws`) WebSocket server handler implementing **heartbeat (`ping`/`pong`) eviction**, **write-buffer backpressure protection**, and **payload size bounds**.

```ts
import { WebSocketServer, WebSocket } from "ws";

interface TrackedSocket extends WebSocket {
  isAlive: boolean;
}

const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure cap per client
const wss = new WebSocketServer({ port: 8080, maxPayload: 64 * 1024 });

wss.on("connection", (ws: TrackedSocket) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true; // Client proved it is still reachable
  });

  ws.on("message", (data) => {
    // Handle inbound frame (validate schema before broadcasting)
    broadcastSafely(data.toString());
  });
});

function broadcastSafely(payload: string) {
  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;

    // Backpressure check: shed slow clients instead of blowing up server RAM
    if (client.bufferedAmount > MAX_BUFFERED_BYTES) {
      client.close(1008, "Slow consumer backpressure limit exceeded");
      continue;
    }
    client.send(payload);
  }
}

// Heartbeat loop: detect dead/half-open sockets every 25s
const heartbeat = setInterval(() => {
  for (const ws of wss.clients as Set<TrackedSocket>) {
    if (!ws.isAlive) {
      ws.terminate(); // Force-close unresponsive socket
      continue;
    }
    ws.isAlive = false;
    ws.ping(); // Expect a pong before the next 25s tick
  }
}, 25_000);

wss.on("close", () => clearInterval(heartbeat));
```

**Key takeaways from the handler:**
- `maxPayload: 64 * 1024` prevents a single client from sending a multi-hundred-MB frame.
- `client.bufferedAmount > MAX_BUFFERED_BYTES` protects server heap when a mobile client stalls mid-stream.
- The 25-second `ping`/`pong` loop stays safely under typical 60-second proxy idle timeouts and cleans up silent disconnects.
