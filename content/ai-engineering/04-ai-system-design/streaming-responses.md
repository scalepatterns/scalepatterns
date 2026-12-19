---
slug: streaming-responses
number: 174
title: Streaming Responses
track: ai-system-design
summary: >-
  Delivering tokens incrementally as they are generated to reduce perceived
  latency.
prerequisites:
  - server-sent-events
  - http-and-status-codes
related:
  - time-to-first-token
  - timeouts
  - llm-gateways
quiz:
  beginner:
    - question: >-
        Why do chat interfaces stream LLM responses token by token instead of
        waiting for the full completion?
      options:
        - >-
          Users see the first words quickly instead of staring at a blank
          spinner for several seconds
        - Streaming reduces the total number of tokens billed by the provider
        - Streaming bypasses the need for authentication headers
        - Streaming forces the model to skip the prefill phase
      answer: 0
      explanation: >-
        Streaming does not change total generation time much, but it drastically
        improves perceived latency because users can start reading as soon as
        the first tokens arrive.
    - question: >-
        Which HTTP transport is most commonly used for unidirectional
        server-to-client LLM token streaming?
      options:
        - FTP passive mode
        - Server-Sent Events (SSE) over HTTP
        - DNS TXT record polling
        - ICMP echo replies
      answer: 1
      explanation: >-
        SSE uses a standard HTTP response with Content-Type text/event-stream to
        push incremental text chunks from server to browser without WebSocket
        upgrade complexity.
    - question: >-
        What happens to an in-flight streaming generation if the client closes
        the browser tab mid-response and the backend ignores disconnect signals?
      options:
        - The GPU immediately pauses and refunds all prior tokens
        - The HTTP status code automatically switches from 200 to 404
        - >-
          The backend keeps consuming GPU compute and tokens for a user who is
          no longer listening
        - The browser caches the unreceived tokens offline
      answer: 2
      explanation: >-
        Without client-disconnect propagation (abort signals), the backend and
        upstream LLM continue generating and billing tokens even after the user
        has left.
  intermediate:
    - question: >-
        Why can a standard reverse proxy break LLM token streaming even when the
        upstream model streams properly?
      options:
        - Reverse proxies strip the request body before forwarding
        - Reverse proxies convert UTF-8 tokens into PNG images
        - Reverse proxies reject HTTP 200 status codes on POST requests
        - >-
          Reverse proxies often buffer responses by default until the upstream
          closes or a buffer fills
      answer: 3
      explanation: >-
        Nginx, CDNs, or API gateways with response buffering enabled hold small
        SSE chunks until a 4 KB–32 KB buffer fills, causing bursty stalls unless
        buffering is explicitly disabled.
    - question: >-
        How should an application handle an upstream error that occurs after
        HTTP 200 headers and the first 20 tokens have already been streamed?
      options:
        - >-
          Emit a structured error event in the stream before closing so the
          client knows the output is incomplete
        - Send a second HTTP 500 status line in the middle of the body
        - Silently close the TCP connection with no signal
        - >-
          Retry the entire prompt from scratch and append it seamlessly to the
          partial text
      answer: 0
      explanation: >-
        HTTP status codes cannot change after headers are sent; the stream must
        emit an explicit error event (and stop) so the UI can show a retry or
        partial-output warning instead of treating truncated text as complete.
    - question: >-
        What is the difference between a request-level total timeout and an
        inter-token idle timeout in streaming?
      options:
        - >-
          Request-level timeouts apply only to GET requests; idle timeouts apply
          to POST
        - >-
          An idle timeout aborts only if no new token arrives within a short
          window, allowing long valid generations to finish
        - Idle timeouts disable SSE heartbeat comments
        - They are identical and should always share the same 2-second value
      answer: 1
      explanation: >-
        A long 1,500-token answer may legitimately take 25 seconds total, so a
        short total timeout would kill healthy streams, whereas a 5–10 second
        inter-token idle timeout catches stalled streams quickly.
scenario:
  prompt: |
    Users complain that your AI writing assistant hangs with a spinner for 6
    seconds and then dumps an entire paragraph at once, even though your FastAPI
    code uses `StreamingResponse` and calls the LLM provider with `stream=True`.
    Additionally, when users click "Stop generating" in the UI, your provider
    token bill still shows full 800-token completions.
    Identify the likely causes and how you would fix both issues.
  hints:
    - >-
      Check what sits between FastAPI and the browser (Nginx, ALB, CDN, or
      middleware).
    - >-
      Think about how cancellation propagates from the browser `AbortController`
      through FastAPI to the upstream provider SDK.
  answer: |
    1. **Fix buffered streaming (the 6-second dump):**
       - Disable proxy response buffering at the ingress layer (e.g., `proxy_buffering off;` in Nginx and `X-Accel-Buffering: no` response header from FastAPI).
       - Remove any FastAPI/Starlette middleware (such as GZip compression or response-logging middleware) that buffers the full body before flushing.
       - Emit standard SSE frames (`data: ...\n\n`) and flush immediately per chunk.
    2. **Fix wasted tokens on "Stop generating":**
       - Wire the browser's `AbortController` to close the fetch stream when the user clicks Stop.
       - In FastAPI, check `await request.is_disconnected()` (or handle `asyncio.CancelledError` in the async generator) and close the upstream provider stream inside a `try/finally` block so the provider stops decoding immediately.
    3. **Add streaming-aware timeouts:**
       - Use a short connect/TTFT timeout plus an inter-token idle timeout (e.g., 10 s) rather than a tight total-request timeout.
---

## Beginner

**Streaming responses** send generated tokens to the client incrementally—one token or small chunk at a time—as soon as the model produces them, rather than waiting for the entire completion to finish.

**Analogy:** Watching someone type a live message in chat feels fast because you start reading the first sentence immediately. Waiting 10 seconds in silence for a long email to appear all at once feels slow, even if the total writing time is identical.

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant LLM
  Client->>API: POST /chat (stream=true)
  API->>LLM: Forward streaming request
  LLM-->>API: Token 1
  API-->>Client: SSE data: Token 1
  LLM-->>API: Token 2..N
  API-->>Client: SSE data: Token 2..N
  LLM-->>API: [DONE]
  API-->>Client: SSE event: done
```

### When to use streaming
- **Interactive chat and copilots:** Whenever a human is reading the output in real time and perceived latency matters.
- **Long generations:** Multi-paragraph explanations, code generation, or reports that take more than 1–2 seconds to complete.

### When not to use streaming
- **Strict JSON / batch pipelines:** Background jobs or automated parsers that cannot act until the entire payload is validated.
- **Post-generation guardrails:** If a safety or PII filter must inspect the *entire* output before the user sees any word, streaming cannot release unverified tokens early.

## Intermediate

Streaming changes your HTTP, proxy, and error-handling architecture. Because HTTP headers (`200 OK`) are sent before the body finishes, you lose the ability to signal failures with HTTP status codes mid-stream.

### Trade-offs and failure modes
- **Proxy and middleware buffering:** Reverse proxies (like Nginx), CDNs, or gzip middleware often buffer small chunks to optimize network packets, silently turning streaming into a single delayed burst.
- **Mid-stream failures:** If the upstream model drops at token 150, the client has already received `200 OK`. Without an explicit SSE error frame, the UI may treat the truncated sentence as a complete answer.
- **Zombie generations on disconnect:** If a user closes the tab or clicks Stop and your backend does not cancel the upstream HTTP stream, your server keeps paying for tokens nobody reads.
- **Structured output parsing:** Incremental JSON requires either a streaming parser or buffering until completion.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Inter-token idle timeout | `5–15 s` | Aborts stalled streams without killing long valid responses |
| SSE heartbeat interval | `15–30 s` | Keeps proxies from closing idle connections during tool calls |
| Proxy buffering | `off` (`X-Accel-Buffering: no`) | Forces proxies to flush each token chunk immediately |
| Chunk batching | `1–5 tokens` or `20–50 ms` | Balances smooth UI rendering against syscall/frame overhead |

### Common mistakes
- **Using a short total request timeout:** A 5-second total timeout kills healthy 800-token streams; separate TTFT timeout from inter-token idle timeout.
- **Forgetting `finally` cleanup:** Failing to close the upstream async client on `CancelledError` leaks connections and wastes GPU compute.
- **Enabling GZip on SSE:** Compression buffers chunks to build compression blocks, destroying real-time delivery.

## Worked Example

Below is a FastAPI SSE endpoint that disables proxy buffering, emits explicit error events if the stream breaks mid-flight, and cancels the upstream stream when the client disconnects:

```python
import json
from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse

app = FastAPI()

@app.post("/chat/stream")
async def chat_stream(request: Request, prompt: str):
    async def event_generator():
        stream = await llm_client.create_stream(prompt)
        try:
            async for chunk in stream:
                if await request.is_disconnected():
                    break
                payload = json.dumps({"delta": chunk.text})
                yield f"data: {payload}\n\n"
            yield "event: done\ndata: {}\n\n"
        except Exception as exc:
            # HTTP 200 is already sent; signal failure inside the stream
            err = json.dumps({"error": "upstream_interrupted", "detail": str(exc)})
            yield f"event: error\ndata: {err}\n\n"
        finally:
            await stream.aclose()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
```

Setting `X-Accel-Buffering: no` prevents Nginx from holding chunks in memory, while `finally: await stream.aclose()` stops upstream generation as soon as the client disconnects.
