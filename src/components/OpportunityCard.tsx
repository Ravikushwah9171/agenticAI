"use client";

import { ExternalLink, Calendar, MapPin, Award, Users } from "lucide-react";
import type { Opportunity, OpportunityType } from "@/lib/types";

const TYPE_BADGE_STYLES: Record<OpportunityType, string> = {
  Internship:
    "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800",
  Hackathon:
    "bg-purple-50 text-purple-700 ring-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:ring-purple-800",
  Competition:
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800",
  Scholarship:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800",
  Fellowship:
    "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800",
  "Open Source":
    "bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-800",
};

function isClosingWithin7Days(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const now = new Date();
  const todayMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const target = Date.parse(`${deadlineIso}T00:00:00Z`);
  if (Number.isNaN(target)) return false;
  const diffDays = (target - todayMidnight) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

function fitScoreClasses(score: number): string {
  if (score >= 8) {
    return "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300";
  }
  if (score >= 5) {
    return "border-amber-500 bg-amber-50 text-amber-700 dark:border-amber-400 dark:bg-amber-950/60 dark:text-amber-300";
  }
  return "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300";
}

export function OpportunityCard({ item }: { item: Opportunity }) {
  const closingSoon = isClosingWithin7Days(item.deadline_iso);
  const badgeStyle =
    TYPE_BADGE_STYLES[item.type] ?? TYPE_BADGE_STYLES.Internship;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${badgeStyle}`}
            >
              {item.type}
            </span>
            <h3 className="mt-2 text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {item.title}
            </h3>
            <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-400">
              {item.organization}
            </p>
          </div>

          <div
            title={`Fit score: ${item.fit_score}/10`}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${fitScoreClasses(
              item.fit_score
            )}`}
          >
            {item.fit_score}
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              {item.mode}
              {item.location ? ` • ${item.location}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar
              className={`h-3.5 w-3.5 shrink-0 ${
                closingSoon
                  ? "text-rose-500"
                  : item.deadline_iso
                  ? "text-slate-400"
                  : "text-slate-400"
              }`}
            />
            {item.deadline_iso ? (
              <span
                className={
                  closingSoon
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : ""
                }
              >
                {item.deadline_text}
                {closingSoon ? " (Closing soon)" : ""}
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                Deadline not listed
              </span>
            )}
          </div>

          {item.stipend_or_prize && (
            <div className="flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {item.stipend_or_prize}
              </span>
            </div>
          )}

          {item.eligibility && (
            <div className="flex items-start gap-1.5">
              <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>{item.eligibility}</span>
            </div>
          )}
        </div>

        {item.why_it_fits && (
          <p className="mt-3 rounded-xl bg-slate-50 p-2.5 text-xs italic leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            &ldquo;{item.why_it_fits}&rdquo;
          </p>
        )}

        {item.keyword_matches.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {item.keyword_matches.map((kw) => (
              <span
                key={kw}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          via {item.source_name}
        </span>
        <a
          href={item.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
        >
          <span>Apply / View</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
