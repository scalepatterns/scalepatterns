import type { CatalogTopic, Track } from "./catalog";

export const FDE_TRACKS: Track[] = [
  {
    number: 23,
    slug: "fde-foundations",
    stream: "fde",
    title: "Software Engineering Foundation",
    folder: "fde/01-foundations",
    duration: "Days 1–15",
    description:
      "Python, OOP, data structures & algorithms, Git & GitHub, Linux, HTTP, REST APIs, SQL, testing, and customer discovery.",
    sharedTopics: [
      "oop-in-python",
      "git-and-github",
      "linux-and-terminal",
      "http-and-status-codes",
      "rest-apis",
      "sql-fundamentals",
      "unit-testing-pytest",
    ],
    deliverables: [
      {
        title: "Python REST API",
        description:
          "Build a clean, tested REST API in Python with structured logging, input validation, and Git version control.",
      },
      {
        title: "Business Requirements Document",
        description:
          "Author a clear BRD translating stakeholder discovery interviews into functional requirements, success metrics, and scope boundaries.",
      },
    ],
  },
  {
    number: 24,
    slug: "fde-backend",
    stream: "fde",
    title: "Backend Engineering",
    folder: "fde/02-backend",
    duration: "Days 16–30",
    description:
      "FastAPI, Pydantic, PostgreSQL, CRUD APIs, authentication, authorization, webhooks, async Python, Docker, and API integrations.",
    sharedTopics: [
      "fastapi",
      "input-validation-pydantic",
      "authentication-vs-authorization",
      "least-privilege",
      "webhooks",
      "async-programming-python",
      "docker",
      "external-api-integration",
    ],
    deliverables: [
      {
        title: "Authenticated Backend API",
        description:
          "Ship a FastAPI and PostgreSQL service with Pydantic validation, role-based authorization, and Docker packaging.",
      },
      {
        title: "Third-Party API Integration",
        description:
          "Integrate an external SaaS API with webhook signature verification, async retries, and idempotent state updates.",
      },
    ],
  },
  {
    number: 25,
    slug: "fde-llm-engineering",
    stream: "fde",
    title: "LLM Engineering",
    folder: "fde/03-llm-engineering",
    duration: "Days 31–45",
    description:
      "LLM APIs, prompt engineering, structured outputs, function calling, embeddings, vector databases, RAG, chunking, reranking, and context management.",
    sharedTopics: [
      "prompt-engineering",
      "structured-outputs",
      "tool-calling",
      "embeddings",
      "vector-databases",
      "chunking-strategies",
      "reranking",
      "context-window-management",
    ],
    deliverables: [
      {
        title: "Production-Grade RAG Application",
        description:
          "Build an end-to-end RAG service with chunking, hybrid retrieval, reranking, citations, and bounded context windows.",
      },
      {
        title: "Multi-Document Research Assistant",
        description:
          "Create a structured-output research assistant that synthesizes answers across multiple enterprise documents with grounded citations.",
      },
    ],
  },
  {
    number: 26,
    slug: "fde-agent-engineering",
    stream: "fde",
    title: "Agent Engineering",
    folder: "fde/04-agent-engineering",
    duration: "Days 46–60",
    description:
      "AI agents, tool calling, agent loops, workflow orchestration, MCP, agent state, human-in-the-loop, agent evals, guardrails, and failure recovery.",
    sharedTopics: [
      "the-agent-loop",
      "orchestrator-worker-pattern",
      "mcp-servers",
      "state-and-checkpoints",
      "human-in-the-loop",
      "input-guardrails",
      "fallback-bad-model-output",
    ],
    deliverables: [
      {
        title: "Tool-Using AI Agent",
        description:
          "Build a stateful, tool-calling agent with MCP integration, human-in-the-loop approval, and input/output guardrails.",
      },
      {
        title: "Business Workflow Automation",
        description:
          "Automate a multi-step enterprise workflow with deterministic orchestration, agent evals, and failure recovery.",
      },
    ],
  },
  {
    number: 27,
    slug: "fde-production-cloud",
    stream: "fde",
    title: "Production & Cloud Engineering",
    folder: "fde/05-production-cloud",
    duration: "Days 61–75",
    description:
      "AWS, cloud deployment, Docker Compose, CI/CD, IAM, secrets management, logging, monitoring, load testing, and cost optimization.",
    sharedTopics: [
      "cloud-deployment",
      "docker-compose",
      "ci-cd",
      "iam",
      "secrets-management",
      "logging",
      "monitoring",
      "cost-optimization",
    ],
    deliverables: [
      {
        title: "Cloud-Deployed AI Application",
        description:
          "Containerize and deploy the AI service to AWS with Docker Compose, CI/CD pipelines, IAM roles, and secrets management.",
      },
      {
        title: "Monitored Production System",
        description:
          "Instrument structured logging, metrics and alerts, load-test latency SLAs, and optimize inference and cloud costs.",
      },
    ],
  },
  {
    number: 28,
    slug: "fde-enterprise-solutions",
    stream: "fde",
    title: "Enterprise Solution Engineering",
    folder: "fde/06-enterprise-solutions",
    duration: "Days 76–90",
    description:
      "Requirements engineering, process mapping, solution architecture, system design, rapid prototyping, enterprise integrations, security reviews, ROI measurement, technical documentation, and customer demos.",
    deliverables: [
      {
        title: "End-to-End Client Solution",
        description:
          "Architect, prototype, and document an enterprise-integrated AI solution that passes security review and proves measurable ROI.",
      },
      {
        title: "Production-Ready Capstone",
        description:
          "Deliver and demo a production-hardened capstone system with architecture docs, runbooks, and stakeholder sign-off.",
      },
    ],
  },
];

export const FDE_TOPICS: CatalogTopic[] = [
  // Module 01: Software Engineering Foundation (Days 1-15)
  {
    number: 351,
    slug: "python-foundations",
    title: "Python Foundations",
    track: "fde-foundations",
    summary:
      "Core Python data model, virtual environments, comprehensions, iterators, context managers, and idiomatic scripting for production engineering.",
  },
  {
    number: 352,
    slug: "data-structures-algorithms",
    title: "Data Structures & Algorithms (DSA)",
    track: "fde-foundations",
    summary:
      "Complexity analysis, hash maps, trees, graphs, heaps, and sliding-window patterns for building fast, predictable backend and AI pipelines.",
  },
  {
    number: 353,
    slug: "customer-discovery",
    title: "Customer Discovery",
    track: "fde-foundations",
    summary:
      "Structured stakeholder interviews, workflow shadowing, pain-point quantification, and translating ambiguous business problems into technical scope.",
  },

  // Module 02: Backend Engineering (Days 16-30)
  {
    number: 354,
    slug: "postgresql",
    title: "PostgreSQL",
    track: "fde-backend",
    summary:
      "Relational schema design, MVCC isolation, JSONB, EXPLAIN ANALYZE, and operational tuning for production PostgreSQL workloads.",
  },
  {
    number: 355,
    slug: "crud-apis",
    title: "CRUD APIs",
    track: "fde-backend",
    summary:
      "Designing resource-oriented Create, Read, Update, and Delete endpoints with proper HTTP semantics, pagination, filtering, and optimistic concurrency.",
  },

  // Module 03: LLM Engineering (Days 31-45)
  {
    number: 356,
    slug: "llm-apis",
    title: "LLM APIs",
    track: "fde-llm-engineering",
    summary:
      "Integrating commercial and open-weight LLM APIs with streaming, timeouts, rate-limit backoff, token accounting, and provider abstraction.",
  },
  {
    number: 357,
    slug: "rag-foundations",
    title: "Retrieval-Augmented Generation (RAG)",
    track: "fde-llm-engineering",
    summary:
      "End-to-end RAG architecture combining document ingestion, vector/lexical retrieval, prompt grounding, and citation verification.",
  },

  // Module 04: Agent Engineering (Days 46-60)
  {
    number: 358,
    slug: "ai-agents-foundations",
    title: "AI Agents",
    track: "fde-agent-engineering",
    summary:
      "Designing autonomous and semi-autonomous AI agents, deciding between deterministic workflows and dynamic agent loops, and bounding execution.",
  },
  {
    number: 359,
    slug: "agent-evals",
    title: "Agent Evals",
    track: "fde-agent-engineering",
    summary:
      "Evaluating multi-step agent trajectories, tool-selection accuracy, task completion rates, and regression gates before shipping to customers.",
  },

  // Module 05: Production & Cloud Engineering (Days 61-75)
  {
    number: 360,
    slug: "aws-cloud-foundations",
    title: "AWS",
    track: "fde-production-cloud",
    summary:
      "Core AWS building blocks for Forward Deployed Engineers: VPCs, IAM, ECS/EKS, Lambda, RDS, S3, and CloudWatch.",
  },
  {
    number: 361,
    slug: "load-testing",
    title: "Load Testing",
    track: "fde-production-cloud",
    summary:
      "Validating latency, throughput, and failure modes under synthetic concurrency using k6 or Locust before enterprise launch.",
  },

  // Module 06: Enterprise Solution Engineering (Days 76-90)
  {
    number: 362,
    slug: "requirements-engineering",
    title: "Requirements Engineering",
    track: "fde-enterprise-solutions",
    summary:
      "Eliciting, specifying, and validating functional and non-functional requirements with clear acceptance criteria and traceability.",
  },
  {
    number: 363,
    slug: "process-mapping",
    title: "Process Mapping",
    track: "fde-enterprise-solutions",
    summary:
      "Visualizing current-state and future-state enterprise workflows, handoffs, bottlenecks, and automation boundaries.",
  },
  {
    number: 364,
    slug: "solution-architecture",
    title: "Solution Architecture",
    track: "fde-enterprise-solutions",
    summary:
      "Translating business constraints, compliance rules, and existing enterprise IT landscapes into cohesive technical architectures.",
  },
  {
    number: 365,
    slug: "system-design-fundamentals",
    title: "System Design",
    track: "fde-enterprise-solutions",
    summary:
      "Structured end-to-end system design methodology: capacity estimation, data modeling, API contracts, scaling, and reliability trade-offs.",
  },
  {
    number: 366,
    slug: "rapid-prototyping",
    title: "Rapid Prototyping",
    track: "fde-enterprise-solutions",
    summary:
      "Building high-signal vertical slices in days to de-risk technical assumptions and validate customer value early.",
  },
  {
    number: 367,
    slug: "enterprise-integrations",
    title: "Enterprise Integrations",
    track: "fde-enterprise-solutions",
    summary:
      "Connecting AI systems with ERPs, CRMs, SSO/SAML, legacy SOAP/REST APIs, and event buses inside enterprise networks.",
  },
  {
    number: 368,
    slug: "security-reviews",
    title: "Security Reviews",
    track: "fde-enterprise-solutions",
    summary:
      "Preparing architecture diagrams, data-flow inventories, threat models, and compliance evidence for enterprise InfoSec sign-off.",
  },
  {
    number: 369,
    slug: "roi-measurement",
    title: "ROI Measurement",
    track: "fde-enterprise-solutions",
    summary:
      "Defining baseline KPIs, instrumenting time and cost savings, and presenting defensible business value after deployment.",
  },
  {
    number: 370,
    slug: "technical-documentation",
    title: "Technical Documentation",
    track: "fde-enterprise-solutions",
    summary:
      "Writing ADRs, API references, deployment runbooks, and customer handoff guides that keep systems operable after deployment.",
  },
  {
    number: 371,
    slug: "customer-demos",
    title: "Customer Demos",
    track: "fde-enterprise-solutions",
    summary:
      "Delivering outcome-driven live technical demonstrations tailored to executive sponsors and engineering stakeholders.",
  },
];
