import Link from "next/link";
import { Search } from "./Search";
import { ThemeToggle } from "./ThemeToggle";

function Cube({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const dx = +(0.866 * r).toFixed(2);
  const dy = +(0.5 * r).toFixed(2);
  const top = `${cx},${cy - r}`;
  const ur = `${cx + dx},${cy - dy}`;
  const lr = `${cx + dx},${cy + dy}`;
  const bot = `${cx},${cy + r}`;
  const ll = `${cx - dx},${cy + dy}`;
  const ul = `${cx - dx},${cy - dy}`;
  const mid = `${cx},${cy}`;

  return (
    <g strokeLinejoin="round">
      <polygon points={`${top} ${ur} ${mid} ${ul}`} fill="#22D3EE" />
      <polygon points={`${ul} ${mid} ${bot} ${ll}`} fill="#0284C7" />
      <polygon points={`${mid} ${ur} ${lr} ${bot}`} fill="#1D4ED8" />
    </g>
  );
}

function ScalePatternsLogo() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 36"
      fill="none"
      className="h-8 w-9 shrink-0"
      aria-hidden="true"
    >
      {/* Stepped circuit connector */}
      <path
        d="M7 29.5 H14.5 Q17 29.5 17 27 V24.5 H27 Q29.5 24.5 29.5 22 V20"
        stroke="#22D3EE"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Ascending isometric cubes */}
      <Cube cx={7} cy={21} r={4.4} />
      <Cube cx={17} cy={15.5} r={5.6} />
      <Cube cx={29.5} cy={9.5} r={7.4} />
      {/* Glowing connector nodes */}
      <circle cx={7} cy={29.5} r={2} fill="#FFFFFF" stroke="#22D3EE" strokeWidth="1.3" />
      <circle cx={17} cy={24.5} r={2} fill="#FFFFFF" stroke="#22D3EE" strokeWidth="1.3" />
      <circle cx={29.5} cy={20} r={2} fill="#FFFFFF" stroke="#22D3EE" strokeWidth="1.3" />
    </svg>
  );
}

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex h-14 w-full max-w-[1800px] items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-14">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-bold tracking-tight">
            <ScalePatternsLogo />
            <span className="hidden text-lg sm:inline">
              <span className="text-slate-900 dark:text-white">Scale</span>
              <span className="text-cyan-600 dark:text-cyan-400">Patterns</span>
            </span>
          </Link>
          <nav
            aria-label="Primary navigation"
            className="flex min-w-0 items-center gap-3 overflow-x-auto whitespace-nowrap text-sm font-medium text-slate-600 sm:gap-4 dark:text-slate-300"
          >
            <Link href="/#streams" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Streams
            </Link>
            <Link href="/#tracks" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Tracks
            </Link>
            <Link href="/#paths" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Paths
            </Link>
            <Link href="/patterns/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Patterns
            </Link>
            <Link href="/progress/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              Progress
            </Link>
            <Link href="/about/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
              About
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Search />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
