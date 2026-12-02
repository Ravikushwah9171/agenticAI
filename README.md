# Opportunity Radar

🚀 Discover opportunities that match your profile.

## 🌐 Live Website

[Visit Opportunity Radar](https://agentic-ai-six-rouge.vercel.app)

## 💻 GitHub Repository

Explore the source code of this project.
# Opportunity Radar

**Opportunity Radar** helps Indian college students discover **currently open** internships, hackathons, competitions, scholarships, fellowships, and open-source programs matched to their profile using live web data.

It pairs **TinyFish Search & Fetch** for live web discovery and clean page extraction with **Google Gemini** (`@google/genai`) for intent understanding, search-result triage, opportunity extraction, and fit scoring—streamed live to the UI over Server-Sent Events (SSE).

---

## Setup in 4 Steps

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Add your API keys to `.env.local`**

   Copy `.env.example` to `.env.local` and fill in your keys:

   ```bash
   cp .env.example .env.local
   ```

   ```env
   TINYFISH_API_KEY=sk-tinyfish-...
   GEMINI_API_KEY=...
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

3. **Test all 20 trusted sources**

   ```bash
   npm run test:sources
   ```

   This fetches every source URL with TinyFish Fetch and prints a table showing status (`ok`, `thin`, `failed`), character count, and a 120-character preview.

4. **Start the app**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Adding or Removing Sources

All 20 trusted sources live in [`config/sources.ts`](./config/sources.ts). Each entry has:

```ts
{
  name: "Devfolio",
  url: "https://devfolio.co/hackathons",
  domain: "devfolio.co",
  category: "Hackathons",
  jsHeavy: false,
}
```

- To **add** a source, append an object to `TRUSTED_SOURCES` using one of the 6 categories (`Internships`, `Hackathons`, `Competitions`, `Scholarships`, `Fellowships`, `Open Source`).
- To **remove** a source, delete or comment out its entry in `TRUSTED_SOURCES`.

> **Note on `jsHeavy` sources:** Sources marked `jsHeavy: true` (such as Hack2skill, DoraHacks, Unstop, Kaggle, and Buddy4Study) rely heavily on client-side JavaScript rendering and may return thin text with TinyFish Fetch alone. They are prime candidates for the **TinyFish Agent API** in a future version.
