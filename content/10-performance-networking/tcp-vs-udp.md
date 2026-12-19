---
slug: tcp-vs-udp
number: 98
title: TCP vs UDP
track: performance-networking
summary: >-
  TCP provides an ordered, reliable byte stream with congestion and flow
  control; UDP trades reliability for low overhead.
prerequisites: []
related:
  - http2-http3
  - latency
  - dns
  - tail-latency
quiz:
  beginner:
    - question: >-
        Which transport protocol guarantees that bytes arrive in order and
        without gaps?
      options:
        - UDP
        - ICMP
        - TCP
        - ARP
      answer: 2
      explanation: >-
        TCP uses sequence numbers, acknowledgments (ACKs), and retransmissions
        to deliver a reliable, ordered byte stream.
    - question: 'Why do live video calls, online games, and DNS lookups commonly use UDP?'
      options:
        - UDP automatically encrypts all packets
        - UDP guarantees zero packet loss on Wi-Fi
        - UDP has a 64 KB header that carries extra metadata
        - >-
          UDP avoids connection-handshake delay and retransmission stalls when a
          brief lost frame is better skipped than waited for
      answer: 3
      explanation: >-
        For real-time audio/video or single-packet DNS queries, waiting for an
        old lost packet to be retransmitted hurts more than skipping it or
        retrying at the app layer.
    - question: What is the TCP 3-way handshake?
      options:
        - SYN -> SYN-ACK -> ACK
        - GET -> 200 OK -> CLOSE
        - PING -> PONG -> DONE
        - DNS -> TLS -> HTTP
      answer: 0
      explanation: >-
        TCP establishes a connection by exchanging SYN, SYN-ACK, and ACK
        packets, which costs 1 full network round trip (RTT) before data flows.
  intermediate:
    - question: What is TCP head-of-line (HoL) blocking?
      options:
        - When a firewall blocks port 80
        - >-
          When one lost TCP packet stalls delivery of all subsequent packets in
          the stream to the application until the lost packet is retransmitted
        - When UDP packets arrive out of order and crash the kernel
        - When DNS TTL expires mid-connection
      answer: 1
      explanation: >-
        Because TCP presents a single ordered byte stream, the OS kernel buffers
        later packets until the missing sequence number arrives, adding tail
        latency.
    - question: >-
        What is the difference between TCP flow control and TCP congestion
        control?
      options:
        - Congestion control sets the TLS cipher suite
        - >-
          Flow control only applies to UDP; congestion control only applies to
          HTTP
        - >-
          Flow control prevents overwhelming the *receiver's* buffer (rwnd),
          while congestion control prevents overwhelming the *network* path
          (cwnd)
        - They are identical names for the 3-way handshake
      answer: 2
      explanation: >-
        The sender limits unacknowledged bytes to min(rwnd, cwnd), protecting
        both the receiving application's memory and shared intermediate routers.
    - question: >-
        Why must an application protocol built directly on raw UDP implement its
        own congestion control?
      options:
        - UDP requires a 3-way handshake before sending data
        - The Linux kernel drops all UDP packets larger than 10 bytes
        - UDP cannot carry binary payloads
        - >-
          UDP has no built-in rate-limiting or backoff, so an unthrottled sender
          can saturate network links and cause congestion collapse
      answer: 3
      explanation: >-
        Protocols like QUIC (which runs over UDP) implement their own modern
        congestion control, reliability, and encryption on top of UDP datagrams.
scenario:
  prompt: >
    You are designing a multiplayer game state-sync server that broadcasts
    player positions 30 times per second (every 33 ms) to 16 players in a match.

    The prototype used a single TCP socket per player. Players on Wi-Fi with 2%
    packet loss complain that characters freeze for 400 ms and then teleport
    forward all at once.


    Explain why TCP causes the freeze-and-teleport behavior and how switching to
    UDP (or a hybrid TCP+UDP design) fixes it.
  hints:
    - >-
      Think about what happens to newer position updates when one old TCP packet
      is dropped.
    - >-
      Distinguish ephemeral position updates from critical events like 'match
      ended' or 'item purchased'.
  answer: >
    **Why TCP causes freezing:** When a single packet carrying position at
    `t=100 ms` is dropped on Wi-Fi, TCP's ordered-stream guarantee holds back
    `t=133 ms`, `t=166 ms`, and `t=200 ms` in the kernel receive buffer until
    `t=100 ms` is retransmitted and acknowledged. When it finally arrives, the
    client processes all queued updates at once—causing a freeze followed by
    teleportation.


    **How to fix it:**

    1. **Use UDP for ephemeral state updates:** Send position/velocity snapshots
    as unreliable, sequenced UDP datagrams. If packet #42 is lost, the client
    simply discards it and renders packet #43 immediately.

    2. **Keep reliable delivery only for critical events:** Send chat messages,
    inventory changes, and match state over a reliable channel (either a
    separate TCP connection or reliable streams over QUIC/custom ACK layer).

    3. **Cap send rate and packet size:** Keep datagrams under the path MTU
    (~1,200 bytes) to avoid IP fragmentation and respect congestion control.
---

## Beginner

**TCP (Transmission Control Protocol)** and **UDP (User Datagram Protocol)** are the two foundational transport protocols of the internet. TCP gives you a reliable, ordered, congestion-controlled byte stream, while UDP gives you lightweight, connectionless datagrams with minimal overhead and no delivery guarantees.

**Analogy:** **TCP** is registered mail with numbered pages and signed receipts—if page 3 gets lost, the receiver waits for page 3 to be re-sent before reading page 4. **UDP** is throwing postcards over a fence—fast and lightweight, with no handshake, though an occasional postcard might arrive out of order or get lost.

```mermaid
sequenceDiagram
  participant Client
  participant Server
  Note over Client,Server: TCP: 1 RTT handshake before data
  Client->>Server: SYN
  Server->>Client: SYN-ACK
  Client->>Server: ACK + Data
  Server->>Client: ACK
  Note over Client,Server: UDP: 0-RTT datagram, no handshake
  Client->>Server: Datagram 1 (Data)
  Client->>Server: Datagram 2 (Data)
```

### When to use TCP
- **APIs, web traffic, and databases:** HTTP/1.1, HTTP/2, gRPC, PostgreSQL, and SSH where every single byte must arrive intact and in order.
- **File transfers and streaming with buffers:** Downloads and VOD video where completeness matters more than millisecond jitter.

### When to use UDP
- **Real-time media and gaming:** Voice/video calls (WebRTC) and fast-paced game state where stale packets are useless.
- **Short request-response & custom transports:** DNS queries and modern transports like **QUIC** (used by HTTP/3), which build reliability and encryption cleanly on top of UDP.

## Intermediate

TCP's guarantees come from stateful machinery in the OS kernel—and that machinery introduces **latency and head-of-line blocking** under lossy or high-speed networks.

### Trade-offs and failure modes
- **Head-of-line (HoL) blocking:** TCP delivers a single ordered byte stream. Even if 10 independent HTTP/2 streams share one TCP connection, losing 1 packet stalls *all 10 streams* until retransmission completes.
- **Handshake + slow-start overhead:** A new TCP connection pays 1 RTT for `SYN/SYN-ACK/ACK` (plus 1–2 RTTs for TLS) and starts with a small initial congestion window (`cwnd`, typically ~10 packets / ~14 KB), making short-lived connections slow.
- **UDP MTU fragmentation:** Sending a UDP datagram larger than the path MTU (typically 1,500 bytes, or ~1,200 bytes safely over the internet) causes IP-layer fragmentation; if *any* fragment drops, the entire datagram is lost.
- **Congestion collapse on raw UDP:** Because UDP does not back off on packet loss, applications sending bulk data over UDP must implement congestion control (e.g., BBR, Cubic, or QUIC) or they will overwhelm networks.

### Tunable knobs

| Protocol / Knob | Typical value | Purpose |
| --- | --- | --- |
| TCP `keepalive` / pooling | Reuse connections | Avoids repeated 1-RTT TCP + TLS handshakes |
| TCP `TCP_NODELAY` | Enabled (`1`) | Disables Nagle's algorithm to avoid 40–200 ms small-write stalls |
| TCP listen `backlog` | `1,024–4,096` | Prevents `SYN` drops during connection bursts |
| UDP safe payload size | `<= 1,200 bytes` | Avoids IP fragmentation across internet paths |

### Common mistakes
- **Opening a new TCP connection per RPC:** Destroys throughput and adds 2–3 RTTs of handshake + slow-start overhead on every call.
- **Leaving Nagle's algorithm + Delayed ACK interacting:** Sending small unbuffered writes on TCP without `TCP_NODELAY` can trigger 40 ms–200 ms artificial pauses.
- **Assuming UDP means "no reliability needed":** Even real-time apps usually need sequence numbers, jitter buffers, and selective reliability for control messages.

## Worked Example

Compare how a client and server exchange two 200-byte messages (`msg1`, `msg2`) when packet #1 (`msg1`) is lost on the wire:

```text
--- TCP Flow (Ordered Byte Stream) ---
0 ms:   Client -> Server: SYN
20 ms:  Server -> Client: SYN-ACK                 (1 RTT spent on handshake)
40 ms:  Client -> Server: ACK + [Seq=1: msg1]     (DROPPED on network!)
45 ms:  Client -> Server: [Seq=201: msg2]         (Arrives at Server kernel, HELD in buffer!)
        ^ Server app CANNOT read msg2 yet because Seq=1..200 is missing (HoL blocking).
240 ms: Client RTO fires -> Retransmits [Seq=1: msg1]
260 ms: Server receives msg1 -> Kernel delivers BOTH msg1 and msg2 to app at 260 ms.

--- UDP Flow (Independent Datagrams) ---
0 ms:   Client -> Server: Datagram #1 (msg1)      (DROPPED on network!)
5 ms:   Client -> Server: Datagram #2 (msg2)      (Arrives at Server app at 25 ms!)
        ^ Server app reads msg2 immediately at 25 ms with zero handshake and zero HoL stall.
        (If reliability is needed, app/QUIC only retransmits Datagram #1 without blocking #2.)
```
