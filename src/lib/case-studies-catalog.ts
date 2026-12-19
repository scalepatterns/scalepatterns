import type { CatalogTopic, Track } from "./catalog";

export const CASE_STUDY_TRACKS: Track[] = [
  {
    number: 29,
    slug: "interview-case-studies",
    stream: "system-design",
    title: "System Design Interview Case Studies",
    folder: "13-case-studies",
    description:
      "End-to-end architecture diagrams, tech stack choices, information flows, trade-offs, and SRE operations for the top 10 system design interview problems.",
  },
];

export const CASE_STUDY_TOPICS: CatalogTopic[] = [
  {
    number: 372,
    slug: "design-url-shortener",
    title: "Design a URL Shortener",
    track: "interview-case-studies",
    summary:
      "End-to-end architecture for a high-read URL shortener covering Base62 ID generation, 301 vs 302 redirects, Redis caching, and hot-key SRE mitigations.",
  },
  {
    number: 373,
    slug: "design-rate-limiter",
    title: "Design a Distributed Rate Limiter",
    track: "interview-case-studies",
    summary:
      "Distributed API gateway rate limiting with token bucket and sliding window algorithms, atomic Redis Lua execution, and fail-open vs fail-closed SRE policies.",
    simulator: "rate-limiter",
  },
  {
    number: 374,
    slug: "design-chat-system",
    title: "Design a Chat System",
    track: "interview-case-studies",
    summary:
      "Real-time 1:1 and group messaging architecture with stateful WebSocket gateways, sequence ordering, Cassandra persistence, and graceful connection draining.",
  },
  {
    number: 375,
    slug: "design-news-feed",
    title: "Design a Social Media News Feed",
    track: "interview-case-studies",
    summary:
      "Hybrid push/pull fan-out timeline architecture, Redis sorted-set caching, cursor pagination, CDN media delivery, and ML ranking fallback.",
  },
  {
    number: 376,
    slug: "design-distributed-cache",
    title: "Design a Distributed Cache",
    track: "interview-case-studies",
    summary:
      "Consistent hashing with virtual nodes, LRU/LFU eviction, cache-aside vs write-through trade-offs, and thundering herd or hot-key protection.",
    simulator: "cache",
  },
  {
    number: 377,
    slug: "design-notification-system",
    title: "Design a Notification System",
    track: "interview-case-studies",
    summary:
      "Priority-isolated multi-channel notification pipeline across APNs, FCM, SMS, and email with idempotency, rate-limited workers, and dead-letter queues.",
    simulator: "queue",
  },
  {
    number: 378,
    slug: "design-video-streaming",
    title: "Design a Video Streaming Platform",
    track: "interview-case-studies",
    summary:
      "Resumable chunked uploads to object storage, parallel DAG transcoding to HLS/DASH adaptive bitrates, and multi-CDN edge delivery with origin shielding.",
  },
  {
    number: 379,
    slug: "design-ride-sharing",
    title: "Design a Ride-Sharing Service",
    track: "interview-case-studies",
    summary:
      "High-throughput GPS ingestion into H3/Geohash spatial indexes, ETA-ranked dispatch, and strongly consistent trip state transitions.",
  },
  {
    number: 380,
    slug: "design-search-autocomplete",
    title: "Design Search Autocomplete",
    track: "interview-case-studies",
    summary:
      "Sub-100ms typeahead using precomputed top-k Trie snapshots, prefix-range sharding, CDN edge caching, and offline log aggregation.",
  },
  {
    number: 381,
    slug: "design-job-scheduler",
    title: "Design a Distributed Job Scheduler",
    track: "interview-case-studies",
    summary:
      "Durable delayed and cron job execution using partitioned timing wheels, fencing tokens, worker heartbeats/leases, and idempotent retries.",
    simulator: "retry-timeline",
  },
];
