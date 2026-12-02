import { TRUSTED_SOURCES, type TrustedSource } from "@/config/sources";
import { mapWithConcurrency } from "./concurrency";
import {
  extractOpportunitiesFromPage,
  triageSearchResults,
  understandStudentProfile,
} from "./gemini";
import {
  tinyfishFetchBatch,
  tinyfishSearch,
  type TinyFishFetchPage,
  type TinyFishSearchResult,
} from "./tinyfish";
import type {
  Opportunity,
  RadarRequest,
  SourceReport,
  SSEEvent,
} from "./types";

const OPEN_WEB_EXCLUDE_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "youtube.com",
  "reddit.com",
  "pinterest.com",
  "quora.com",
  "medium.com",
];

function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getSixtyDaysAgoIso(today: Date): string {
  const past = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);
  return formatDateIso(past);
}

function getDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function slugifyKeyword(keyword: string): string {
  return keyword
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function matchSourceForUrl(
  urlStr: string,
  sources: TrustedSource[]
): TrustedSource | undefined {
  const host = getDomain(urlStr);
  return sources.find(
    (s) =>
      host === s.domain.replace(/^www\./, "").toLowerCase() ||
      host.endsWith(`.${s.domain.replace(/^www\./, "").toLowerCase()}`)
  );
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = Date.parse(`${trimmed}T00:00:00Z`);
  return Number.isNaN(parsed) ? null : trimmed;
}

function normalizeKey(title: string, organization: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${norm(title)}::${norm(organization)}`;
}

function infoRichnessScore(item: Opportunity): number {
  let score = 0;
  if (item.deadline_iso) score += 3;
  if (item.stipend_or_prize) score += 2;
  if (item.eligibility) score += 1;
  if (item.evidence) score += 1;
  if (item.why_it_fits) score += 1;
  score += Math.min(item.keyword_matches.length, 4);
  return score;
}

export async function runRadarPipeline(
  input: RadarRequest,
  emit: (event: SSEEvent) => void
): Promise<void> {
  const today = new Date();
  const todayIso = formatDateIso(today);
  const afterDateIso = getSixtyDaysAgoIso(today);

  // STEP 1 - UNDERSTAND (Gemini)
  emit({
    type: "step",
    step: "understand",
    message: "Understanding your goals and profile...",
  });

  const understood = await understandStudentProfile(
    input.lookingFor,
    input.profile,
    input.categories,
    todayIso
  );

  console.log("[Step 1 - Understand] Categories:", understood.categories);
  console.log("[Step 1 - Understand] Keywords:", understood.keywords);
  console.log("[Step 1 - Understand] Level:", understood.level);
  console.log(
    "[Step 1 - Understand] Search queries:",
    understood.search_queries
  );

  emit({ type: "understood", data: understood });

  const activeSources = TRUSTED_SOURCES.filter((s) =>
    understood.categories.includes(s.category)
  );
  const activeDomains = Array.from(new Set(activeSources.map((s) => s.domain)));

  // STEP 2 - GATHER (run A and B in parallel)
  emit({
    type: "step",
    step: "gather",
    message: `Searching ${activeSources.length} trusted sites and preparing listing pages...`,
  });

  const searchTask = async (): Promise<TinyFishSearchResult[]> => {
    const queries = understood.search_queries.filter(Boolean);
    const searchCalls: Array<Promise<TinyFishSearchResult[]>> = queries.map(
      (q) =>
        tinyfishSearch({
          query: q,
          location: "IN",
          language: "en",
          after_date: afterDateIso,
          include_domains: activeDomains,
        }).catch((err) => {
          console.warn(`[Step 2A - Search] Query failed ("${q}"):`, err);
          return [];
        })
    );

    if (queries.length > 0) {
      searchCalls.push(
        tinyfishSearch({
          query: queries[0],
          location: "IN",
          language: "en",
          after_date: afterDateIso,
          exclude_domains: OPEN_WEB_EXCLUDE_DOMAINS,
        }).catch((err) => {
          console.warn("[Step 2A - Search] Open-web query failed:", err);
          return [];
        })
      );
    }

    const allBatches = await Promise.all(searchCalls);
    const flat = allBatches.flat();
    console.log(`[Step 2A - Gather] Raw search results found: ${flat.length}`);

    // Merge, dedupe by URL, max 3 URLs per domain
    const seenUrls = new Set<string>();
    const domainCounts = new Map<string, number>();
    const merged: TinyFishSearchResult[] = [];

    for (const item of flat) {
      if (!item.url || seenUrls.has(item.url)) continue;
      const domain = getDomain(item.url);
      const count = domainCounts.get(domain) ?? 0;
      if (count >= 3) continue;
      seenUrls.add(item.url);
      domainCounts.set(domain, count + 1);
      merged.push(item);
    }

    console.log(
      `[Step 2A - Gather] Deduped search results (max 3/domain): ${merged.length}`
    );
    return merged;
  };

  const listingTask = async () => {
    const listingUrls = activeSources.map((s) => s.url);
    const internshalaActive = activeSources.some(
      (s) => s.domain === "internshala.com"
    );
    const internshalaKeywordUrls: string[] = [];

    if (internshalaActive) {
      for (const kw of understood.keywords.slice(0, 2)) {
        const slug = slugifyKeyword(kw);
        if (slug) {
          internshalaKeywordUrls.push(
            `https://internshala.com/internships/${slug}-internship/`
          );
        }
      }
    }

    return { listingUrls, internshalaKeywordUrls };
  };

  const [searchResults, { listingUrls, internshalaKeywordUrls }] =
    await Promise.all([searchTask(), listingTask()]);

  // STEP 3 - TRIAGE SEARCH RESULTS (Gemini)
  emit({
    type: "step",
    step: "triage",
    message: `Filtering ${searchResults.length} search results for live opportunities...`,
  });

  const triaged = await triageSearchResults(
    searchResults,
    understood.keywords,
    todayIso
  );
  console.log(
    `[Step 3 - Triage] Selected ${triaged.length} URLs:`,
    triaged.map((t) => `${t.url} — ${t.reason}`)
  );

  // STEP 4 - FETCH
  const allUrlsToFetch = Array.from(
    new Set([
      ...listingUrls,
      ...internshalaKeywordUrls,
      ...triaged.map((t) => t.url),
    ])
  );

  emit({
    type: "step",
    step: "fetch",
    message: `Reading ${allUrlsToFetch.length} live pages...`,
  });

  for (const url of allUrlsToFetch) {
    const matched = matchSourceForUrl(url, TRUSTED_SOURCES);
    emit({
      type: "reading_page",
      url,
      label: matched?.name ?? (getDomain(url) || url),
      status: "reading",
    });
  }

  const fetchedMap = await tinyfishFetchBatch(allUrlsToFetch);

  for (const url of allUrlsToFetch) {
    const page = fetchedMap.get(url);
    const matched = matchSourceForUrl(url, TRUSTED_SOURCES);
    const status = page?.status ?? "failed";
    console.log(
      `[Step 4 - Fetch] ${url} -> ${status} (${page?.text.length ?? 0} chars)`
    );
    emit({
      type: "reading_page",
      url,
      label: matched?.name ?? (getDomain(url) || url),
      status,
    });
  }

  // Build initial source reports for all 20 sources
  const sourceReportMap = new Map<string, SourceReport>();
  for (const src of TRUSTED_SOURCES) {
    const isActive = activeSources.some((a) => a.url === src.url);
    const page = fetchedMap.get(src.url);
    sourceReportMap.set(src.url, {
      name: src.name,
      url: src.url,
      domain: src.domain,
      category: src.category,
      jsHeavy: src.jsHeavy,
      status: !isActive ? "unused" : page?.status ?? "failed",
      charCount: page?.text.length ?? 0,
      opportunitiesFound: 0,
    });
  }

  // STEP 5 - EXTRACT AND MATCH (Gemini, max 4 parallel)
  const internshalaSet = new Set(internshalaKeywordUrls);
  const pagesToExtract: Array<{
    page: TinyFishFetchPage;
    sourceName: string;
    sourceUrl: string;
  }> = [];

  for (const url of allUrlsToFetch) {
    const page = fetchedMap.get(url);
    if (!page || page.status === "failed") continue;
    // Ignore Internshala keyword URLs if they failed or returned thin text
    if (internshalaSet.has(url) && page.status === "thin") {
      console.log(
        `[Step 5 - Extract] Skipping thin Internshala keyword URL: ${url}`
      );
      continue;
    }
    if (page.text.trim().length < 200) continue;

    const matchedSource = matchSourceForUrl(url, TRUSTED_SOURCES);
    pagesToExtract.push({
      page,
      sourceName: matchedSource?.name ?? (getDomain(url) || "Web"),
      sourceUrl: matchedSource?.url ?? url,
    });
  }

  emit({
    type: "step",
    step: "match",
    message: `Extracting and matching opportunities from ${pagesToExtract.length} pages...`,
  });

  const extractedPerPage = await mapWithConcurrency(
    pagesToExtract,
    4,
    async ({ page, sourceName, sourceUrl }) => {
      try {
        const items = await extractOpportunitiesFromPage({
          pageText: page.text,
          pageUrl: page.final_url || page.url,
          sourceName,
          todayIso,
          keywords: understood.keywords,
          profile: input.profile,
        });
        console.log(
          `[Step 5 - Extract] ${page.url} (${sourceName}) -> ${items.length} items`
        );
        return items.map((item) => ({
          ...item,
          source_name: sourceName,
          source_url: sourceUrl,
        }));
      } catch (err) {
        console.error(`[Step 5 - Extract] Failed on ${page.url}:`, err);
        return [] as Opportunity[];
      }
    }
  );

  const allExtracted = extractedPerPage.flat();
  console.log(`[Step 5 - Extract] Total raw items extracted: ${allExtracted.length}`);

  // STEP 6 - VALIDATE AND RANK (in code, not AI)
  let droppedExpired = 0;
  const validItems: Opportunity[] = [];

  for (const rawItem of allExtracted) {
    const iso = normalizeIsoDate(rawItem.deadline_iso);
    if (iso && iso < todayIso) {
      droppedExpired += 1;
      continue;
    }

    const clampedScore = Math.max(
      1,
      Math.min(10, Math.round(Number(rawItem.fit_score) || 5))
    );

    validItems.push({
      ...rawItem,
      deadline_iso: iso,
      deadline_text: iso
        ? rawItem.deadline_text || iso
        : "Deadline not listed - check link",
      fit_score: clampedScore,
      keyword_matches: Array.isArray(rawItem.keyword_matches)
        ? rawItem.keyword_matches
        : [],
      link: rawItem.link || rawItem.source_url,
    });
  }

  console.log(
    `[Step 6 - Validate] Dropped expired: ${droppedExpired}, remaining: ${validItems.length}`
  );

  // Dedupe by normalized title + organization (keep the one with more info)
  const dedupedMap = new Map<string, Opportunity>();
  for (const item of validItems) {
    const key = normalizeKey(item.title, item.organization);
    const existing = dedupedMap.get(key);
    if (!existing || infoRichnessScore(item) > infoRichnessScore(existing)) {
      dedupedMap.set(key, item);
    }
  }

  // Sort by fit_score desc, then nearest deadline
  const ranked = Array.from(dedupedMap.values())
    .sort((a, b) => {
      if (b.fit_score !== a.fit_score) {
        return b.fit_score - a.fit_score;
      }
      if (a.deadline_iso && b.deadline_iso) {
        return a.deadline_iso.localeCompare(b.deadline_iso);
      }
      if (a.deadline_iso && !b.deadline_iso) return -1;
      if (!a.deadline_iso && b.deadline_iso) return 1;
      return 0;
    })
    .slice(0, 30);

  // Count opportunities found per source
  for (const item of ranked) {
    const report = sourceReportMap.get(item.source_url);
    if (report) {
      report.opportunitiesFound += 1;
    }
  }

  emit({
    type: "sources",
    sources: Array.from(sourceReportMap.values()),
  });

  emit({
    type: "result",
    opportunities: ranked,
    totalExtracted: allExtracted.length,
    droppedExpired,
  });

  emit({
    type: "step",
    step: "done",
    message: `Found ${ranked.length} open opportunities matching your profile.`,
  });
}
