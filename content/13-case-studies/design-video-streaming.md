---
slug: design-video-streaming
number: 378
title: Design a Video Streaming Platform
track: interview-case-studies
summary: >-
  Resumable chunked uploads to object storage, parallel DAG transcoding to
  HLS/DASH adaptive bitrates, and multi-CDN edge delivery with origin shielding.
prerequisites:
  - cdn
  - edge-caching
related:
  - message-queues
  - horizontal-scaling
  - cost-optimization
  - tail-latency
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 8216: HTTP Live Streaming (HLS)"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc8216"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "Cloudflare Cache Reserve and Tiered Caching"
    org: "Cloudflare"
    url: "https://developers.cloudflare.com/cache/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Amazon S3 Multipart Upload Overview"
    org: "AWS"
    url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html"
    type: "official-doc"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why do video platforms upload large raw files directly to Object Storage
        (e.g., S3) via pre-signed URLs instead of proxying them through app
        servers?
      options:
        - App servers cannot read binary bytes
        - >-
          Direct chunked uploads offload gigabytes of bandwidth and memory from
          stateless API servers and support resumable retries
        - Pre-signed URLs automatically transcode 4K video
        - S3 replaces the need for a CDN
      answer: 1
      explanation: >-
        Bypassing app servers for bulk byte transfer prevents NIC and memory
        exhaustion on your API fleet while enabling parallel multipart uploads.
    - question: >-
        What is the purpose of Adaptive Bitrate (ABR) streaming protocols like
        HLS and DASH?
      options:
        - To force every viewer to download 4K video regardless of connection speed
        - >-
          To split video into short segments at multiple bitrates so the player
          can switch quality seamlessly as network bandwidth changes
        - To store video inside relational database BLOB columns
        - To remove the need for audio codecs
      answer: 1
      explanation: >-
        ABR players fetch a manifest listing 360p–4K variants and dynamically
        pick the best segment bitrate for current throughput to minimize
        rebuffering.
    - question: >-
        Why is a global CDN essential for video playback?
      options:
        - CDNs generate SQL schemas
        - >-
          CDNs cache popular video segments at edge POPs close to viewers,
          cutting startup latency and origin egress costs
        - CDNs replace video codecs with JSON
        - CDNs eliminate the need for manifests
      answer: 1
      explanation: >-
        Serving terabits/sec of video from a central origin is slow and
        prohibitively expensive; edge caching serves repeat viewers locally.
  intermediate:
    - question: >-
        How do large platforms reduce transcoding time for a 2-hour 4K video
        from hours down to minutes?
      options:
        - By skipping audio encoding
        - >-
          By splitting the raw video at GOP (Group of Pictures) boundaries and
          transcoding chunks in parallel across a DAG worker fleet
        - By running FFmpeg inside the user's browser synchronously
        - By serving raw uncompressed frames
      answer: 1
      explanation: >-
        GOP-aligned chunking lets dozens of workers encode different segments
        and bitrate ladders concurrently before assembling the final manifest.
    - question: >-
        What problem does CDN Origin Shielding (tiered caching) solve when a
        viral video is newly published?
      options:
        - >-
          It collapses simultaneous cache misses from hundreds of edge POPs at
          a mid-tier cache so the origin object store is not overwhelmed
        - It converts HLS into WebSockets
        - It deletes old videos from S3
        - It bypasses TLS verification
      answer: 0
      explanation: >-
        Without an origin shield, 200+ edge POPs missing a newly published
        segment all fetch from S3 simultaneously; tiered caching reduces origin
        fetches to one per region.
    - question: >-
        Why should transcoding workers run in isolated, ephemeral containers
        with strict CPU/memory/time limits?
      options:
        - FFmpeg cannot run in Linux containers
        - >-
          Malformed or maliciously crafted video files can trigger memory
          exhaustion or crashes in media parsers
        - Containers automatically double video resolution
        - Ephemeral containers remove the need for object storage
      answer: 1
      explanation: >-
        Video decoders parse complex untrusted binary containers; sandboxing
        and resource limits contain poison-pill crashes and prevent host OOMs.
scenario:
  prompt: >
    A major creator uploads a 30-minute video that immediately gets 500,000
    concurrent viewers upon release. Because all 200 global CDN edge POPs have
    cold caches for the new segments, your origin S3 bucket and metadata API
    experience a massive egress and request spike, increasing Time-to-First-Frame
    from 1.2s to 9s.


    Design the upload-to-CDN architecture to prevent cold-start origin storms
    and keep startup latency under 2 seconds.
  hints:
    - Think about tiered CDN caching (Origin Shield) and pre-warming popular premieres.
    - Consider segment duration trade-offs and manifest caching.
  answer: >
    1. **CDN Origin Shield (Tiered Caching):** Place a regional mid-tier cache
    in front of S3 so 200 edge POP misses collapse into a handful of origin
    fetches.

    2. **Pre-warming for scheduled premieres:** Push the master manifest and
    first few segments (`seg_000..seg_005`) to major edge POPs before public
    release.

    3. **Short initial segments + ABR:** Use 2–4 second segments and start
    players at a safe mid-tier bitrate (e.g., 720p) before stepping up to 4K,
    ensuring fast Time-to-First-Frame.
---

## Beginner

A **video streaming platform** ingests large user-uploaded videos, transcodes them into multiple resolutions and codecs, and delivers smooth playback globally across unpredictable network connections.

**Analogy:** Think of a global book publisher. Authors send a single giant manuscript to the printing hub (object storage). Automated presses (transcoding DAG) produce hardcover, paperback, and pocket editions (4K, 1080p, 360p) and ship boxes to local bookstores in every city (CDN edge POPs) so readers pick up copies locally.

```mermaid
flowchart LR
  Creator["Creator Client"] -- "1. Get pre-signed URL" --> UploadAPI["Upload Service"]
  Creator -- "2. Multipart chunks" --> RawS3["Object Storage (Raw S3)"]
  RawS3 -- "3. UploadComplete event" --> Kafka["Kafka"]
  Kafka --> DAG["DAG Orchestrator (Temporal)"]
  DAG --> Workers["Parallel FFmpeg Workers (Split by GOP)"]
  Workers --> OutS3["Object Storage (HLS / DASH Segments)"]
  OutS3 --> Shield["CDN Origin Shield"]
  Shield --> Edge["Global Multi-CDN Edge POPs"]
  Edge -- "4. ABR Manifest + Segments" --> Viewer["Viewer Player"]
```

### Tech stack and information flow
- **Upload Path:** Client requests a multipart pre-signed URL from the Upload Service and uploads 5–10MB chunks directly to **S3/GCS** with resumable retries.
- **Transcoding Pipeline:** S3 completion triggers **Kafka** $\rightarrow$ **Temporal/DAG Orchestrator**, which splits the video at **GOP (Group of Pictures)** boundaries and fans out parallel **FFmpeg** workers to produce **HLS (`RFC 8216`) / DASH** segments (e.g., 360p, 720p, 1080p, 4K) and manifests.
- **Playback Path:** Viewer player fetches `.m3u8`/`.mpd` manifest from **Multi-CDN** edge POPs, measures download speed per segment, and adapts bitrate dynamically.

### When to use HLS vs. DASH
- **HLS (`RFC 8216`):** Universal support across Apple Safari/iOS and modern browsers; standard choice for broad reach.
- **MPEG-DASH:** Codec-agnostic ISO standard widely used on Android, smart TVs, and web players via MSE.

## Intermediate

Video platforms are **bandwidth-bound** on egress and **CPU/GPU-bound** on transcoding, making **chunked parallelism** and **CDN cache hierarchy** critical.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Segment duration** | Short (`2 s`) | Long (`10 s`) | Short segments speed up bitrate switching and startup, but increase manifest size and HTTP request count; **`2–6 s`** is the sweet spot. |
| **Codec selection** | H.264 (AVC) only | H.264 + VP9 / AV1 | H.264 plays everywhere; adding **AV1/VP9** cuts bandwidth 30–50% for high-traffic videos at higher transcode CPU cost. |
| **CDN strategy** | Single CDN | Multi-CDN + Origin Shield | **Multi-CDN** prevents regional provider outages and lets you route dynamically based on real-time RUM latency/cost. |

### SRE failure modes and mitigations
- **Cold-cache origin storm:** A premiere video misses all 200 edge POPs at once. **Mitigation:** Enable **CDN Origin Shield** (request collapsing) and pre-warm the manifest + initial segments for high-profile releases.
- **Poison-pill media files:** Corrupted containers crash FFmpeg workers in a loop. **Mitigation:** Run workers in sandboxed containers with strict memory/time caps and dead-letter after 2–3 failures.
- **CDN regional degradation:** One CDN POP or provider suffers packet loss, spiking rebuffer ratios. **Mitigation:** Collect client-side Real User Monitoring (RUM) telemetry and shift traffic via DNS/manifest steering to a healthy CDN.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Time-to-First-Frame (TTFF) | `< 1.5–2.0 s` | Measures playback startup responsiveness |
| Rebuffer ratio | `< 0.5%` of sessions | Primary viewer quality-of-experience SLI |
| HLS/DASH segment length | `2–6 s` | Balances ABR agility vs. CDN request overhead |
| Multipart upload chunk | `5–16 MB` | Enables fast parallel retries on mobile networks |

### Capacity estimation, live streaming, DRM & lifecycle
- **Illustrative sizing:** 500k concurrent viewers streaming at an average 4 Mbps (720p/1080p mix) consume ~2 Tbps of CDN edge egress; with a 95% CDN cache-hit ratio, origin S3 egress drops to ~100 Gbps. Storing 100k new 10-minute videos/day across 5 ABR renditions (~1 GB/video) adds ~100 TB/day (~36 PB/year) of object storage, making tiered storage (S3 Intelligent-Tiering/Glacier for cold tail videos) essential.
- **Live streaming vs. VOD:** Live ingest uses **RTMP/SRT/WebRTC** into stateful regional ingest POPs that segment streams in real time into **Low-Latency HLS/DASH** (`2s` segments or CMAF chunks) with a sliding-window DVR manifest, whereas VOD uses async DAG transcoding.
- **DRM & access control:** For licensed/paid media, encrypt segments (CENC/CBCS) and serve decryption keys via **Widevine / FairPlay / PlayReady** license servers, paired with short-lived **signed CDN URLs/cookies** to prevent hotlinking and credential sharing.
- **Per-title encoding, metadata & moderation:** Use perceptual quality metrics (**VMAF/SSIM**) to build per-title bitrate ladders (animation needs far less bitrate than sports). Run async post-upload pipelines for **thumbnail sprite-sheets** (timeline scrubbing), copyright/safety moderation before publish, and sharded view-count aggregation; alert on TTFF `p99`, rebuffer ratio, and CDN 5xx per POP.

### Common mistakes
- **Proxying video uploads through API servers:** Exhausts server NICs and memory.
- **Transcoding sequentially on one machine:** Turns a 1-hour upload into a multi-hour wait.
- **Caching mutable live manifests too aggressively:** For live streams, manifests update every few seconds and need short TTLs (`1–2s`), whereas VOD segments are immutable and can be cached for months (`max-age=31536000`).

## Worked Example

Suppose an illustrative VOD pipeline generates an **HLS Master Playlist** (`master.m3u8`) referencing multiple adaptive bitrate variants served from an immutable CDN path:

```text
#EXTM3U
#EXT-X-VERSION:6

#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"
360p/index.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"
720p/index.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
1080p/index.m3u8
```

And CDN cache headers differentiate immutable media segments from mutable metadata:

```text
# Immutable transcoded .ts / .m4s segments
Cache-Control: public, max-age=31536000, immutable

# Live-updating manifest (short TTL)
Cache-Control: public, max-age=2, stale-while-revalidate=4
```
