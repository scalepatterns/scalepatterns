export interface AuthoritativeDomain {
  domain: string;
  org: string;
  category: "standard" | "official-doc" | "engineering-guide" | "paper";
}

/**
 * Curated industrial and standards-body domains considered authoritative primary
 * references for system design, SRE, security, and AI engineering topics.
 */
export const AUTHORITATIVE_DOMAINS: AuthoritativeDomain[] = [
  // Standards bodies & specifications
  { domain: "rfc-editor.org", org: "IETF RFC Editor", category: "standard" },
  { domain: "datatracker.ietf.org", org: "IETF", category: "standard" },
  { domain: "ietf.org", org: "IETF", category: "standard" },
  { domain: "w3.org", org: "W3C", category: "standard" },
  { domain: "fetch.spec.whatwg.org", org: "WHATWG", category: "standard" },
  { domain: "html.spec.whatwg.org", org: "WHATWG", category: "standard" },
  { domain: "openid.net", org: "OpenID Foundation", category: "standard" },
  { domain: "oauth.net", org: "IETF / OAuth Working Group", category: "standard" },

  // Security organizations
  { domain: "owasp.org", org: "OWASP", category: "standard" },
  { domain: "cheatsheetseries.owasp.org", org: "OWASP", category: "standard" },
  { domain: "genai.owasp.org", org: "OWASP", category: "standard" },
  { domain: "csrc.nist.gov", org: "NIST", category: "standard" },
  { domain: "nvlpubs.nist.gov", org: "NIST", category: "standard" },
  { domain: "pages.nist.gov", org: "NIST", category: "standard" },
  { domain: "nist.gov", org: "NIST", category: "standard" },
  { domain: "cwe.mitre.org", org: "MITRE", category: "standard" },
  { domain: "attack.mitre.org", org: "MITRE", category: "standard" },
  { domain: "slsa.dev", org: "OpenSSF / SLSA", category: "standard" },
  { domain: "openssf.org", org: "OpenSSF", category: "standard" },
  { domain: "sigstore.dev", org: "Sigstore / OpenSSF", category: "official-doc" },
  { domain: "portswigger.net", org: "PortSwigger Web Security", category: "engineering-guide" },

  // SRE, Cloud & Infrastructure
  { domain: "sre.google", org: "Google SRE", category: "engineering-guide" },
  { domain: "cloud.google.com", org: "Google Cloud", category: "official-doc" },
  { domain: "aws.amazon.com", org: "AWS", category: "engineering-guide" },
  { domain: "docs.aws.amazon.com", org: "AWS", category: "official-doc" },
  { domain: "learn.microsoft.com", org: "Microsoft", category: "official-doc" },
  { domain: "kubernetes.io", org: "CNCF / Kubernetes", category: "official-doc" },
  { domain: "cncf.io", org: "CNCF", category: "official-doc" },
  { domain: "opentelemetry.io", org: "OpenTelemetry", category: "official-doc" },
  { domain: "prometheus.io", org: "Prometheus", category: "official-doc" },
  { domain: "grafana.com", org: "Grafana Labs", category: "official-doc" },
  { domain: "docs.docker.com", org: "Docker", category: "official-doc" },
  { domain: "developer.hashicorp.com", org: "HashiCorp", category: "official-doc" },
  { domain: "nginx.org", org: "NGINX", category: "official-doc" },
  { domain: "envoyproxy.io", org: "Envoy Proxy", category: "official-doc" },
  { domain: "cloudflare.com", org: "Cloudflare", category: "engineering-guide" },
  { domain: "developers.cloudflare.com", org: "Cloudflare", category: "official-doc" },
  { domain: "developer.mozilla.org", org: "MDN Web Docs", category: "official-doc" },
  { domain: "web.dev", org: "Chrome / Google", category: "engineering-guide" },
  { domain: "martinfowler.com", org: "Martin Fowler", category: "engineering-guide" },

  // Databases & Messaging
  { domain: "postgresql.org", org: "PostgreSQL", category: "official-doc" },
  { domain: "redis.io", org: "Redis", category: "official-doc" },
  { domain: "kafka.apache.org", org: "Apache Kafka", category: "official-doc" },
  { domain: "rabbitmq.com", org: "RabbitMQ", category: "official-doc" },
  { domain: "jepsen.io", org: "Jepsen", category: "engineering-guide" },
  { domain: "sqlite.org", org: "SQLite", category: "official-doc" },

  // Python, Backend & AI Engineering
  { domain: "docs.python.org", org: "Python Software Foundation", category: "official-doc" },
  { domain: "peps.python.org", org: "Python Software Foundation", category: "standard" },
  { domain: "fastapi.tiangolo.com", org: "FastAPI", category: "official-doc" },
  { domain: "docs.pydantic.dev", org: "Pydantic", category: "official-doc" },
  { domain: "docs.pytest.org", org: "pytest", category: "official-doc" },
  { domain: "docs.astral.sh", org: "Astral (Ruff / uv)", category: "official-doc" },
  { domain: "arxiv.org", org: "arXiv", category: "paper" },
  { domain: "aclanthology.org", org: "ACL Anthology", category: "paper" },
  { domain: "huggingface.co", org: "Hugging Face", category: "official-doc" },
  { domain: "pytorch.org", org: "PyTorch", category: "official-doc" },
  { domain: "platform.openai.com", org: "OpenAI", category: "official-doc" },
  { domain: "docs.anthropic.com", org: "Anthropic", category: "official-doc" },
  { domain: "ai.google.dev", org: "Google AI", category: "official-doc" },
  { domain: "modelcontextprotocol.io", org: "Model Context Protocol", category: "standard" },
  { domain: "langchain-ai.github.io", org: "LangChain / LangGraph", category: "official-doc" },
  { domain: "langfuse.com", org: "Langfuse", category: "official-doc" },
  { domain: "mlflow.org", org: "MLflow", category: "official-doc" },
  { domain: "docs.vllm.ai", org: "vLLM", category: "official-doc" },
  { domain: "sbert.net", org: "Sentence-Transformers", category: "official-doc" },

  // Production Engineering Case Study Blogs
  { domain: "netflixtechblog.com", org: "Netflix TechBlog", category: "engineering-guide" },
  { domain: "stripe.com", org: "Stripe", category: "engineering-guide" },
  { domain: "discord.com", org: "Discord Engineering", category: "engineering-guide" },
  { domain: "figma.com", org: "Figma Engineering", category: "engineering-guide" },
  { domain: "shopify.engineering", org: "Shopify Engineering", category: "engineering-guide" },
  { domain: "whatsapp.com", org: "WhatsApp", category: "engineering-guide" },
  { domain: "zerodha.tech", org: "Zerodha Tech", category: "engineering-guide" },
  { domain: "world.hey.com", org: "37signals", category: "engineering-guide" },
  { domain: "engineering.fb.com", org: "Meta Engineering", category: "engineering-guide" },
  { domain: "openai.com", org: "OpenAI", category: "engineering-guide" },
  { domain: "doordash.engineering", org: "DoorDash Engineering", category: "engineering-guide" },
  { domain: "airbnb.tech", org: "Airbnb Tech", category: "engineering-guide" },
  { domain: "coinbase.com", org: "Coinbase Engineering", category: "engineering-guide" },
  { domain: "eng.snap.com", org: "Snap Engineering", category: "engineering-guide" },
  { domain: "engineering.pinterest.com", org: "Pinterest Engineering", category: "engineering-guide" },
];

export const HIGH_RISK_TRACKS = new Set<string>([
  "security",
  "security-engineering",
  "ai-security",
  "databases",
  "resilience",
  "data-dr",
  "ai-evals",
  "ai-agents",
]);

function matchesDomain(hostname: string, allowedDomain: string): boolean {
  const host = hostname.toLowerCase();
  const allowed = allowedDomain.toLowerCase();
  return host === allowed || host.endsWith(`.${allowed}`);
}

export function findAuthoritativeDomain(url: string): AuthoritativeDomain | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase();
  // Prefer most specific domain match first
  const sorted = [...AUTHORITATIVE_DOMAINS].sort((a, b) => b.domain.length - a.domain.length);
  for (const entry of sorted) {
    if (matchesDomain(hostname, entry.domain)) {
      return entry;
    }
  }
  return null;
}

export function isAuthoritativeSourceUrl(url: string): boolean {
  return findAuthoritativeDomain(url) !== null;
}
