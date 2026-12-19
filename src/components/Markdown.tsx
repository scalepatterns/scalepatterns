import React from "react";
import { MDXRemote } from "next-mdx-remote/rsc";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Mermaid } from "./Mermaid";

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

export async function Markdown({ source }: { source: string }) {
  return (
    <div className="prose prose-slate dark:prose-invert max-w-none prose-pre:rounded-xl prose-pre:border prose-pre:border-slate-200 dark:prose-pre:border-slate-800">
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
        }}
      />
    </div>
  );
}
