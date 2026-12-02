"use client";

import { useMemo, useState } from "react";
import {
  Radar,
  Search,
  Sparkles,
  Moon,
  Sun,
  AlertCircle,
  Clock,
} from "lucide-react";
import { CATEGORIES, type OpportunityCategory } from "@/config/sources";
import { OpportunityCard } from "@/components/OpportunityCard";
import {
  ProgressTracker,
  type ReadingPagePill,
} from "@/components/ProgressTracker";
import { SourcesPanel } from "@/components/SourcesPanel";
import type {
  Opportunity,
  OpportunityType,
  PipelineStepId,
  SourceReport,
  SSEEvent,
} from "@/lib/types";

const EXAMPLES: Array<{
  label: string;
  lookingFor: string;
  profile: string;
  categories: OpportunityCategory[];
}> = [
  {
    label: "Paid AI/ML internship, 3rd year B.Tech",
    lookingFor: "Paid AI/ML or data science internship, remote or Bengaluru",
    profile:
      "3rd year B.Tech Computer Science student, Python, PyTorch, scikit-learn, NLP projects, looking for summer/semester internships.",
    categories: ["Internships"],
  },
  {
    label: "Hackathons for beginners in web dev",
    lookingFor:
      "Beginner-friendly online or India hackathons in full-stack web dev and AI",
    profile:
      "2nd year B.Tech IT student in Pune, React, Next.js, Node.js, Tailwind CSS, eager to build my first hackathon project.",
    categories: ["Hackathons"],
  },
  {
    label: "Scholarships for engineering students",
    lookingFor:
      "Merit or need-based scholarships and fellowships for Indian engineering undergrads",
    profile:
      "2nd year B.E. Electronics student, 8.7 CGPA, interested in embedded systems and research funding.",
    categories: ["Scholarships", "Fellowships"],
  },
];

const ALL_OPPORTUNITY_TYPES: OpportunityType[] = [
  "Internship",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Fellowship",
  "Open Source",
];

function isClosingWithin14Days(deadlineIso: string | null): boolean {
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
  return diffDays >= 0 && diffDays <= 14;
}

export default function HomePage() {
  const [darkMode, setDarkMode] = useState(false);
  const [lookingFor, setLookingFor] = useState("");
  const [profile, setProfile] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<
    OpportunityCategory[]
  >([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<PipelineStepId | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [readingPages, setReadingPages] = useState<ReadingPagePill[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [sources, setSources] = useState<SourceReport[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Result filters
  const [typeFilter, setTypeFilter] = useState<OpportunityType | "All">("All");
  const [closingSoonOnly, setClosingSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"fit" | "deadline">("fit");

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next);
      }
      return next;
    });
  };

  const toggleCategory = (cat: OpportunityCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const applyExample = (ex: (typeof EXAMPLES)[number]) => {
    setLookingFor(ex.lookingFor);
    setProfile(ex.profile);
    setSelectedCategories(ex.categories);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookingFor.trim() || isLoading) return;

    setIsLoading(true);
    setHasSearched(true);
    setErrorMessage(null);
    setCurrentStep("understand");
    setStatusMessage("Connecting to Opportunity Radar...");
    setKeywords([]);
    setReadingPages([]);
    setOpportunities([]);
    setSources([]);
    setTypeFilter("All");
    setClosingSoonOnly(false);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookingFor,
          profile,
          categories: selectedCategories,
        }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setErrorMessage(
          data.error || "Could not start the search. Please try again."
        );
        setCurrentStep(null);
        setIsLoading(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          try {
            const event = JSON.parse(line.slice(6)) as SSEEvent;
            if (event.type === "step") {
              setCurrentStep(event.step);
              setStatusMessage(event.message);
            } else if (event.type === "understood") {
              setKeywords(event.data.keywords);
            } else if (event.type === "reading_page") {
              setReadingPages((prev) => {
                const idx = prev.findIndex((p) => p.url === event.url);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = {
                    url: event.url,
                    label: event.label,
                    status: event.status,
                  };
                  return next;
                }
                return [
                  ...prev,
                  {
                    url: event.url,
                    label: event.label,
                    status: event.status,
                  },
                ];
              });
            } else if (event.type === "sources") {
              setSources(event.sources);
            } else if (event.type === "result") {
              setOpportunities(event.opportunities);
            } else if (event.type === "error") {
              setErrorMessage(event.message);
              setCurrentStep(null);
            }
          } catch {
            // Ignore malformed SSE chunk
          }
        }
      }
    } catch {
      setErrorMessage("Couldn't reach Opportunity Radar. Please try again.");
      setCurrentStep(null);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    let list = opportunities;

    if (typeFilter !== "All") {
      list = list.filter((item) => item.type === typeFilter);
    }

    if (closingSoonOnly) {
      list = list.filter((item) => isClosingWithin14Days(item.deadline_iso));
    }

    const sorted = [...list];
    if (sortBy === "deadline") {
      sorted.sort((a, b) => {
        if (a.deadline_iso && b.deadline_iso) {
          return a.deadline_iso.localeCompare(b.deadline_iso);
        }
        if (a.deadline_iso && !b.deadline_iso) return -1;
        if (!a.deadline_iso && b.deadline_iso) return 1;
        return b.fit_score - a.fit_score;
      });
    } else {
      sorted.sort((a, b) => b.fit_score - a.fit_score);
    }

    return sorted;
  }, [opportunities, typeFilter, closingSoonOnly, sortBy]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">
                Opportunity Radar
              </span>
              <span className="ml-2 hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 sm:inline-block dark:bg-indigo-950 dark:text-indigo-300">
                India • Live Web
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle dark mode"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {darkMode ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {/* Hero & Form */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
              Opportunity Radar
            </h1>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
              Live opportunities from 20 trusted sources, matched to you
            </p>
          </div>

          <form onSubmit={handleSearch} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="lookingFor"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  What are you looking for?
                </label>
                <input
                  id="lookingFor"
                  type="text"
                  required
                  value={lookingFor}
                  onChange={(e) => setLookingFor(e.target.value)}
                  placeholder="e.g. paid ML internship, remote, or AI hackathons"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="profile"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  About you
                </label>
                <textarea
                  id="profile"
                  rows={3}
                  value={profile}
                  onChange={(e) => setProfile(e.target.value)}
                  placeholder="Course, year, college/city, skills, interests (2-4 lines)"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Category chips */}
            <div>
              <span className="block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Categories
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategories([])}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    selectedCategories.length === 0
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  All
                </button>
                {CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Examples + Submit */}
            <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  Try:
                </span>
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => applyExample(ex)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-700"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isLoading || !lookingFor.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                <span>
                  {isLoading ? "Scanning live sites..." : "Find opportunities"}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Friendly error alert */}
        {errorMessage && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Live Progress Tracker */}
        <ProgressTracker
          currentStep={currentStep}
          statusMessage={statusMessage}
          keywords={keywords}
          readingPages={readingPages}
        />

        {/* Results & Filters */}
        {hasSearched && !isLoading && !errorMessage && (
          <section className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTypeFilter("All")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    typeFilter === "All"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  All ({opportunities.length})
                </button>
                {ALL_OPPORTUNITY_TYPES.map((t) => {
                  const count = opportunities.filter(
                    (o) => o.type === t
                  ).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        typeFilter === t
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {t} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClosingSoonOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    closingSoonOnly
                      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Closing soon</span>
                </button>

                <select
                  aria-label="Sort opportunities"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as "fit" | "deadline")
                  }
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="fit">Sort: Best match</option>
                  <option value="deadline">Sort: Deadline</option>
                </select>
              </div>
            </div>

            {filteredOpportunities.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredOpportunities.map((item, idx) => (
                  <OpportunityCard
                    key={`${item.title}-${item.organization}-${idx}`}
                    item={item}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                <p className="text-base font-medium text-slate-800 dark:text-slate-200">
                  No open opportunities matched your current filters.
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Try clearing the &ldquo;Closing soon&rdquo; or type filter, or
                  broaden your search terms.
                </p>
              </div>
            )}
          </section>
        )}

        {/* Collapsible Sources Panel */}
        <SourcesPanel sources={sources} />
      </main>
    </div>
  );
}
