"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { SourceReport } from "@/lib/types";

export function SourcesPanel({ sources }: { sources: SourceReport[] }) {
  const [open, setOpen] = useState(false);

  if (sources.length === 0) return null;

  const okCount = sources.filter((s) => s.status === "ok").length;
  const thinCount = sources.filter((s) => s.status === "thin").length;
  const failedCount = sources.filter((s) => s.status === "failed").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Sources ({sources.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {okCount} ok • {thinCount} thin • {failedCount} failed
          </p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500" />
        )}
      </button>

      {open && (
        <div className="grid grid-cols-1 gap-2 border-t border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          {sources.map((src) => {
            const dotClass =
              src.status === "ok"
                ? "bg-emerald-500"
                : src.status === "thin"
                ? "bg-amber-500"
                : src.status === "failed"
                ? "bg-rose-500"
                : "bg-slate-300 dark:bg-slate-600";

            return (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs transition-colors hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-indigo-800"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    title={`Status: ${src.status}`}
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {src.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {src.category}
                    </p>
                  </div>
                </div>
                <span className="ml-2 shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                  {src.opportunitiesFound}
                </span>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}
