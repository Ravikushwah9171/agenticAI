import dotenv from "dotenv";
import path from "node:path";
import { TRUSTED_SOURCES } from "../config/sources";
import { tinyfishFetchBatch, TinyFishError } from "../src/lib/tinyfish";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  if (!process.env.TINYFISH_API_KEY?.trim()) {
    console.error("Missing TINYFISH_API_KEY in .env.local");
    process.exit(1);
  }

  console.log(
    `Testing ${TRUSTED_SOURCES.length} trusted sources via TinyFish Fetch...\n`
  );

  const urls = TRUSTED_SOURCES.map((s) => s.url);

  let resultsMap;
  try {
    resultsMap = await tinyfishFetchBatch(urls, { bypassCache: true });
  } catch (err) {
    if (err instanceof TinyFishError) {
      console.error(`TinyFish error: ${err.friendlyMessage}`);
    } else {
      console.error("Unexpected error while fetching sources:", err);
    }
    process.exit(1);
  }

  const rows = TRUSTED_SOURCES.map((source) => {
    const page = resultsMap.get(source.url);
    const status = page?.status ?? "failed";
    const text = page?.text ?? "";
    const preview = text
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);

    return {
      Name: source.name,
      Status: status,
      Chars: text.length,
      "First 120 chars": preview || (page?.errorReason ?? "(empty)"),
    };
  });

  console.table(rows);

  const ok = rows.filter((r) => r.Status === "ok").length;
  const thin = rows.filter((r) => r.Status === "thin").length;
  const failed = rows.filter((r) => r.Status === "failed").length;
  console.log(`\nSummary: ${ok} ok, ${thin} thin, ${failed} failed.`);
}

main();
