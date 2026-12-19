import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml") as { loadAll: (src: string) => unknown[] };
import { TOPICS } from "../src/lib/catalog";
import { getTopicFilePath, parseTopicFile } from "../src/lib/content";
import { HIGH_RISK_TRACKS, isAuthoritativeSourceUrl } from "../src/lib/sources";

interface CodeBlock {
  lang: string;
  code: string;
  section: string;
}

interface TopicAudit {
  slug: string;
  track: string;
  highRisk: boolean;
  filePath: string;
  hasSources: boolean;
  sourceCount: number;
  verifiedAt?: string;
  unlistedSourceUrls: string[];
  unbackedSpecRefs: string[];
  hardMetricClaims: string[];
  codeErrors: string[];
}

function extractCodeBlocks(md: string, section: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(md)) !== null) {
    blocks.push({
      lang: match[1].trim().toLowerCase(),
      code: match[2],
      section,
    });
  }
  return blocks;
}

function looksLikePseudocode(code: string): boolean {
  return (
    code.includes("...") ||
    /<[a-zA-Z_][a-zA-Z0-9_-]*>/.test(code) ||
    /^\s*#\s*(TODO|pseudocode)/im.test(code)
  );
}

function validateCodeBlock(block: CodeBlock): string | null {
  const { lang, code, section } = block;
  if (!code.trim() || looksLikePseudocode(code)) return null;

  if (lang === "json") {
    try {
      JSON.parse(code);
    } catch (err) {
      return `${section} [json]: ${err instanceof Error ? err.message : String(err)}`;
    }
  } else if (lang === "yaml" || lang === "yml") {
    try {
      yaml.loadAll(code);
    } catch (err) {
      return `${section} [${lang}]: ${err instanceof Error ? err.message : String(err)}`;
    }
  } else if (["ts", "tsx", "typescript", "js", "jsx", "javascript"].includes(lang)) {
    const kind =
      lang === "tsx"
        ? ts.ScriptKind.TSX
        : lang === "jsx"
          ? ts.ScriptKind.JSX
          : lang === "js" || lang === "javascript"
            ? ts.ScriptKind.JS
            : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(`snippet.${lang}`, code, ts.ScriptTarget.Latest, true, kind) as ts.SourceFile & {
      parseDiagnostics?: ts.DiagnosticWithLocation[];
    };
    const diags = sf.parseDiagnostics ?? [];
    if (diags.length > 0) {
      const msg = ts.flattenDiagnosticMessageText(diags[0].messageText, " ");
      return `${section} [${lang}]: ${msg}`;
    }
  }
  return null;
}

function findSpecReferences(text: string): string[] {
  const withoutFences = text.replace(/```[\s\S]*?```/g, " ");
  const patterns = [
    /\bRFC\s*\d{3,5}\b/gi,
    /\bNIST\s+SP\s*\d+[-–]\d+[A-Za-z0-9-]*\b/gi,
    /\bCWE-\d+\b/gi,
    /\bFIPS\s*\d+\b/gi,
    /\bPEP\s*\d{3,4}\b/gi,
    /\bOWASP\s+(?:Top\s+10|API\s+Security|LLM\s+Top\s+10|ASVS)\b/gi,
  ];
  const found = new Set<string>();
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(withoutFences)) !== null) {
      found.add(m[0].replace(/\s+/g, " ").trim());
    }
  }
  return [...found];
}

function findHardMetricClaims(text: string): string[] {
  const withoutFences = text.replace(/```[\s\S]*?```/g, " ");
  const regex =
    /\b\d+(?:\.\d+)?%\s+(?:faster|slower|reduction|decrease|increase|improvement|less|more|lower|higher)\b/gi;
  const found = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = regex.exec(withoutFences)) !== null) {
    found.add(m[0].trim());
  }
  return [...found];
}

function getArgValue(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return null;
}

function main() {
  const trackFilter = getArgValue("--track");
  const slugFilter = getArgValue("--slug");
  const failOnCodeErrors = process.argv.includes("--fail-on-code-errors");
  const failOnUnbackedSpecs = process.argv.includes("--fail-on-unbacked-specs");

  const audits: TopicAudit[] = [];

  for (const topic of TOPICS) {
    if (trackFilter && topic.track !== trackFilter) continue;
    if (slugFilter && topic.slug !== slugFilter) continue;

    const filePath = getTopicFilePath(topic.slug);
    if (!filePath || !fs.existsSync(filePath)) continue;

    const parsed = parseTopicFile(filePath);
    const { frontmatter, beginner, intermediate, workedExample } = parsed;
    const sources = frontmatter.sources ?? [];
    const hasSources = sources.length > 0;

    const fullProse = [
      beginner,
      intermediate,
      workedExample ?? "",
      frontmatter.scenario.prompt,
      frontmatter.scenario.answer,
    ].join("\n\n");

    const unlistedSourceUrls = sources
      .map((s) => s.url)
      .filter((u) => !isAuthoritativeSourceUrl(u));

    const specRefs = findSpecReferences(fullProse);
    const unbackedSpecRefs = hasSources ? [] : specRefs;
    const hardMetricClaims = hasSources ? [] : findHardMetricClaims(fullProse);

    const blocks: CodeBlock[] = [
      ...extractCodeBlocks(beginner, "Beginner"),
      ...extractCodeBlocks(intermediate, "Intermediate"),
      ...(workedExample ? extractCodeBlocks(workedExample, "Worked Example") : []),
      ...extractCodeBlocks(frontmatter.scenario.answer, "Scenario Answer"),
    ];
    const codeErrors = blocks
      .map(validateCodeBlock)
      .filter((err): err is string => Boolean(err));

    audits.push({
      slug: topic.slug,
      track: topic.track,
      highRisk: HIGH_RISK_TRACKS.has(topic.track),
      filePath: path.relative(process.cwd(), filePath),
      hasSources,
      sourceCount: sources.length,
      verifiedAt: frontmatter.verifiedAt,
      unlistedSourceUrls,
      unbackedSpecRefs,
      hardMetricClaims,
      codeErrors,
    });
  }

  const total = audits.length;
  const sourced = audits.filter((a) => a.hasSources).length;
  const highRiskTotal = audits.filter((a) => a.highRisk).length;
  const highRiskSourced = audits.filter((a) => a.highRisk && a.hasSources).length;
  const unbackedSpecTopics = audits.filter((a) => a.unbackedSpecRefs.length > 0);
  const metricClaimTopics = audits.filter((a) => a.hardMetricClaims.length > 0);
  const codeErrorTopics = audits.filter((a) => a.codeErrors.length > 0);

  console.log("=== ScalePatterns Claim & Accuracy Audit ===");
  console.log(`Topics scanned: ${total}`);
  console.log(`Topics with primary sources: ${sourced}/${total}`);
  console.log(`High-risk track topics with sources: ${highRiskSourced}/${highRiskTotal}`);
  console.log(`Topics citing RFC/NIST/CWE/OWASP/PEP without frontmatter sources: ${unbackedSpecTopics.length}`);
  console.log(`Topics with un-sourced % performance claims: ${metricClaimTopics.length}`);
  console.log(`Topics with JSON/YAML/TS/JS code syntax diagnostics: ${codeErrorTopics.length}`);

  if (unbackedSpecTopics.length > 0) {
    console.log("\n-- Priority topics referencing standards without frontmatter sources --");
    for (const item of unbackedSpecTopics.slice(0, 25)) {
      console.log(`  [${item.track}] ${item.slug}: ${item.unbackedSpecRefs.join(", ")}`);
    }
    if (unbackedSpecTopics.length > 25) {
      console.log(`  ... and ${unbackedSpecTopics.length - 25} more`);
    }
  }

  if (metricClaimTopics.length > 0) {
    console.log("\n-- Topics with un-sourced percentage comparison claims --");
    for (const item of metricClaimTopics.slice(0, 20)) {
      console.log(`  [${item.track}] ${item.slug}: ${item.hardMetricClaims.join(", ")}`);
    }
    if (metricClaimTopics.length > 20) {
      console.log(`  ... and ${metricClaimTopics.length - 20} more`);
    }
  }

  if (codeErrorTopics.length > 0) {
    console.log("\n-- Topics with code-block syntax diagnostics --");
    for (const item of codeErrorTopics) {
      console.log(`  [${item.track}] ${item.slug} (${item.filePath}):`);
      for (const err of item.codeErrors) {
        console.log(`    - ${err}`);
      }
    }
  }

  if (failOnCodeErrors && codeErrorTopics.length > 0) {
    process.exit(1);
  }
  if (failOnUnbackedSpecs && unbackedSpecTopics.length > 0) {
    process.exit(1);
  }
}

main();
