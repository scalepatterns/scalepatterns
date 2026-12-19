"use client";

import React, { useMemo, useState } from "react";
import { Play, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  Callout,
  COLORS,
  Select,
  SimShell,
  Slider,
  StackedBars,
  Stat,
  StatGrid,
} from "./ui";

type RepeatRuns = "1" | "3" | "5";
type JudgeQuality = "calibrated" | "uncalibrated";
type CandidateChange = "clean-improvement" | "prompt-regression" | "silent-drift";

interface Config {
  datasetSize: number;
  thresholdPct: number;
  repeatRuns: RepeatRuns;
  judgeQuality: JudgeQuality;
  candidateChange: CandidateChange;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  datasetSize: 150,
  thresholdPct: 90,
  repeatRuns: "3",
  judgeQuality: "calibrated",
  candidateChange: "clean-improvement",
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "CI Eval Gate & Judge Calibration",
    intro:
      "Run a seeded golden-dataset evaluation to see how dataset size, repeat runs, and judge calibration affect CI release gates.",
  },
  "golden-datasets": {
    title: "Golden Dataset Size & Variance",
    intro:
      "Compare a tiny 30-case dataset against 200+ cases—click Run Eval Gate to observe pass-rate swing on small samples.",
    datasetSize: 30,
    thresholdPct: 88,
    repeatRuns: "1",
    candidateChange: "clean-improvement",
  },
  "llm-as-a-judge": {
    title: "LLM-as-a-Judge Scoring",
    intro:
      "Compare a human-calibrated judge against an uncalibrated judge that suffers from verbosity and leniency bias.",
    datasetSize: 150,
    thresholdPct: 90,
    repeatRuns: "3",
    judgeQuality: "uncalibrated",
    candidateChange: "prompt-regression",
  },
  "regression-evals-in-ci": {
    title: "Regression Evals in CI",
    intro:
      "Catch prompt regressions before merge by enforcing a strict golden-dataset pass threshold.",
    datasetSize: 200,
    thresholdPct: 92,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "prompt-regression",
  },
  faithfulness: {
    title: "Faithfulness & Groundedness Gate",
    intro:
      "Track unsupported claims across candidate changes—silent drift often erodes faithfulness before overall pass rate collapses.",
    datasetSize: 160,
    thresholdPct: 90,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "silent-drift",
  },
  "judge-calibration": {
    title: "Judge Calibration vs Human Labels",
    intro:
      "An uncalibrated judge inflates scores and creates high false-pass risk, letting regressions slip past CI.",
    datasetSize: 150,
    thresholdPct: 88,
    repeatRuns: "3",
    judgeQuality: "uncalibrated",
    candidateChange: "prompt-regression",
  },
  "repeat-runs-flaky-results": {
    title: "Repeat Runs for Flaky Results",
    intro:
      "Increase repeat runs from 1x to 3x or 5x majority vote to tame stochastic LLM flakiness in CI.",
    datasetSize: 120,
    thresholdPct: 90,
    repeatRuns: "1",
    judgeQuality: "calibrated",
    candidateChange: "clean-improvement",
  },
  "prompt-drift-checks": {
    title: "Prompt Drift Checks",
    intro:
      "Detect subtle quality degradation when prompt templates or system instructions evolve over time.",
    datasetSize: 180,
    thresholdPct: 90,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "silent-drift",
  },
  "data-drift": {
    title: "Data Drift Detection",
    intro:
      "Watch pass rate and faithfulness erode when incoming user queries shift away from the original golden distribution.",
    datasetSize: 200,
    thresholdPct: 90,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "silent-drift",
  },
  "model-drift": {
    title: "Model Drift Detection",
    intro:
      "Benchmark upstream model snapshot updates against your golden suite to catch silent behavioral regressions.",
    datasetSize: 200,
    thresholdPct: 92,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "silent-drift",
  },
  "eval-gates-in-ci": {
    title: "Automated Eval Gates in CI",
    intro:
      "Balance pass threshold, repeat-run cost, and judge calibration to block bad deploys without stalling velocity.",
    datasetSize: 200,
    thresholdPct: 90,
    repeatRuns: "3",
    judgeQuality: "calibrated",
    candidateChange: "clean-improvement",
  },
};

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export default function EvalGateSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;

  const initialCfg: Config = useMemo(
    () => ({
      datasetSize: preset.datasetSize ?? DEFAULTS.datasetSize,
      thresholdPct: preset.thresholdPct ?? DEFAULTS.thresholdPct,
      repeatRuns: preset.repeatRuns ?? DEFAULTS.repeatRuns,
      judgeQuality: preset.judgeQuality ?? DEFAULTS.judgeQuality,
      candidateChange: preset.candidateChange ?? DEFAULTS.candidateChange,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [seed, setSeed] = useState<number>(42);

  const sim = useMemo(() => {
    const rand = seededRand(seed * 97 + cfg.datasetSize * 13 + Number(cfg.repeatRuns) * 7);
    const runs = Number(cfg.repeatRuns);

    // True underlying per-case probabilities based on candidate change
    const profile = {
      "clean-improvement": { truePass: 0.94, flakyBand: 0.08, faithBase: 95 },
      "prompt-regression": { truePass: 0.79, flakyBand: 0.14, faithBase: 82 },
      "silent-drift": { truePass: 0.86, flakyBand: 0.16, faithBase: 85 },
    }[cfg.candidateChange];

    // Uncalibrated judge adds leniency bias (+8% apparent pass, +11% false-pass risk)
    const judgeBias = cfg.judgeQuality === "uncalibrated" ? 0.085 : 0;

    let passed = 0;
    let flaky = 0;
    let regressed = 0;
    let falsePasses = 0;

    const bucketCount = 20;
    const buckets: Array<{ passed: number; flaky: number; regressed: number; [k: string]: number }> =
      Array.from({ length: bucketCount }, () => ({ passed: 0, flaky: 0, regressed: 0 }));

    for (let i = 0; i < cfg.datasetSize; i++) {
      const caseDifficulty = rand();
      const isTrulyPassing = caseDifficulty < profile.truePass;
      const isBorderline = Math.abs(caseDifficulty - profile.truePass) < profile.flakyBand;

      // Simulate `runs` trials per case
      let trialPasses = 0;
      for (let r = 0; r < runs; r++) {
        const baseProb = isTrulyPassing
          ? isBorderline
            ? 0.72
            : 0.97
          : isBorderline
            ? 0.35
            : 0.08;
        const observedProb = Math.min(0.99, baseProb + judgeBias);
        if (rand() < observedProb) trialPasses++;
      }

      const majorityPass = trialPasses > runs / 2;
      const mixedTrials = trialPasses > 0 && trialPasses < runs;
      const bucketIdx = Math.floor((i / cfg.datasetSize) * bucketCount);

      if (mixedTrials && runs > 1) {
        flaky++;
        buckets[bucketIdx].flaky++;
        if (majorityPass) passed++;
        else regressed++;
      } else if (runs === 1 && isBorderline) {
        // Single run hides flakiness as either a lucky pass or unlucky fail
        flaky++;
        buckets[bucketIdx].flaky++;
        if (majorityPass) passed++;
        else regressed++;
      } else if (majorityPass) {
        passed++;
        buckets[bucketIdx].passed++;
      } else {
        regressed++;
        buckets[bucketIdx].regressed++;
      }

      if (majorityPass && !isTrulyPassing) {
        falsePasses++;
      }
    }

    const passRatePct = Math.round((passed / cfg.datasetSize) * 100);
    const faithfulnessPct = Math.max(
      50,
      Math.min(
        99,
        Math.round(
          profile.faithBase +
            (cfg.judgeQuality === "uncalibrated" ? 5 : 0) +
            (rand() - 0.5) * (cfg.datasetSize < 80 ? 6 : 2)
        )
      )
    );
    const falsePassRiskPct = Math.min(
      45,
      Math.round((falsePasses / cfg.datasetSize) * 100 + (cfg.judgeQuality === "uncalibrated" ? 9 : 1))
    );

    // Cost: ~$0.004 per candidate call + ~$0.003 per LLM judge call
    const evalCost = cfg.datasetSize * runs * 0.007;

    // 95% binomial margin of error: 1.96 * sqrt(p*(1-p)/n)
    const p = passRatePct / 100;
    const marginPct = Math.round(1.96 * Math.sqrt((p * (1 - p)) / cfg.datasetSize) * 100);

    const verdict: "PASS" | "BLOCKED" = passRatePct >= cfg.thresholdPct ? "PASS" : "BLOCKED";

    return {
      passed,
      flaky,
      regressed,
      passRatePct,
      faithfulnessPct,
      falsePassRiskPct,
      evalCost,
      marginPct,
      verdict,
      buckets,
    };
  }, [cfg, seed]);

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
          >
            <Play className="h-3.5 w-3.5" />
            Run Eval Gate
          </button>
          <button
            type="button"
            onClick={() => {
              setCfg(initialCfg);
              setSeed(42);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      }
      controls={
        <>
          <Slider
            label="Golden dataset size"
            value={cfg.datasetSize}
            min={20}
            max={500}
            step={10}
            unit=" cases"
            onChange={(datasetSize) => setCfg((c) => ({ ...c, datasetSize }))}
          />
          <Slider
            label="CI pass threshold"
            value={cfg.thresholdPct}
            min={70}
            max={98}
            unit="%"
            onChange={(thresholdPct) => setCfg((c) => ({ ...c, thresholdPct }))}
          />
          <Select<RepeatRuns>
            label="Repeat runs per case"
            value={cfg.repeatRuns}
            options={[
              { value: "1", label: "1x (single pass)" },
              { value: "3", label: "3x (majority vote)" },
              { value: "5", label: "5x (high-confidence vote)" },
            ]}
            onChange={(repeatRuns) => setCfg((c) => ({ ...c, repeatRuns }))}
          />
          <Select<JudgeQuality>
            label="Judge calibration"
            value={cfg.judgeQuality}
            options={[
              { value: "calibrated", label: "Calibrated (high human κ)" },
              { value: "uncalibrated", label: "Uncalibrated (leniency bias)" },
            ]}
            onChange={(judgeQuality) => setCfg((c) => ({ ...c, judgeQuality }))}
          />
          <Select<CandidateChange>
            label="Candidate change"
            value={cfg.candidateChange}
            options={[
              { value: "clean-improvement", label: "Clean improvement" },
              { value: "prompt-regression", label: "Prompt regression" },
              { value: "silent-drift", label: "Silent model/data drift" },
            ]}
            onChange={(candidateChange) => setCfg((c) => ({ ...c, candidateChange }))}
          />
        </>
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          sim.verdict === "PASS"
            ? "border-emerald-300 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
            : "border-rose-300 bg-rose-50/80 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
        }`}
      >
        <div className="flex items-center gap-2.5">
          {sim.verdict === "PASS" ? (
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400" />
          )}
          <div>
            <div className="text-xs font-bold tracking-wider uppercase">
              CI Gate Verdict: {sim.verdict}
            </div>
            <div className="text-xs opacity-90">
              {sim.passRatePct}% pass rate vs {cfg.thresholdPct}% threshold (±{sim.marginPct}% 95%
              CI) · Run #{seed - 41}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span>Pass: {sim.passed}</span>
          <span>Flaky: {sim.flaky}</span>
          <span>Fail: {sim.regressed}</span>
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Pass Rate"
          value={`${sim.passRatePct}%`}
          tone={sim.verdict === "PASS" ? "good" : "bad"}
          sub={`Threshold: ${cfg.thresholdPct}%`}
        />
        <Stat
          label="Faithfulness"
          value={`${sim.faithfulnessPct}%`}
          tone={sim.faithfulnessPct >= 90 ? "good" : sim.faithfulnessPct >= 83 ? "warn" : "bad"}
          sub="Grounded claims"
        />
        <Stat
          label="False-Pass Risk"
          value={`${sim.falsePassRiskPct}%`}
          tone={sim.falsePassRiskPct >= 10 ? "bad" : sim.falsePassRiskPct >= 5 ? "warn" : "good"}
          sub={cfg.judgeQuality === "calibrated" ? "Calibrated judge" : "Uncalibrated bias"}
        />
        <Stat
          label="Est. Eval Cost"
          value={`$${sim.evalCost.toFixed(2)}`}
          tone="default"
          sub={`${cfg.datasetSize * Number(cfg.repeatRuns)} total judge calls`}
        />
      </StatGrid>

      <StackedBars
        data={sim.buckets}
        series={[
          { key: "passed", label: "Passed", color: COLORS.ok },
          { key: "flaky", label: "Flaky / Borderline", color: COLORS.retry },
          { key: "regressed", label: "Regressed / Failed", color: COLORS.fail },
        ]}
      />

      {cfg.judgeQuality === "uncalibrated" ? (
        <Callout tone="bad" title={`Uncalibrated judge creates ${sim.falsePassRiskPct}% false-pass risk`}>
          Without human-label calibration, the LLM judge exhibits leniency bias—inflating the
          apparent pass rate to {sim.passRatePct}% and risking a silent regression shipping to
          production. Calibrate rubrics against human annotations (Cohen&apos;s κ).
        </Callout>
      ) : cfg.datasetSize < 80 ? (
        <Callout tone="warn" title={`Small dataset variance (±${sim.marginPct}% margin of error)`}>
          With only {cfg.datasetSize} golden cases, each case shifts the gate by{" "}
          {(100 / cfg.datasetSize).toFixed(1)}%. Click &ldquo;Run Eval Gate&rdquo; a few times to see
          noisy flips, then scale up to 150–300+ cases for a reliable CI signal.
        </Callout>
      ) : cfg.repeatRuns === "1" && sim.flaky > 0 ? (
        <Callout tone="warn" title={`${sim.flaky} borderline cases evaluated with 1x run`}>
          Single-run evals turn stochastic model variance into flaky CI failures or lucky passes.
          Switch to 3x or 5x majority-vote runs to stabilize the gate.
        </Callout>
      ) : sim.verdict === "BLOCKED" ? (
        <Callout tone="bad" title="CI Gate BLOCKED: regression or drift detected">
          Pass rate ({sim.passRatePct}%) fell below the {cfg.thresholdPct}% release bar with{" "}
          {sim.regressed} failing cases. Inspect failing traces before merging.
        </Callout>
      ) : (
        <Callout tone="good" title="CI Gate PASSED with calibrated confidence">
          {cfg.datasetSize} golden cases at {cfg.repeatRuns}x majority vote cleared the{" "}
          {cfg.thresholdPct}% threshold with low false-pass risk ({sim.falsePassRiskPct}%).
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Each bar groups 1/20th of the golden dataset. Click &ldquo;Run Eval Gate&rdquo; to resample
        stochastic LLM &amp; judge trials.
      </p>
    </SimShell>
  );
}
