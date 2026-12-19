export const SITE_CONFIG = {
  brand: "ScalePatterns",
  domain: "https://scalepatterns.in",
  repoUrl: (process.env.NEXT_PUBLIC_REPO_URL || "").replace(/\/+$/, ""),
  title: "ScalePatterns — System Design & Distributed Systems Tutorials",
  tagline: "Design for Scale. Engineer for Reliability.",
  supportingTagline: "Learn the principles. Understand the trade-offs. Design for scale.",
  positioning: "Independent engineering knowledge platform",
  description:
    "ScalePatterns is an independent educational platform dedicated to making system design, distributed systems, cloud infrastructure, and site reliability engineering accessible through practical, accurate, and structured learning.",
  supportingLine: "Built for engineers. Grounded in fundamentals and real-world trade-offs.",
  disclaimer:
    "ScalePatterns is an independent educational platform. All material is provided strictly for educational purposes, reflects general engineering principles and publicly documented standards, does not represent any organization or employer, and does not disclose proprietary or confidential information.",
} as const;

export const PLATFORM_FOCUS_AREAS: string[] = [
  "System Design",
  "Distributed Systems",
  "Site Reliability Engineering (SRE)",
  "Observability",
  "Cloud Infrastructure",
  "Security Engineering",
  "AI Engineering",
  "Networking",
  "Kubernetes",
  "Resilience Patterns",
  "Incident Operations",
];

export const MISSION_PARAGRAPHS: string[] = [
  "ScalePatterns is an independent educational platform dedicated to making system design, distributed systems, cloud infrastructure, and site reliability engineering accessible through practical, accurate, and structured learning.",
  "Strong engineering judgment comes from understanding why systems are designed a certain way, which trade-offs matter under load, how failures propagate, and how reliability is built into architecture and operations.",
  "Every topic is structured to progress from clear foundational intuition to practical production considerations, interactive simulations, and trade-off analysis.",
];

export const ENGINEERING_PHILOSOPHY: Array<{ title: string; description: string }> = [
  {
    title: "Principles before tools",
    description:
      "Specific tools and cloud services change over time, but core trade-offs around latency, consistency, availability, isolation, and failure handling remain durable.",
  },
  {
    title: "Explicit trade-offs",
    description:
      "No architecture is universally optimal. Every pattern is examined alongside its operational cost, failure modes, and the conditions under which a simpler choice is better.",
  },
  {
    title: "Failure-first thinking",
    description:
      "Distributed systems fail partially and unpredictably. Lessons emphasize timeouts, bounds, backpressure, observability, and safe recovery alongside happy-path design.",
  },
  {
    title: "Learn by experimentation",
    description:
      "Interactive simulators and worked scenarios make abstract dynamics—such as retry storms, tail latency, cache invalidation, and replication lag—easier to observe directly.",
  },
];

export const EDITORIAL_PRINCIPLES: string[] = [
  "Ground technical claims in RFCs, official documentation, peer-reviewed research, and publicly documented engineering standards.",
  "Keep beginner and intermediate explanations distinct so newcomers can build intuition without losing depth for experienced practitioners.",
  "Use synthetic, fictional, and clearly non-sensitive examples for configurations, credentials, identifiers, and architectures.",
  "Prefer clarity, accuracy, and verifiable behavior over hype, sweeping generalizations, or undocumented heuristics.",
];

export const CONTENT_ACCURACY_PARAGRAPHS: string[] = [
  "Topics are continuously reviewed against authoritative primary sources such as IETF RFCs, NIST and OWASP publications, and official cloud and database documentation. Where primary sources are cited, links are displayed alongside the topic.",
  "Technology evolves quickly and subtle inaccuracies can appear over time. When a repository URL is configured, each topic provides a direct inaccuracy report workflow so readers can flag outdated specifications, ambiguous quiz questions, or unclear explanations with supporting references.",
];

export function getIssueReportUrl(
  slug: string,
  title: string,
  updatedAt?: string
): string | null {
  if (!SITE_CONFIG.repoUrl) return null;

  const params = new URLSearchParams({
    template: "inaccuracy-report.yml",
    title: `[Accuracy] ${title} (${slug})`,
    topic_slug: slug,
    ...(updatedAt ? { last_updated: updatedAt } : {}),
  });

  return `${SITE_CONFIG.repoUrl}/issues/new?${params.toString()}`;
}
