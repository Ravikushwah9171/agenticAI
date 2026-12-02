import type { OpportunityCategory } from "@/config/sources";

export type OpportunityType =
  | "Internship"
  | "Hackathon"
  | "Competition"
  | "Scholarship"
  | "Fellowship"
  | "Open Source";

export type OpportunityMode =
  | "Online"
  | "In-person"
  | "Hybrid"
  | "Remote"
  | "Unknown";

export interface RadarRequest {
  lookingFor: string;
  profile: string;
  categories?: OpportunityCategory[];
}

export interface UnderstoodProfile {
  categories: OpportunityCategory[];
  keywords: string[];
  skills: string[];
  level: "1st year" | "2nd year" | "3rd year" | "final year" | "graduate";
  location_preference: string;
  search_queries: string[];
}

export interface Opportunity {
  title: string;
  organization: string;
  type: OpportunityType;
  mode: OpportunityMode;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  source_name: string;
  source_url: string;
}

export type SourceStatus = "ok" | "thin" | "failed" | "unused";

export interface SourceReport {
  name: string;
  url: string;
  domain: string;
  category: OpportunityCategory;
  jsHeavy: boolean;
  status: SourceStatus;
  charCount: number;
  opportunitiesFound: number;
}

export type PipelineStepId =
  | "understand"
  | "gather"
  | "triage"
  | "fetch"
  | "match"
  | "done";

export type SSEEvent =
  | { type: "step"; step: PipelineStepId; message: string }
  | { type: "understood"; data: UnderstoodProfile }
  | {
      type: "reading_page";
      url: string;
      label: string;
      status: "reading" | "ok" | "thin" | "failed";
    }
  | { type: "sources"; sources: SourceReport[] }
  | {
      type: "result";
      opportunities: Opportunity[];
      totalExtracted: number;
      droppedExpired: number;
    }
  | { type: "error"; message: string; code?: number };
