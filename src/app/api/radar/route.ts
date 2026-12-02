import { NextRequest } from "next/server";
import { CATEGORIES, type OpportunityCategory } from "@/config/sources";
import { GeminiConfigError } from "@/lib/gemini";
import { runRadarPipeline } from "@/lib/pipeline";
import { TinyFishError } from "@/lib/tinyfish";
import type { SSEEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let body: {
    lookingFor?: string;
    profile?: string;
    categories?: string[];
  };

  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const lookingFor = (body.lookingFor ?? "").trim();
  const profile = (body.profile ?? "").trim();

  if (!lookingFor) {
    return new Response(
      JSON.stringify({ error: "Please tell us what you are looking for." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const validCategories = (body.categories ?? []).filter((c) =>
    (CATEGORIES as readonly string[]).includes(c)
  ) as OpportunityCategory[];

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: SSEEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          // Stream already closed by client
        }
      };

      try {
        await runRadarPipeline(
          {
            lookingFor,
            profile,
            categories:
              validCategories.length > 0 ? validCategories : undefined,
          },
          emit
        );
      } catch (err) {
        console.error("[API /api/radar] Pipeline error:", err);
        if (err instanceof TinyFishError) {
          emit({
            type: "error",
            message: err.friendlyMessage,
            code: err.statusCode,
          });
        } else if (err instanceof GeminiConfigError) {
          emit({
            type: "error",
            message:
              "Gemini API key is missing or invalid. Please check your .env.local file.",
          });
        } else if (err instanceof GeminiConfigError) {
          emit({
            type: "error",
            message:
              "Gemini API key is missing or invalid. Please check your .env.local file.",
          });
        } else {
          const status = (err as { status?: number })?.status;
          const msg = err instanceof Error ? err.message : "";
          let friendly =
            "Something went wrong while scanning opportunities. Please try again.";
          if (status === 401 || status === 403) {
            friendly = "Your Gemini API key looks wrong. Check .env.local.";
          } else if (status === 404 || msg.includes("NOT_FOUND")) {
            friendly =
              "The configured Gemini model was not found. Check GEMINI_MODEL in .env.local.";
          } else if (status === 429) {
            friendly = "Too many Gemini requests, wait a minute and try again.";
          }
          emit({
            type: "error",
            message: friendly,
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
