import { Semaphore } from "./concurrency";

const SEARCH_ENDPOINT = "https://api.search.tinyfish.ai";
const FETCH_ENDPOINT = "https://api.fetch.tinyfish.ai";
const SEARCH_TIMEOUT_MS = 15_000;
const FETCH_TIMEOUT_MS = 150_000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_FETCH_BATCH_SIZE = 10;

const tinyfishSemaphore = new Semaphore(4);
let loggedFirstSearch = false;

export class TinyFishError extends Error {
  constructor(
    public readonly friendlyMessage: string,
    public readonly statusCode?: number
  ) {
    super(friendlyMessage);
    this.name = "TinyFishError";
  }
}

export interface TinyFishSearchParams {
  query: string;
  location?: string;
  language?: string;
  after_date?: string;
  include_domains?: string[];
  exclude_domains?: string[];
}

export interface TinyFishSearchResult {
  position?: number;
  title: string;
  snippet: string;
  url: string;
  site_name?: string;
  date?: string;
}

export interface TinyFishFetchPage {
  url: string;
  final_url?: string;
  title?: string;
  text: string;
  status: "ok" | "thin" | "failed";
  errorReason?: string;
}

interface CacheEntry {
  page: TinyFishFetchPage;
  expiresAt: number;
}

const globalForCache = globalThis as unknown as {
  __tinyfishFetchCache?: Map<string, CacheEntry>;
};

const fetchCache =
  globalForCache.__tinyfishFetchCache ??
  (globalForCache.__tinyfishFetchCache = new Map<string, CacheEntry>());

function getApiKey(): string {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) {
    throw new TinyFishError("Your API key looks wrong", 401);
  }
  return key;
}

export function mapTinyFishStatusToFriendly(status: number): string {
  if (status === 401 || status === 403) {
    return "Your API key looks wrong";
  }
  if (status === 402) {
    return "Daily free limit reached";
  }
  if (status === 429) {
    return "Too many requests, wait a minute";
  }
  return "Couldn't reach TinyFish";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  return tinyfishSemaphore.run(async () => {
    const attempt = async (): Promise<Response> => {
      try {
        return await fetch(url, {
          ...init,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        console.error("[TinyFish] Network/timeout error:", err);
        throw new TinyFishError("Couldn't reach TinyFish");
      }
    };

    let res = await attempt();
    if (res.status === 429) {
      console.warn("[TinyFish] 429 rate limited; retrying once in 3s...");
      await sleep(3000);
      res = await attempt();
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(
        `[TinyFish] HTTP ${res.status} from ${url}: ${body.slice(0, 300)}`
      );
      throw new TinyFishError(
        mapTinyFishStatusToFriendly(res.status),
        res.status
      );
    }

    return res;
  });
}

export async function tinyfishSearch(
  params: TinyFishSearchParams
): Promise<TinyFishSearchResult[]> {
  const apiKey = getApiKey();
  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("query", params.query);
  url.searchParams.set("location", params.location ?? "IN");
  url.searchParams.set("language", params.language ?? "en");
  if (params.after_date) {
    url.searchParams.set("after_date", params.after_date);
  }
  if (params.include_domains && params.include_domains.length > 0) {
    url.searchParams.set("include_domains", params.include_domains.join(","));
  }
  if (params.exclude_domains && params.exclude_domains.length > 0) {
    url.searchParams.set("exclude_domains", params.exclude_domains.join(","));
  }

  const res = await fetchWithRetry(
    url.toString(),
    {
      method: "GET",
      headers: {
        "X-API-Key": apiKey,
      },
    },
    SEARCH_TIMEOUT_MS
  );

  const rawText = await res.text();
  if (!loggedFirstSearch) {
    loggedFirstSearch = true;
    console.log("[TinyFish Search] Raw response of first call:", rawText);
  }

  try {
    const parsed = JSON.parse(rawText) as {
      results?: TinyFishSearchResult[];
    };
    return Array.isArray(parsed.results) ? parsed.results : [];
  } catch (err) {
    console.error("[TinyFish Search] Failed to parse JSON:", err);
    return [];
  }
}

export async function tinyfishFetchBatch(
  urls: string[],
  options?: { bypassCache?: boolean }
): Promise<Map<string, TinyFishFetchPage>> {
  const apiKey = getApiKey();
  const now = Date.now();
  const output = new Map<string, TinyFishFetchPage>();
  const uncached: string[] = [];

  for (const rawUrl of urls) {
    const cached = options?.bypassCache ? undefined : fetchCache.get(rawUrl);
    if (cached && cached.expiresAt > now) {
      output.set(rawUrl, cached.page);
    } else {
      uncached.push(rawUrl);
    }
  }

  if (uncached.length === 0) {
    return output;
  }

  const batches: string[][] = [];
  for (let i = 0; i < uncached.length; i += MAX_FETCH_BATCH_SIZE) {
    batches.push(uncached.slice(i, i + MAX_FETCH_BATCH_SIZE));
  }

  await Promise.all(
    batches.map(async (batch) => {
      const res = await fetchWithRetry(
        FETCH_ENDPOINT,
        {
          method: "POST",
          headers: {
            "X-API-Key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ urls: batch }),
        },
        FETCH_TIMEOUT_MS
      );

      const data = (await res.json()) as {
        results?: Array<{
          url: string;
          final_url?: string;
          title?: string;
          text?: string;
        }>;
        errors?: Array<{ url: string; error?: string }>;
      };

      const seen = new Set<string>();

      for (const item of data.results ?? []) {
        const text = item.text ?? "";
        const status: "ok" | "thin" = text.length >= 500 ? "ok" : "thin";
        const page: TinyFishFetchPage = {
          url: item.url,
          final_url: item.final_url,
          title: item.title,
          text,
          status,
        };
        seen.add(item.url);
        output.set(item.url, page);
        fetchCache.set(item.url, { page, expiresAt: Date.now() + CACHE_TTL_MS });
      }

      for (const errItem of data.errors ?? []) {
        const page: TinyFishFetchPage = {
          url: errItem.url,
          text: "",
          status: "failed",
          errorReason: errItem.error ?? "fetch_error",
        };
        seen.add(errItem.url);
        output.set(errItem.url, page);
        fetchCache.set(errItem.url, { page, expiresAt: Date.now() + CACHE_TTL_MS });
      }

      for (const requestedUrl of batch) {
        if (!seen.has(requestedUrl)) {
          const page: TinyFishFetchPage = {
            url: requestedUrl,
            text: "",
            status: "failed",
            errorReason: "missing_from_response",
          };
          output.set(requestedUrl, page);
          fetchCache.set(requestedUrl, {
            page,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
        }
      }
    })
  );

  return output;
}
