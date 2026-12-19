---
slug: http2-http3
number: 99
title: HTTP/2 & HTTP/3
track: performance-networking
summary: >-
  HTTP/2 multiplexes streams over TCP with header compression; HTTP/3 runs over
  QUIC to eliminate TCP head-of-line blocking.
prerequisites:
  - tcp-vs-udp
  - tls
related:
  - grpc
  - latency
  - tail-latency
  - cdn
quiz:
  beginner:
    - question: What major problem in HTTP/1.1 did HTTP/2 solve with multiplexing?
      options:
        - >-
          It allowed multiple concurrent requests and responses to share a
          single connection without waiting in line behind one another at the
          HTTP layer
        - It removed the need for IP addresses
        - It replaced JSON with XML
        - It disabled TLS encryption
      answer: 0
      explanation: >-
        HTTP/1.1 allowed only one active request per TCP connection at a time
        (forcing browsers to open ~6 parallel connections); HTTP/2 multiplexes
        independent streams over one connection.
    - question: What transport protocol does HTTP/3 use instead of TCP?
      options:
        - ICMP
        - QUIC (built over UDP with integrated TLS 1.3)
        - FTP
        - Raw Ethernet frames
      answer: 1
      explanation: >-
        HTTP/3 replaces TCP with QUIC over UDP, integrating TLS 1.3 into the
        transport handshake and isolating streams from one another.
    - question: 'What is header compression (HPACK in HTTP/2, QPACK in HTTP/3) used for?'
      options:
        - Encrypting the URL path
        - Compressing MP4 video files
        - >-
          Shrinking repetitive HTTP headers (like User-Agent, Cookie,
          Authorization) across requests on the same connection
        - Speeding up DNS lookups
      answer: 2
      explanation: >-
        Repeated headers waste hundreds of bytes per request; HPACK/QPACK
        maintain a dynamic header table to send compact index references.
  intermediate:
    - question: >-
        Why does HTTP/2 still suffer from head-of-line blocking on lossy
        wireless networks?
      options:
        - HTTP/2 forbids multiplexing on mobile devices
        - HTTP/2 uses 10-second timeouts by default
        - HPACK disables TLS
        - >-
          All HTTP/2 streams share one underlying TCP byte stream, so losing one
          TCP packet stalls every multiplexed stream until retransmission
      answer: 3
      explanation: >-
        HTTP/2 fixed application-layer HoL blocking, but TCP itself still
        enforces strict in-order byte delivery across the whole socket.
    - question: >-
        How does HTTP/3 (QUIC) survive a mobile phone switching from Wi-Fi to 5G
        cellular without dropping the connection?
      options:
        - >-
          QUIC identifies connections by a 64-bit Connection ID rather than the
          4-tuple (src IP, src port, dst IP, dst port), enabling seamless
          connection migration
        - By keeping the exact same Wi-Fi IP address on 5G
        - It falls back to HTTP/1.0 automatically
        - It buffers packets in DNS
      answer: 0
      explanation: >-
        Because TCP ties a connection to the client's IP/port, switching
        networks breaks the socket; QUIC's Connection ID lets the server
        seamlessly migrate the session to the new IP.
    - question: >-
        Why do some enterprise or public Wi-Fi networks still fall back from
        HTTP/3 to HTTP/2?
      options:
        - HTTP/3 does not support GET requests
        - >-
          Some corporate firewalls and middleboxes block or rate-limit UDP port
          443
        - HTTP/3 cannot carry JSON
        - Browsers only support HTTP/3 on localhost
      answer: 1
      explanation: >-
        Legacy firewalls sometimes drop UDP/443 traffic; browsers use Happy
        Eyeballs / Alt-Svc racing to fall back smoothly to HTTP/2 over TCP/443.
scenario:
  prompt: >
    Your mobile app serves commuters who frequently walk out of home Wi-Fi onto
    5G cellular while loading feeds and uploading photos.

    Currently, your edge CDN only supports HTTP/1.1 and HTTP/2 over TCP.

    Telemetry shows:

    - 14% of mobile sessions suffer connection resets during Wi-Fi-to-5G
    handoffs.

    - Under 3% packet loss on crowded trains, p99 feed load time jumps 4x
    because all multiplexed API calls on the single HTTP/2 connection stall
    together.


    Explain how enabling HTTP/3 (QUIC) at your CDN edge addresses both issues,
    and what fallback/operational checks you need.
  hints:
    - Connect Wi-Fi-to-5G handoffs to QUIC Connection IDs.
    - >-
      Connect train packet loss to independent QUIC streams vs. single TCP
      stream HoL blocking.
  answer: >
    1. **Eliminate TCP HoL blocking across streams:** With HTTP/3 over QUIC,
    each API call uses an independent QUIC stream. Losing a packet belonging to
    an image upload only delays that stream—feed JSON streams continue arriving
    immediately.

    2. **Enable seamless connection migration:** QUIC binds the session to a
    **Connection ID** instead of the client IP/port 4-tuple. When the phone
    switches from Wi-Fi to 5G, it sends packets from its new IP with the same
    Connection ID and valid TLS keys, avoiding TCP+TLS re-handshakes.

    3. **Faster setup with 1-RTT / 0-RTT:** QUIC combines transport and TLS 1.3
    handshakes (1 RTT cold, 0 RTT on resumption for safe idempotent `GET`s).

    4. **Operational checks:** Advertise `Alt-Svc: h3=":443"` from the CDN edge,
    ensure UDP/443 is open on edge firewalls/load balancers, and keep HTTP/2
    enabled as an automatic fallback for restrictive corporate networks that
    block UDP.
---

## Beginner

**HTTP/2** and **HTTP/3** are modern versions of HTTP designed to load web pages and APIs faster over high-latency networks. HTTP/2 introduced **stream multiplexing** and header compression over a single TCP connection; HTTP/3 keeps those benefits while moving from TCP to **QUIC** (over UDP) to eliminate TCP stalls and speed up handshakes.

**Analogy:** **HTTP/1.1** is a single-lane checkout where customer #2 waits until customer #1 finishes paying. **HTTP/2** opens multiple cashiers inside one shared hallway—faster, unless someone drops a crate in the hallway and blocks every cashier (TCP head-of-line blocking). **HTTP/3** gives each cashier their own separate door (QUIC streams), so one dropped crate never blocks the others.

```mermaid
flowchart LR
  subgraph H2["HTTP/2 over TCP"]
    S1["Stream 1"] --> TCP["Single TCP Stream (1 lost packet stalls all)"]
    S2["Stream 2"] --> TCP
  end
  subgraph H3["HTTP/3 over QUIC/UDP"]
    Q1["Stream 1"] --> QUIC["QUIC Transport (Independent streams + CID)"]
    Q2["Stream 2"] --> QUIC
  end
```

### When to use HTTP/2
- **Backend-to-backend / gRPC services:** Inside low-loss data centers, HTTP/2 multiplexing over persistent TCP connections is mature, fast, and universally supported by proxies.
- **Universal browser fallback:** Works through every firewall that allows TCP/443.

### When HTTP/3 shines
- **Mobile and lossy networks:** Commuters, cellular handoffs (Wi-Fi ↔ 5G), and high-RTT international users benefit most from independent streams and QUIC connection migration.

## Intermediate

HTTP/2 solved **HTTP-layer** head-of-line blocking, but exposed **TCP-layer** head-of-line blocking: because all streams share one TCP socket, a single lost packet pauses every stream in the kernel. HTTP/3 solves this by implementing reliable, ordered delivery **per stream** inside QUIC.

### Trade-offs and failure modes
- **QUIC handshake (1-RTT / 0-RTT) vs. TCP+TLS:** QUIC combines transport and TLS 1.3 negotiation into 1 RTT (0 RTT on session resumption, though 0-RTT early data is replayable and should only be used for idempotent requests).
- **UDP blocking & middleboxes:** Some corporate/hotel firewalls drop UDP/443, requiring clients to race HTTP/3 and HTTP/2 (`Happy Eyeballs`) and fall back to HTTP/2.
- **CPU cost of user-space QUIC:** TCP runs in the OS kernel with mature NIC hardware offloading (TSO/GRO); QUIC runs in user space and encrypts every packet individually, which can use slightly more CPU at extreme throughput unless tuned with GSO/eBPF.
- **Server-side connection migration routing:** Anycast/load-balancer fleets must route packets by **QUIC Connection ID** (not just source IP hash) so migrated connections land on the same edge termination server.

### Tunable knobs

| Setting | Typical value | Purpose |
| --- | --- | --- |
| `MAX_CONCURRENT_STREAMS` | `100–256` | Bounds parallel streams per HTTP/2 or HTTP/3 connection |
| `Alt-Svc` header | `h3=":443"; ma=86400` | Signals browsers to upgrade future requests to HTTP/3 |
| `0-RTT` early data | `GET`/`HEAD` only | Cuts resumption latency without replay risk on writes |
| Idle connection timeout | `30–120 s` | Balances connection reuse against edge memory |

### Common mistakes
- **Assuming HTTP/2 needs 6 parallel domains (domain sharding):** Domain sharding was an HTTP/1.1 workaround; on HTTP/2 and HTTP/3 it hurts performance by splitting connections and breaking HPACK/QPACK compression.
- **Allowing non-idempotent POSTs in QUIC 0-RTT:** Network attackers can replay 0-RTT packets; restrict 0-RTT strictly to idempotent reads.
- **Forgetting UDP/443 in load balancer security groups:** Advertising `Alt-Svc: h3` when UDP/443 is blocked forces clients to waste time timing out before falling back.

## Worked Example

Consider a mobile client loading two resources simultaneously (`Stream 1: /feed.json`, `Stream 3: /avatar.jpg`) while walking from home Wi-Fi (`192.0.2.10`) onto 5G (`198.51.100.77`):

```text
--- 1. Multiplexing under packet loss (Packet for Stream 3 drops) ---
HTTP/2 (TCP):
  t=0 ms:   Server sends TCP packet #10 (Stream 3 data) -> LOST
  t=5 ms:   Server sends TCP packet #11 (Stream 1 /feed.json) -> Arrives!
  t=5 ms:   Client OS kernel holds packet #11 waiting for #10. /feed.json STALLS.
  t=220 ms: Packet #10 retransmitted -> Both Stream 1 and Stream 3 unblock at 220 ms.

HTTP/3 (QUIC):
  t=0 ms:   Server sends QUIC Packet #10 (Stream 3 frame) -> LOST
  t=5 ms:   Server sends QUIC Packet #11 (Stream 1 /feed.json) -> Arrives!
  t=5 ms:   Stream 1 delivers /feed.json to app IMMEDIATELY at 5 ms!
  t=220 ms: Only Stream 3 waits for Packet #10 retransmission.

--- 2. Connection Migration (Wi-Fi -> 5G handoff) ---
HTTP/2 (TCP):
  Client IP changes 192.0.2.10 -> 198.51.100.77.
  TCP socket is tied to old 4-tuple -> Connection resets (RST).
  Client must pay full DNS/TCP + TLS handshake (2-3 RTTs) to reconnect.

HTTP/3 (QUIC):
  Client sends QUIC Packet from new IP 198.51.100.77 with Connection ID = 0x9a4f2c11.
  Server validates encrypted packet + CID -> Migrates session in 0 extra RTTs!
```
