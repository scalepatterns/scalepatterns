import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { TOPICS, TOPIC_BY_SLUG, TRACKS } from "../src/lib/catalog";
import { getTopicFilePath, parseTopicFile } from "../src/lib/content";
import { LEARNING_PATHS } from "../src/lib/paths";
import { isAuthoritativeSourceUrl } from "../src/lib/sources";

// Set up DOM globals BEFORE dynamically importing mermaid (DOMPurify needs window/document).
const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, "DOMParser", { value: dom.window.DOMParser, configurable: true });

interface ContentError {
  scope: string;
  message: string;
}

function countWords(md: string): number {
  const withoutCode = md.replace(/```[\s\S]*?```/g, " ");
  const cleaned = withoutCode.replace(/[#*_`>|[\]()-]/g, " ");
  return cleaned.trim().split(/\s+/).filter(Boolean).length;
}

function extractMermaidBlocks(md: string): string[] {
  const blocks: string[] = [];
  const regex = /```mermaid\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(md)) !== null) {
    blocks.push(match[1].trim());
  }
  return blocks;
}

function hasUnsafeLinksOutsideFences(md: string): string[] {
  const withoutFences = md.replace(/```[\s\S]*?```/g, "");
  const matches: string[] = [];
  const linkRegex = /\[[^\]]*\]\(\s*(javascript:|data:)[^)]*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(withoutFences)) !== null) {
    matches.push(match[0]);
  }
  return matches;
}

async function main() {
  const allowMissing = process.argv.includes("--allow-missing");
  const requireSources = process.argv.includes("--require-sources");
  const allowUnlistedDomains = process.argv.includes("--allow-unlisted-domains");
  const { compile } = await import("@mdx-js/mdx");
  const { default: rehypeKatex } = await import("rehype-katex");
  const { default: remarkGfm } = await import("remark-gfm");
  const { default: remarkMath } = await import("remark-math");
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });

  const errors: ContentError[] = [];
  let validCount = 0;

  for (const trackDef of TRACKS) {
    for (const sharedSlug of trackDef.sharedTopics ?? []) {
      if (!TOPIC_BY_SLUG.has(sharedSlug)) {
        errors.push({
          scope: `track:${trackDef.slug}`,
          message: `Unknown shared topic slug "${sharedSlug}" in track "${trackDef.title}"`,
        });
      }
    }
  }

  for (const pathDef of LEARNING_PATHS) {
    for (const slug of pathDef.topics) {
      if (!TOPIC_BY_SLUG.has(slug)) {
        errors.push({
          scope: `path:${pathDef.slug}`,
          message: `Unknown topic slug "${slug}" in learning path "${pathDef.title}"`,
        });
      }
    }
  }

  for (const catalogTopic of TOPICS) {
    const filePath = getTopicFilePath(catalogTopic.slug);
    if (!filePath || !fs.existsSync(filePath)) {
      if (!allowMissing) {
        errors.push({
          scope: catalogTopic.slug,
          message: `Missing topic file: ${filePath ?? catalogTopic.slug}`,
        });
      }
      continue;
    }

    let parsed;
    try {
      parsed = parseTopicFile(filePath);
    } catch (err) {
      errors.push({
        scope: catalogTopic.slug,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const { frontmatter, beginner, intermediate, workedExample } = parsed;
    const topicErrors: string[] = [];

    if (frontmatter.slug !== catalogTopic.slug) {
      topicErrors.push(`slug "${frontmatter.slug}" != catalog "${catalogTopic.slug}"`);
    }
    if (frontmatter.number !== catalogTopic.number) {
      topicErrors.push(`number ${frontmatter.number} != catalog ${catalogTopic.number}`);
    }
    if (frontmatter.title !== catalogTopic.title) {
      topicErrors.push(`title "${frontmatter.title}" != catalog "${catalogTopic.title}"`);
    }
    if (frontmatter.track !== catalogTopic.track) {
      topicErrors.push(`track "${frontmatter.track}" != catalog "${catalogTopic.track}"`);
    }

    for (const rel of frontmatter.related) {
      if (rel === catalogTopic.slug) {
        topicErrors.push(`related contains self-reference "${rel}"`);
      } else if (!TOPIC_BY_SLUG.has(rel)) {
        topicErrors.push(`related contains unknown slug "${rel}"`);
      }
    }

    for (const pre of frontmatter.prerequisites) {
      if (pre === catalogTopic.slug) {
        topicErrors.push(`prerequisites contains self-reference "${pre}"`);
      } else if (!TOPIC_BY_SLUG.has(pre)) {
        topicErrors.push(`prerequisites contains unknown slug "${pre}"`);
      }
    }

    const sources = frontmatter.sources ?? [];
    if (requireSources && sources.length < 2) {
      topicErrors.push(
        `sources must include at least 2 primary industrial references (found ${sources.length})`
      );
    }
    const seenUrls = new Set<string>();
    for (const src of sources) {
      if (seenUrls.has(src.url)) {
        topicErrors.push(`duplicate source URL "${src.url}"`);
      }
      seenUrls.add(src.url);
      if (!allowUnlistedDomains && !isAuthoritativeSourceUrl(src.url)) {
        topicErrors.push(
          `source URL "${src.url}" is not in the authoritative domains allowlist (src/lib/sources.ts)`
        );
      }
    }

    const beginnerWords = countWords(beginner);
    if (beginnerWords < 120) {
      topicErrors.push(`Beginner section has ${beginnerWords} words (minimum 120)`);
    }

    const intermediateWords = countWords(intermediate);
    if (intermediateWords < 180) {
      topicErrors.push(`Intermediate section has ${intermediateWords} words (minimum 180)`);
    }

    if (!catalogTopic.simulator && !workedExample) {
      topicErrors.push(`Worked Example section is required because "${catalogTopic.slug}" has no simulator`);
    }

    const mdParts: Array<[string, string]> = [
      ["Beginner", beginner],
      ["Intermediate", intermediate],
      ["Scenario prompt", frontmatter.scenario.prompt],
      ["Scenario answer", frontmatter.scenario.answer],
    ];
    if (workedExample) {
      mdParts.push(["Worked Example", workedExample]);
    }

    for (const [label, md] of mdParts) {
      const unsafe = hasUnsafeLinksOutsideFences(md);
      if (unsafe.length > 0) {
        topicErrors.push(`${label} contains unsafe link(s): ${unsafe.join(", ")}`);
      }

      try {
        const compiled = String(
          await compile(md, {
            format: "md",
            remarkPlugins: [remarkGfm, remarkMath],
            rehypePlugins: [rehypeKatex],
          })
        );
        if (compiled.includes("katex-error")) {
          topicErrors.push(`${label} contains invalid KaTeX math syntax`);
        }
      } catch (err) {
        topicErrors.push(
          `${label} MDX compile failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      const diagrams = extractMermaidBlocks(md);
      for (let i = 0; i < diagrams.length; i++) {
        try {
          await mermaid.parse(diagrams[i]);
        } catch (err) {
          topicErrors.push(
            `${label} mermaid block #${i + 1} parse failed: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }
    }

    if (topicErrors.length > 0) {
      for (const msg of topicErrors) {
        errors.push({ scope: path.relative(process.cwd(), filePath), message: msg });
      }
    } else {
      validCount++;
    }
  }

  if (errors.length > 0) {
    const grouped = new Map<string, string[]>();
    for (const err of errors) {
      const list = grouped.get(err.scope) ?? [];
      list.push(err.message);
      grouped.set(err.scope, list);
    }
    console.error(`\nContent lint failed with ${errors.length} error(s):\n`);
    for (const [scope, msgs] of grouped) {
      console.error(`  [${scope}]`);
      for (const m of msgs) {
        console.error(`    - ${m}`);
      }
    }
    process.exit(1);
  }

  console.log(`Content lint passed: ${validCount}/${TOPICS.length} topics valid.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
