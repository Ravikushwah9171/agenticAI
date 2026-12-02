"use client";

import { Check, Loader2 } from "lucide-react";
import type { PipelineStepId } from "@/lib/types";

export interface ReadingPagePill {
  url: string;
  label: string;
  status: "reading" | "ok" | "thin" | "failed";
}

interface ProgressTrackerProps {
  currentStep: PipelineStepId | null;
  statusMessage: string;
  keywords: string[];
  readingPages: ReadingPagePill[];
}

const TRACKER_STEPS: Array<{ id: PipelineStepId; label: string }> = [
  { id: "understand", label: "Understanding you" },
  { id: "gather", label: "Searching trusted sites" },
  { id: "fetch", label: "Reading pages" },
  { id: "match", label: "Matching" },
  { id: "done", label: "Done" },
];

function stepOrderIndex(step: PipelineStepId | null): number {
  if (!step) return -1;
  if (step === "triage") return 1; // Between Searching and Reading
  return TRACKER_STEPS.findIndex((s) => s.id === step);
}

export function ProgressTracker({
  currentStep,
  statusMessage,
  keywords,
  readingPages,
}: ProgressTrackerProps) {
  if (!currentStep) return null;

  const activeIdx = stepOrderIndex(currentStep);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {TRACKER_STEPS.map((step, idx) => {
            const isDone =
              currentStep === "done" ? true : idx < activeIdx;
            const isActive =
              currentStep !== "done" && idx === activeIdx;

            return (
              <div key={step.id} className="flex items-center gap-2">
                <div
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    isDone
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : isActive
                      ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {isDone ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : isActive ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                  )}
                  <span>{step.label}</span>
                </div>
                {idx < TRACKER_STEPS.length - 1 && (
                  <span className="hidden text-slate-300 sm:inline dark:text-slate-700">
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {statusMessage && (
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          {statusMessage}
        </p>
      )}

      {keywords.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Understood keywords
          </p>
          <div className="flex flex-wrap gap-1.5">
            {keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
              >
                {kw}
              </span>
            ))}
          </div>
        </div>
      )}

      {readingPages.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Pages scanned ({readingPages.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {readingPages.map((page) => {
              const dotColor =
                page.status === "ok"
                  ? "bg-emerald-500"
                  : page.status === "thin"
                  ? "bg-amber-500"
                  : page.status === "failed"
                  ? "bg-rose-500"
                  : "bg-indigo-500 animate-pulse";

              return (
                <span
                  key={page.url}
                  title={page.url}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                  <span className="max-w-[160px] truncate">{page.label}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
