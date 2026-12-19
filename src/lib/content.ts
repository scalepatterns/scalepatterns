import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { getTopicBySlug, getTrackBySlug, TOPICS } from "./catalog";
import { TopicFrontmatter, TopicFrontmatterSchema } from "./schema";

const CONTENT_ROOT = path.join(process.cwd(), "content");

export interface ParsedTopic {
  frontmatter: TopicFrontmatter;
  beginner: string;
  intermediate: string;
  workedExample: string | null;
  filePath: string;
}

export function getTopicFilePath(slug: string): string | null {
  const topic = getTopicBySlug(slug);
  if (!topic) return null;
  const track = getTrackBySlug(topic.track);
  if (!track) return null;
  return path.join(CONTENT_ROOT, track.folder, `${topic.slug}.md`);
}

function splitSections(body: string): {
  beginner: string;
  intermediate: string;
  workedExample: string | null;
  extraHeadings: string[];
} {
  const lines = body.split(/\r?\n/);
  let current: "preamble" | "beginner" | "intermediate" | "workedExample" | "other" = "preamble";
  let inFence = false;
  const buffers: Record<"beginner" | "intermediate" | "workedExample", string[]> = {
    beginner: [],
    intermediate: [],
    workedExample: [],
  };
  const extraHeadings: string[] = [];

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }

    if (!inFence && /^##\s+/.test(line)) {
      const heading = line.replace(/^##\s+/, "").trim();
      if (heading === "Beginner") {
        current = "beginner";
        continue;
      } else if (heading === "Intermediate") {
        current = "intermediate";
        continue;
      } else if (heading === "Worked Example") {
        current = "workedExample";
        continue;
      } else {
        extraHeadings.push(heading);
        current = "other";
        continue;
      }
    }

    if (current === "beginner" || current === "intermediate" || current === "workedExample") {
      buffers[current].push(line);
    }
  }

  return {
    beginner: buffers.beginner.join("\n").trim(),
    intermediate: buffers.intermediate.join("\n").trim(),
    workedExample: buffers.workedExample.length > 0 ? buffers.workedExample.join("\n").trim() : null,
    extraHeadings,
  };
}

export function parseTopicFile(filePath: string): ParsedTopic {
  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);
  const frontmatter = TopicFrontmatterSchema.parse(data);
  const sections = splitSections(content);

  if (sections.extraHeadings.length > 0) {
    throw new Error(
      `Unexpected ## headings in ${filePath}: ${sections.extraHeadings.join(", ")}. Only Beginner, Intermediate, and Worked Example are allowed.`
    );
  }
  if (!sections.beginner) {
    throw new Error(`Missing ## Beginner section in ${filePath}`);
  }
  if (!sections.intermediate) {
    throw new Error(`Missing ## Intermediate section in ${filePath}`);
  }

  return {
    frontmatter,
    beginner: sections.beginner,
    intermediate: sections.intermediate,
    workedExample: sections.workedExample,
    filePath,
  };
}

export function loadTopicBySlug(slug: string): ParsedTopic | null {
  const filePath = getTopicFilePath(slug);
  if (!filePath || !fs.existsSync(filePath)) return null;
  return parseTopicFile(filePath);
}

export function loadAllTopics(): ParsedTopic[] {
  const results: ParsedTopic[] = [];
  for (const topic of TOPICS) {
    const parsed = loadTopicBySlug(topic.slug);
    if (parsed) {
      results.push(parsed);
    }
  }
  return results;
}
