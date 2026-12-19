---
slug: grpc
number: 100
title: gRPC
track: performance-networking
summary: >-
  gRPC is an RPC framework commonly using Protocol Buffers over HTTP/2,
  supporting unary and streaming calls.
prerequisites:
  - http2-http3
  - timeouts
related:
  - schema-versioning
  - load-balancing
  - tail-latency
  - api-versioning
quiz:
  beginner:
    - question: >-
        What serialization format and transport protocol does gRPC use by
        default?
      options:
        - XML over SMTP
        - CSV over UDP
        - Protocol Buffers (binary) over HTTP/2
        - HTML over WebSockets
      answer: 2
      explanation: >-
        gRPC pairs compact, strongly typed binary Protocol Buffers (.proto
        schemas) with HTTP/2 multiplexing and streaming.
    - question: Which four communication patterns does gRPC support natively?
      options:
        - Only GET and POST
        - Only file transfers
        - Only pub/sub broadcast
        - 'Unary, server streaming, client streaming, and bidirectional streaming'
      answer: 3
      explanation: >-
        gRPC supports standard request-response (unary) as well as
        server-streaming, client-streaming, and full-duplex bidirectional
        streams over HTTP/2.
    - question: >-
        Why are numeric field tags (like `= 1`, `= 2`) required in `.proto`
        message definitions?
      options:
        - >-
          They identify fields compactly on the wire in binary encoding and
          preserve backward compatibility when field names change
        - They define the sorting order of database rows
        - They set the HTTP status code
        - They control the TCP port number
      answer: 0
      explanation: >-
        Protobuf serializes field numbers instead of string field names, making
        payloads smaller and allowing safe schema evolution as long as tag
        numbers are never reused.
  intermediate:
    - question: >-
        Why does placing a standard L4 (TCP) load balancer in front of gRPC
        servers often cause uneven traffic distribution?
      options:
        - gRPC disables DNS resolution
        - >-
          gRPC uses long-lived HTTP/2 connections, so an L4 load balancer pins
          all multiplexed RPCs from a client connection to a single backend pod
        - L4 load balancers only forward UDP packets
        - HTTP/2 connections close after every single RPC
      answer: 1
      explanation: >-
        Because HTTP/2 multiplexes thousands of RPCs onto one TCP connection, L4
        balancing only balances at connection setup; you need L7 (HTTP/2-aware)
        load balancing or client-side load balancing.
    - question: >-
        How do gRPC deadlines propagate across a multi-hop microservice call
        chain?
      options:
        - They do not propagate; every hop uses an infinite timeout
        - Deadlines are stored in a central SQL table
        - >-
          gRPC transmits the remaining deadline in the `grpc-timeout` header so
          downstream services cancel abandoned work automatically when the
          caller's deadline expires
        - Deadlines only apply to client-streaming calls
      answer: 2
      explanation: >-
        Passing context deadlines ensures that if an outer gateway times out at
        200 ms, inner services stop burning CPU/DB capacity on an already-dead
        request.
    - question: >-
        What happens if you delete a field in a `.proto` file and immediately
        reuse its tag number (`= 3`) for a different data type?
      options:
        - Nothing; protobuf automatically converts types
        - gRPC falls back to JSON
        - The compiler automatically increments all tag numbers
        - >-
          Old clients and new servers silently misinterpret binary bytes,
          corrupting data or failing deserialization
      answer: 3
      explanation: >-
        Never reuse deleted protobuf tag numbers; mark removed numbers and names
        with `reserved` in the `.proto` file.
scenario:
  prompt: >
    You migrated an internal Order Service from REST/JSON to gRPC over HTTP/2.

    After scaling Order Service from 2 pods to 8 pods behind a Kubernetes
    ClusterIP (L4 iptables) Service, you notice that 2 pods are at 90% CPU while
    the 6 new pods sit at 0% CPU.

    Additionally, when an upstream checkout call times out at 300 ms, Order
    Service keeps running expensive 2-second queries on the database.


    Diagnose both problems and describe the exact fixes.
  hints:
    - >-
      Think about how Kubernetes ClusterIP (L4) handles long-lived HTTP/2 TCP
      connections.
    - >-
      Think about how gRPC handles per-RPC timeouts and cancellation
      propagation.
  answer: >
    1. **Fix L4 connection pinning:** Kubernetes ClusterIP routes at L4 (per TCP
    connection), so existing clients keep multiplexing all gRPC calls onto their
    original long-lived TCP connections to the first 2 pods. Fix this by using
    an **L7 HTTP/2-aware load balancer/mesh** (Envoy, Linkerd, Istio),
    **headless Service + client-side gRPC load balancing** (`round_robin`), or
    setting `max_connection_age` on the gRPC server so clients periodically
    reconnect and spread across new pods.

    2. **Fix wasted work after caller timeout:** Always set explicit **gRPC
    deadlines** on every client call (`context.WithTimeout` / `deadline`) and
    pass that same context into downstream DB/RPC calls (`ctx` in SQL driver).
    When the 300 ms deadline expires, gRPC sends `RST_STREAM` (`CANCELLED`) and
    downstream queries abort immediately.
---

## Beginner

**gRPC** is a high-performance, open-source Remote Procedure Call (RPC) framework. Instead of hand-writing REST endpoints and parsing verbose JSON, you define service methods and message schemas in a `.proto` file using **Protocol Buffers**, and gRPC generates strongly typed client and server code that communicates over **HTTP/2**.

**Analogy:** REST/JSON is like mailing paper forms filled out in full English sentences ("first_name: Alice"). gRPC/Protobuf is like two factories using a shared numbered template (`1: Alice`) over a high-speed pneumatic tube—much smaller messages, automatic type checking, and multiple messages flowing simultaneously.

```mermaid
sequenceDiagram
  participant Client
  participant Server
  Note over Client,Server: Single HTTP/2 Connection (grpc-timeout: 250m)
  Client->>Server: HEADERS + Protobuf Request (Stream 1)
  Server-->>Client: Protobuf Response + Status OK (Stream 1)
  Client->>Server: HEADERS + Protobuf Request (Stream 3)
  Note over Client: Deadline expires at 250 ms
  Client->>Server: RST_STREAM CANCELLED (Stream 3)
```

### When to use gRPC
- **Internal microservice-to-microservice APIs:** Low latency, compact binary payloads, and strong cross-language contracts (Go, Java, Python, Rust, TypeScript).
- **Streaming workloads:** Live telemetry, chat, or progress feeds using server/client/bidirectional streaming.

### When not to use gRPC
- **Public browser-facing APIs without a proxy:** Browsers cannot speak raw gRPC HTTP/2 frames directly without `gRPC-Web` or an HTTP/JSON transcoding gateway (like Envoy).
- **Human-readable debugging priority:** Curl and browser dev tools inspect JSON natively, whereas Protobuf requires schema files or reflection tools (`grpcurl`).

## Intermediate

gRPC's speed comes from **HTTP/2 multiplexing + binary Protobuf**, which also introduces operational nuances around **load balancing, deadlines, and schema evolution**.

### Trade-offs and failure modes
- **L4 vs. L7 load balancing:** Because a gRPC client opens one persistent HTTP/2 TCP connection and multiplexes thousands of RPCs onto it, an L4 (TCP) load balancer only balances at connection creation. New backend pods receive zero traffic unless you use **L7 HTTP/2-aware proxies**, **client-side load balancing**, or `MAX_CONNECTION_AGE` to force periodic reconnects.
- **Missing deadlines:** Calling gRPC without a deadline defaults to waiting forever. Always attach a `deadline`/`timeout` and propagate the `context` to downstream DB queries so canceled RPCs stop burning CPU.
- **Tag-number reuse in `.proto`:** Protobuf wire format identifies fields by integer tag (`1`, `2`, ...). Reusing a deleted field's tag causes silent binary corruption; always mark retired tags `reserved`.
- **Large message payloads:** gRPC buffers whole messages in memory (default max 4 MB); for multi-megabyte files, use streaming chunks or object-storage pre-signed URLs.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Per-RPC deadline | `50 ms–2 s` | Prevents hung calls and propagates cancellation |
| `max_connection_age` | `1–5 minutes` | Forces periodic reconnects for L4 LB rebalancing |
| `max_receive_message_size` | `4 MB` (default) | Bounds memory per message; use streaming for larger data |
| Keepalive ping interval | `30–60 s` | Detects dead half-open TCP connections early |

### Common mistakes
- **Using Kubernetes default ClusterIP (L4) for gRPC:** Leaves new pods idle after autoscaling.
- **Omitting deadlines on client calls:** Allows slow dependencies to tie up server threads indefinitely.
- **Breaking `.proto` backward compatibility:** Changing a field's type or reusing a tag number breaks rolling deployments between old and new services.

## Worked Example

A minimal `.proto` contract with backward-safe field evolution (`reserved`), followed by a Go client call that enforces and propagates a `250 ms` deadline:

```protobuf
// order.proto
syntax = "proto3";
package orders.v1;

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (GetOrderResponse);
}

message GetOrderRequest {
  string order_id = 1;
}

message GetOrderResponse {
  reserved 2; // Retired field tag: never reuse!
  string order_id = 1;
  int64 total_cents = 3;
  string status = 4;
}
```

**Client call with explicit deadline and status handling (Go):**

```go
ctx, cancel := context.WithTimeout(parentCtx, 250*time.Millisecond)
defer cancel()

// gRPC automatically sends `grpc-timeout: 250m` in HTTP/2 headers.
resp, err := client.GetOrder(ctx, &ordersv1.GetOrderRequest{
    OrderId: "ord_12345",
})
if err != nil {
    if st, ok := status.FromError(err); ok && st.Code() == codes.DeadlineExceeded {
        // Upstream timed out; downstream server also received cancellation.
        return nil, fmt.Errorf("order lookup timed out after 250ms: %w", err)
    }
    return nil, err
}
```
