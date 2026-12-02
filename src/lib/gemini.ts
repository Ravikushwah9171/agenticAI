import { GoogleGenAI } from "@google/genai";
import { CATEGORIES, type OpportunityCategory } from "@/config/sources";
import type { Opportunity, UnderstoodProfile } from "./types";
import type { TinyFishSearchResult } from "./tinyfish";

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError("GEMINI_API_KEY is missing in .env.local");
  }
  return new GoogleGenAI({ apiKey });
}

function getModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

function parseJsonResponse<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}

async function generateJson<T>(prompt: string): Promise<T> {
  const ai = getClient();
  const model = getModel();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
    },
  });

  const text = response.text ?? "";
  if (!text) {
    throw new Error("Empty JSON response from Gemini");
  }
  return parseJsonResponse<T>(text);
}

export async function understandStudentProfile(
  lookingFor: string,
  profile: string,
  selectedCategories: OpportunityCategory[] | undefined,
  todayIso: string
): Promise<UnderstoodProfile> {
  const categoryHint =
    selectedCategories && selectedCategories.length > 0
      ? `The student selected these categories: ${selectedCategories.join(", ")}.`
      : `Choose the most relevant categories from: ${CATEGORIES.join(", ")}.`;

  const prompt = `You are an expert academic and career advisor for Indian college students.
Today's date is ${todayIso}.

Student's goal ("What are you looking for?"):
${lookingFor}

Student's profile ("About you"):
${profile || "Not specified (assume Indian college student)"}

${categoryHint}

Return a JSON object with this exact shape:
{
  "categories": ["...one or more from: ${CATEGORIES.join(", ")}..."],
  "keywords": ["5 to 8 specific keywords, e.g. machine learning, NLP, Python, stipend"],
  "skills": ["extracted technical or domain skills"],
  "level": "1st year | 2nd year | 3rd year | final year | graduate",
  "location_preference": "remote | <city> | any",
  "search_queries": ["5 short, specific search queries combining keywords with opportunity words like 'internship apply', 'hackathon registration open', 'scholarship 2026-27 last date', 'fellowship 2027 apply'"]
}`;

  const parsed = await generateJson<UnderstoodProfile>(prompt);
  const validCategories = (parsed.categories ?? []).filter((c) =>
    (CATEGORIES as readonly string[]).includes(c)
  ) as OpportunityCategory[];

  return {
    categories:
      selectedCategories && selectedCategories.length > 0
        ? selectedCategories
        : validCategories.length > 0
        ? validCategories
        : [...CATEGORIES],
    keywords: (parsed.keywords ?? []).slice(0, 8),
    skills: parsed.skills ?? [],
    level: parsed.level || "3rd year",
    location_preference: parsed.location_preference || "any",
    search_queries: (parsed.search_queries ?? []).slice(0, 5),
  };
}

export interface TriagedUrl {
  url: string;
  reason: string;
}

export async function triageSearchResults(
  results: TinyFishSearchResult[],
  keywords: string[],
  todayIso: string
): Promise<TriagedUrl[]> {
  if (results.length === 0) {
    return [];
  }

  const compact = results.slice(0, 40).map((r) => ({
    title: r.title,
    snippet: (r.snippet ?? "").slice(0, 240),
    url: r.url,
    date: r.date ?? null,
  }));

  const prompt = `You are triaging web search results for an Indian college student looking for: ${keywords.join(", ")}.
Today's date is ${todayIso}.

Search results:
${JSON.stringify(compact, null, 2)}

Pick the 8 most promising URLs that look like a SPECIFIC opportunity page or a LIVE listing page.
Reject listicles ("top 10", "best", "how to", "tips"), news recaps, winners/results pages, and anything clearly past its date.

Return a JSON array of up to 8 objects:
[{ "url": "...", "reason": "short 1-sentence reason why this looks like a live specific/listing page" }]`;

  const parsed = await generateJson<TriagedUrl[]>(prompt);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter((item) => Boolean(item?.url)).slice(0, 8);
}

export type ExtractedOpportunityRaw = Omit<
  Opportunity,
  "source_name" | "source_url"
>;

export async function extractOpportunitiesFromPage(params: {
  pageText: string;
  pageUrl: string;
  sourceName: string;
  todayIso: string;
  keywords: string[];
  profile: string;
}): Promise<ExtractedOpportunityRaw[]> {
  const truncatedText = params.pageText.slice(0, 20_000);

  const prompt = `Today's date: ${params.todayIso}
Source: ${params.sourceName} (${params.pageUrl})
Student keywords: ${params.keywords.join(", ")}
Student profile: ${params.profile || "Indian college student"}

Extract ONLY real, specific opportunities that are currently open or upcoming as of today (${params.todayIso}).
Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array.
NEVER invent or guess deadlines.
Return a JSON array, max 10 items:
[{
  "title": "string",
  "organization": "string",
  "type": "Internship|Hackathon|Competition|Scholarship|Fellowship|Open Source",
  "mode": "Online|In-person|Hybrid|Remote|Unknown",
  "location": "string",
  "deadline_text": "string",
  "deadline_iso": "YYYY-MM-DD or null",
  "eligibility": "one line string",
  "stipend_or_prize": "string or null",
  "link": "the specific opportunity URL if present in the page, otherwise ${params.pageUrl}",
  "evidence": "short quote from the page showing the deadline or open status",
  "keyword_matches": ["which user keywords it matches"],
  "fit_score": 1,
  "why_it_fits": "one sentence written directly to the student"
}]

Page content:
${truncatedText}`;

  const parsed = await generateJson<ExtractedOpportunityRaw[]>(prompt);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.slice(0, 10);
}
