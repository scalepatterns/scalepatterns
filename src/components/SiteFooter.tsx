import Link from "next/link";
import { SITE_CONFIG } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50/60 py-10 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-400">
      <div className="mx-auto w-full max-w-[1800px] space-y-6 px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-14">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="max-w-md space-y-1.5">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {SITE_CONFIG.brand}
            </div>
            <p className="font-medium text-slate-700 dark:text-slate-300">{SITE_CONFIG.tagline}</p>
            <p className="text-slate-500 dark:text-slate-400">{SITE_CONFIG.positioning}.</p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <Link href="/about/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              About
            </Link>
            <Link
              href="/streams/system-design/"
              className="hover:text-cyan-700 dark:hover:text-cyan-400"
            >
              System Design &amp; SRE
            </Link>
            <Link
              href="/streams/ai-engineering/"
              className="hover:text-cyan-700 dark:hover:text-cyan-400"
            >
              AI Engineering
            </Link>
            <Link href="/#paths" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Learning Paths
            </Link>
            <Link href="/progress/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Progress
            </Link>
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <p>{SITE_CONFIG.disclaimer}</p>
          <p>
            Progress is stored in this browser only. Use the{" "}
            <Link href="/progress/" className="underline hover:text-cyan-700 dark:hover:text-cyan-300">
              Progress
            </Link>{" "}
            page to export or import it.
          </p>
        </div>
      </div>
    </footer>
  );
}
