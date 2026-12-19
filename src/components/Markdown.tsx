import React from "react";
import { MDXRemote } from "next-mdx-remote/rsc";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Mermaid } from "./Mermaid";

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function extractMarkdownHeadings(source: string, idPrefix = ""): TocHeading[] {
  const headings: TocHeading[] = [];
  const counts = new Map<string, number>();
  let inFence = false;

  for (const line of source.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^(#{2,3})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const level = match[1].length as 2 | 3;
    const text = match[2].replace(/[`*_~]/g, "").trim();
    const base = slugifyHeading(text);
    if (!base) continue;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    const unique = seen === 0 ? base : `${base}-${seen + 1}`;
    headings.push({
      id: idPrefix ? `${idPrefix}-${unique}` : unique,
      text,
      level,
    });
  }

  return headings;
}

function extractText(node: React.ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function PreBlock(props: React.HTMLAttributes<HTMLPreElement>) {
  const child = React.Children.only(props.children) as React.ReactElement<{
    className?: string;
    children?: React.ReactNode;
  }> | null;

  if (child && typeof child === "object" && "props" in child) {
    const className = child.props?.className ?? "";
    if (className.includes("language-mermaid")) {
      const chart = extractText(child.props.children).trim();
      return <Mermaid chart={chart} />;
    }
  }

  return <pre {...props} />;
}

export async function Markdown({
  source,
  idPrefix = "",
}: {
  source: string;
  idPrefix?: string;
}) {
  const counts = new Map<string, number>();

  const makeHeading = (Tag: "h2" | "h3") =>
    function Heading({ children, ...rest }: React.HTMLAttributes<HTMLHeadingElement>) {
      const base = slugifyHeading(extractText(children));
      let id: string | undefined;
      if (base) {
        const seen = counts.get(base) ?? 0;
        counts.set(base, seen + 1);
        const unique = seen === 0 ? base : `${base}-${seen + 1}`;
        id = idPrefix ? `${idPrefix}-${unique}` : unique;
      }
      return (
        <Tag id={id} className="scroll-mt-20" {...rest}>
          {children}
        </Tag>
      );
    };

  return (
    <div className="prose prose-slate dark:prose-invert max-w-none prose-p:max-w-[76ch] prose-li:max-w-[74ch] prose-pre:rounded-xl prose-pre:border prose-pre:border-slate-200 dark:prose-pre:border-slate-800 prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-slate-100 prose-code:px-1.5 prose-code:py-0.5 prose-code:text-[0.875em] prose-code:font-medium prose-code:text-slate-800 dark:prose-code:bg-slate-800/80 dark:prose-code:text-slate-200 [&_pre_code]:rounded-none [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit [&_pre_code]:font-normal">
      <MDXRemote
        source={source}
        options={{
          mdxOptions: {
            format: "md",
            remarkPlugins: [remarkGfm, remarkMath],
            rehypePlugins: [rehypeKatex],
          },
        }}
        components={{
          pre: PreBlock,
          h2: makeHeading("h2"),
          h3: makeHeading("h3"),
        }}
      />
    </div>
  );
}
