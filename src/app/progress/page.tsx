import type { Metadata } from "next";
import { ProgressDashboard } from "@/components/LessonInteractive";

export const metadata: Metadata = {
  title: "Progress",
  description:
    "Track completion across ScalePatterns tracks, review quiz scores, and export or import your local browser progress.",
  alternates: { canonical: "/progress/" },
};

export default function ProgressPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Your Progress
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Track completion, review quiz scores, and export or import your local browser state.
        </p>
      </div>
      <ProgressDashboard />
    </div>
  );
}
