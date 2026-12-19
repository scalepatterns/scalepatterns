---
slug: design-chat-system
number: 374
title: Design a Chat System
track: interview-case-studies
summary: >-
  Real-time 1:1 and group messaging architecture with stateful WebSocket
  gateways, sequence ordering, Cassandra persistence, and graceful connection
  draining.
prerequisites:
  - websockets
  - message-queues
related:
  - long-polling
  - pub-sub
  - partitioning
  - idempotency
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 6455: The WebSocket Protocol"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc6455"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "Apache Kafka Documentation"
    org: "Apache Kafka"
    url: "https://kafka.apache.org/documentation/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Handling Overload"
    org: "Google SRE"
    url: "https://sre.google/sre-book/handling-overload/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why do real-time chat systems prefer WebSockets over standard short
        HTTP polling?
      options:
        - WebSockets require no TCP handshake
        - >-
          WebSockets maintain a persistent full-duplex connection so the server
          can push messages immediately with low overhead
        - WebSockets automatically encrypt messages without TLS
        - WebSockets store chat history inside DNS
      answer: 1
      explanation: >-
        A persistent WebSocket connection avoids repeated HTTP headers and
        polling delays, enabling sub-second bidirectional message delivery.
    - question: >-
        How does a Chat Service know which WebSocket Gateway currently holds
        the recipient's active connection?
      options:
        - By broadcasting every message to all servers worldwide
        - >-
          By querying a fast in-memory Session Registry (e.g., Redis) mapping
          user_id to gateway_node_id
        - By storing gateway IPs in the client's browser cookies
        - By restarting the recipient's connection
      answer: 1
      explanation: >-
        A distributed Session Registry tracks active user-to-gateway mappings
        with TTLs so senders can route messages directly to the right gateway.
    - question: >-
        Why should message ordering rely on server-assigned sequence or
        Snowflake IDs rather than client device timestamps?
      options:
        - Client clocks can drift or be manipulated, causing messages to appear out of order
        - Server IDs are always shorter than 2 bytes
        - Clients do not have access to system time
        - Server IDs remove the need for databases
      answer: 0
      explanation: >-
        Device clocks are unsynchronized and untrusted; server-assigned
        monotonic IDs per conversation guarantee consistent ordering across
        all participants.
  intermediate:
    - question: >-
        In a Wide-Column store like Cassandra or ScyllaDB, what is the best
        primary key design for fetching recent chat messages in a conversation?
      options:
        - Partition key user_id, clustering key random_uuid
        - Partition key conversation_id (with optional time bucket), clustering key message_id DESC
        - Partition key message_body, clustering key user_id
        - Partition key timestamp, no clustering key
      answer: 1
      explanation: >-
        Partitioning by conversation_id (and bucketing by month/year for huge
        channels) with message_id DESC clustering reads the latest page in a
        single sequential disk scan.
    - question: >-
        Why is broadcasting online/offline presence changes to every friend in
        real time dangerous at scale?
      options:
        - Presence updates cannot be sent over JSON
        - >-
          Flaky mobile networks cause rapid connect/disconnect flaps, creating
          massive fan-out storms
        - Redis cannot store boolean values
        - It breaks TLS handshakes
      answer: 1
      explanation: >-
        Mobile clients constantly switch networks; instead of eager fan-out,
        use heartbeat TTLs in Redis and fetch presence lazily when opening a
        chat or viewing a roster.
    - question: >-
        When deploying a new version of stateful WebSocket Gateway nodes, what
        happens if you terminate all pods simultaneously?
      options:
        - Clients reconnect instantly with zero load spike
        - >-
          Hundreds of thousands of clients reconnect at the exact same second,
          causing a thundering herd that can overwhelm auth and gateway tiers
        - Messages are automatically converted to email
        - Kafka pauses all partitions permanently
      answer: 1
      explanation: >-
        Stateful gateways require graceful draining (staggered rolling
        restarts, explicit reconnect frames, and client-side jittered backoff)
        to avoid self-inflicted reconnect storms.
scenario:
  prompt: >
    You operate a chat platform with 5M concurrent WebSocket connections across
    50 stateful Chat Gateway nodes (100k connections each). During a routine
    Kubernetes rolling deployment, the team restarts 25 gateway nodes at once.
    Within 10 seconds, the Auth Service and remaining gateways collapse under
    100% CPU from reconnects.


    Explain why this happened and design a safe deployment and reconnection
    strategy.
  hints:
    - Think about what 2.5M clients do simultaneously when their TCP/WebSocket connections drop.
    - Consider both server-side draining and client-side backoff.
  answer: >
    1. **Root cause:** Dropping 2.5M connections at once triggers a synchronized
    reconnect thundering herd, flooding TLS handshakes, JWT/session validation,
    and Redis presence writes.

    2. **Server-side graceful draining:** Restrict `maxUnavailable` to 1–2
    nodes at a time; stop advertising draining nodes in LB health checks, and
    drip-close existing WebSockets over 2–5 minutes using staggered
    `RECONNECT` control frames.

    3. **Client-side jittered backoff:** Clients must use exponential backoff
    with full jitter (e.g., `random(0, min(cap, base * 2^attempt))`) before
    reconnecting, spreading load evenly.
---

## Beginner

A **real-time chat system** delivers 1:1 and group messages with sub-second latency, preserves message order across devices, tracks delivery receipts (`sent`, `delivered`, `read`), and syncs missed history when a user comes back online.

**Analogy:** Think of a modern postal hub combined with a live intercom. When someone is at their desk (online), you speak directly over the intercom (WebSocket). When they step away (offline), the message goes into their physical mailbox (database + push notification) so they can read everything in order when they return.

```mermaid
flowchart LR
  Sender["Sender Client"] -- "WebSocket" --> GW1["Chat Gateway A (Go / Netty)"]
  GW1 --> ChatSvc["Chat Service"]
  ChatSvc --> IDGen["Snowflake / Seq ID"]
  ChatSvc --> DB["ScyllaDB / Cassandra"]
  ChatSvc --> Reg["Redis Session Registry"]
  ChatSvc -- "online route" --> Bus["Kafka / gRPC Mesh"]
  Bus --> GW2["Chat Gateway B"]
  GW2 -- "WebSocket push" --> Recv["Recipient Client"]
  ChatSvc -- "offline" --> Push["APNs / FCM Push"]
```

### Tech stack and information flow
- **Connection Tier (`Envoy` L4/L7 + `Go` / `Elixir` / `Netty` Chat Gateways):** Terminates TLS and holds persistent **WebSocket** connections (`RFC 6455`). A **Redis Session Registry** maps `user_id -> gateway_node_id` with a short heartbeat TTL.
- **Send Path:** Sender transmits `{client_msg_id, conversation_id, body}` over WebSocket. The Chat Service deduplicates using `client_msg_id` (idempotency), assigns a monotonic `message_id`, persists to **Cassandra/ScyllaDB**, and acks `sent` back to the sender.
- **Delivery & Offline Path:** If the recipient is online in Redis, the message is forwarded via gRPC/Kafka to their gateway and pushed over WebSocket; otherwise, it triggers **APNs/FCM** push notifications and is fetched on next reconnect via cursor sync (`GET /messages?after_id=...`).

### When to use WebSockets vs. Long Polling / SSE
- **WebSockets:** Best for bidirectional chat, typing indicators, and instant read receipts.
- **SSE / Long Polling:** Useful fallback for restrictive corporate proxies that block WebSocket `Upgrade` headers.

## Intermediate

Chat systems combine **stateful connection management** at the edge with **high-write, ordered persistence** in the core.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Message Store** | Sharded PostgreSQL | Cassandra / ScyllaDB | Postgres simplifies relational joins; **Cassandra/ScyllaDB** excels at append-heavy writes partitioned by `(conversation_id, time_bucket)` with clustering by `message_id DESC`. |
| **Group Fan-Out** | Fan-out to every member's inbox | Single conversation log + cursor per user | Inbox-per-user duplicates storage for 10k-member channels; **single conversation log** stores each message once and tracks per-user `last_read_id`. |
| **Presence** | Eager push on every connect/disconnect | Heartbeat TTL + lazy pull | Eager push creates storms on flaky mobile networks; **30s Redis heartbeat TTLs** queried lazily keep traffic bounded. |

### SRE failure modes and mitigations
- **Reconnect thundering herd:** A gateway crash or abrupt deploy drops hundreds of thousands of WebSockets simultaneously. **Mitigation:** Staggered connection draining on the server (`RECONNECT` frames in batches) plus client-side exponential backoff with full jitter.
- **Partition hotspots in mega-channels:** A single 100k-user channel writes all messages to one Cassandra partition. **Mitigation:** Bucket partition keys by time (e.g., `(conversation_id, YYYY_MM)`) so partitions stay bounded.
- **Duplicate messages on flaky mobile networks:** Client retries a send after missing the `sent` ack. **Mitigation:** Require a client-generated UUID (`client_msg_id`) and deduplicate within a short Redis/DB window.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Online delivery p99 latency | `< 200–500 ms` | Keeps conversations feeling real-time |
| WebSocket heartbeat interval | `15–30 s` | Detects half-open TCP connections behind NATs |
| Presence TTL in Redis | `30–60 s` | Prevents stale "online" status after sudden drops |
| Max connections per gateway | `50k–200k` | Balances file descriptors, RAM, and blast radius |

### Capacity estimation, multi-device sync, media & E2EE
- **Illustrative sizing:** Supporting 5M concurrent WebSocket users sending 50 msgs/day (250M msgs/day $\approx$ 3k avg, ~15k peak msgs/sec) at ~1 KB/message generates ~250 GB/day (~90 TB/year) in Cassandra/ScyllaDB before replication. At ~30 KB RAM per WebSocket connection, 100k connections/gateway uses ~3 GB RAM, fitting comfortably on 50–100 gateway pods.
- **Multi-device sync & push suppression:** Track a per-`(user_id, device_id)` sync cursor alongside `conversation_id -> last_read_id`. When a user reads a message on desktop, emit a `ReadReceipt` event to their other active devices to clear unread badges and suppress redundant mobile APNs/FCM pushes.
- **Group fan-out optimization:** For a 500-member group, avoid 500 sequential Redis lookups; batch with `MGET` or route via **gateway-scoped Kafka/Redis Pub/Sub channels**, caching group membership ACLs at the Chat Service.
- **Media & End-to-End Encryption (E2EE):** Upload images/voice notes directly to **S3 via pre-signed URLs**, run async malware/thumbnail workers, and store only the `{media_id, url, mime, size}` pointer in `messages_by_conversation`. With **E2EE** (e.g., Signal Double Ratchet), the server only relays opaque ciphertext—disabling server-side full-text search and requiring rich push previews to be decrypted on-device via a Notification Service Extension.
- **Multi-region & lifecycle:** Pin users to their home region's gateway/Cassandra DC and replicate across regions asynchronously; support message tombstoning/GDPR deletion and cold archival of old time-buckets to object storage. Alert on gateway reconnect rate, Kafka consumer lag, and Cassandra write `p99`.
### Common mistakes
- **Trusting client timestamps for ordering:** Causes out-of-order messages across timezones and skewed clocks.
- **Sending full message payloads in push notifications without size checks:** APNs/FCM payloads have strict byte limits (~4KB); send a truncated preview and sync full content over HTTPS/WebSocket.
- **Killing stateful pods without draining:** Triggers cascading auth and TLS handshake storms.

## Worked Example

Suppose an illustrative chat platform models conversations in Cassandra/ScyllaDB partitioned by `(conversation_id, bucket)` so each partition stays bounded while supporting fast reverse-chronological pagination:

```sql
CREATE TABLE messages_by_conversation (
  conversation_id UUID,
  bucket          TEXT,      -- e.g. '2026-12'
  message_id      BIGINT,    -- server-assigned Snowflake ID
  sender_id       UUID,
  client_msg_id   UUID,
  body            TEXT,
  created_at      TIMESTAMP,
  PRIMARY KEY ((conversation_id, bucket), message_id)
) WITH CLUSTERING ORDER BY (message_id DESC);
```

And a client-side reconnection loop uses exponential backoff with full jitter to protect gateways during node restarts:

```ts
function nextReconnectDelayMs(attempt: number, baseMs = 500, capMs = 30000): number {
  const exp = Math.min(capMs, baseMs * Math.pow(2, attempt));
  return Math.floor(Math.random() * exp);
}
```
