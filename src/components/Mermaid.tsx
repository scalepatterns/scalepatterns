"use client";

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";

const MIN_SCALE = 0.8;

function getAvailableWidth(frame: HTMLElement | null): number {
  if (!frame) return 640;
  let w = frame.clientWidth;
  if (w > 0) {
    const cs = window.getComputedStyle(frame);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.max(240, w - pad);
  }
  const main = document.querySelector("main");
  if (main && main.clientWidth > 0) {
    return Math.max(240, main.clientWidth - 80);
  }
  return 640;
}

function isHorizontalFlow(chart: string): boolean {
  return /^\s*(flowchart|graph)\s+(LR|RL)\b/m.test(chart);
}

function flipToTD(chart: string): string {
  return chart.replace(/^(\s*(?:flowchart|graph)\s+)(LR|RL)\b/m, "$1TD");
}

export function Mermaid({ chart }: { chart: string }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  const [visible, setVisible] = useState(false);
  const [dark, setDark] = useState(false);
  const [svgHtml, setSvgHtml] = useState<string | null>(null);
  const [parseError, setParseError] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [forceTD, setForceTD] = useState(false);
  const renderCountRef = useRef(0);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    const onTheme = () => {
      setDark(document.documentElement.classList.contains("dark"));
    };
    window.addEventListener("sdt-theme", onTheme);
    return () => window.removeEventListener("sdt-theme", onTheme);
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;

    async function renderDiagram() {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          theme: dark ? "dark" : "neutral",
          securityLevel: "strict",
          fontFamily: "inherit",
          flowchart: { nodeSpacing: 35, rankSpacing: 40, padding: 10 },
          sequence: { actorMargin: 30, boxMargin: 8, messageMargin: 30 },
        });

        const src = forceTD && isHorizontalFlow(chart) ? flipToTD(chart) : chart;
        renderCountRef.current += 1;
        const id = `mmd-${reactId}-${renderCountRef.current}`;
        const { svg } = await mermaid.render(id, src);
        if (!cancelled) {
          setParseError(false);
          setSvgHtml(svg);
        }
      } catch {
        if (!cancelled) {
          setParseError(true);
        }
      }
    }

    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [visible, dark, chart, forceTD, reactId]);

  const applySizing = useCallback(() => {
    const frame = frameRef.current;
    const host = hostRef.current;
    if (!frame || !host) return;
    const svg = host.querySelector("svg");
    if (!svg) return;

    const vb = svg.viewBox?.baseVal;
    const naturalW = vb && vb.width > 0 ? vb.width : svg.getBoundingClientRect().width;
    const naturalH = vb && vb.height > 0 ? vb.height : svg.getBoundingClientRect().height;
    if (!naturalW || !naturalH) return;

    const available = getAvailableWidth(frame);

    if (!forceTD && isHorizontalFlow(chart) && naturalW > available) {
      setForceTD(true);
      return;
    }

    const scale = Math.min(1, Math.max(MIN_SCALE, available / naturalW));
    const targetW = Math.round(naturalW * scale);
    const targetH = Math.round(naturalH * scale);

    svg.setAttribute("width", String(targetW));
    svg.setAttribute("height", String(targetH));
    svg.style.maxWidth = "none";

    setOverflows(targetW > available + 2);
  }, [chart, forceTD]);

  useLayoutEffect(() => {
    if (!svgHtml) return;
    applySizing();

    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => applySizing());
    ro.observe(frame);
    return () => ro.disconnect();
  }, [svgHtml, applySizing]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  if (parseError) {
    return (
      <pre className="not-prose my-6 overflow-x-auto rounded-xl border border-rose-200 bg-rose-50/50 p-4 text-xs text-slate-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-slate-200">
        <code>{chart}</code>
      </pre>
    );
  }

  return (
    <>
      <div
        ref={frameRef}
        className="not-prose relative my-6 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 sm:p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        {overflows ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white/90 px-2 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Maximize2 className="h-3 w-3" />
            Expand
          </button>
        ) : null}

        <div
          ref={hostRef}
          className="mx-auto w-fit"
          dangerouslySetInnerHTML={svgHtml ? { __html: svgHtml } : undefined}
        />
        {!svgHtml ? (
          <div className="flex h-24 items-center justify-center text-xs text-slate-400">
            Rendering diagram...
          </div>
        ) : null}
      </div>

      {expanded && svgHtml ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-[95vw] overflow-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close expanded diagram"
              onClick={() => setExpanded(false)}
              className="absolute top-3 right-3 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
            <div
              className="w-fit [&_svg]:h-auto [&_svg]:max-w-none"
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
