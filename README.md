# Briefly — AI Web Scraper

A simple full-stack app that turns a public webpage into a concise AI summary and key takeaways. Paste a URL, click **Summarize**, and read the result with a link back to the source.

**Live app:** https://briefly-ai-scraper.vercel.app

**Public repository:** https://github.com/BitsToBytes-Saksham/briefly-ai-scraper

## Interface

The interface pairs locally hosted DM Sans and Instrument Serif with a cobalt-and-lime palette, an interactive page/brief preview, and original SVG article illustrations. Features include a focused reading mode, plain-text downloads, copy, cancellation, and the `/` shortcut to focus the URL field. Motion respects the system's reduced-motion setting and can be paused with the header control. Only theme and motion preferences are saved locally; summaries stay in memory for the current page session.

The header's sun/moon button switches between light and charcoal dark themes. It follows the system preference until you choose a theme, then remembers your choice. Hover over a word to highlight its sentence from the beginning through that word in lime (`#DCFA8A`). The reading highlight works across inline formatting and line wraps, clears when you leave the text, and preserves ordinary text selection. It uses the CSS Custom Highlight API in current browsers; touch devices retain normal tap and selection behavior.

Design research and references are documented in [DESIGN.md](DESIGN.md). Font licenses are included in `public/fonts/`.

## Stack

- **Frontend:** responsive HTML, CSS, and vanilla JavaScript in `public/`.
- **Backend:** Node.js and Express, with `POST /api/summarize`.
- **Scraping:** Undici fetches HTML; parse5 extracts readable text from an article, main section, or page body.
- **AI:** Groq's free API tier, using `openai/gpt-oss-20b`. This is an open-weight model hosted by Groq; requests go to `api.groq.com` using a Groq key. No paid OpenAI API or OpenAI key is used.
- **Deployment:** Vercel serves the frontend and Express API together.

## Run locally

Install **Node.js 22 LTS or newer** and npm. Node 20.19+ also works.

```bash
git clone https://github.com/BitsToBytes-Saksham/briefly-ai-scraper.git
cd briefly-ai-scraper
npm ci
```

Create **`.env` in the repository root, beside `package.json` and `server.js`**. Copy `.env.example`:

```bash
# macOS / Linux
cp .env.example .env
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Get a free key from [Groq Console](https://console.groq.com/keys), then edit `.env`:

```dotenv
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
PORT=3000
```

Start both the frontend and backend:

```bash
npm run dev
```

Open **http://localhost:3000**. Express serves `public/index.html` and the API on the same port, so no separate frontend command, frontend `.env`, build step, or CORS configuration is needed. Development mode restarts the server when files change. For normal mode use `npm start`.

The key is read only by the backend. `.env` is ignored by Git and deployment uploads. Never put the key in `public/` or commit it.

## How it works

1. The browser submits `{ "url": "https://example.com" }` to `/api/summarize` and shows a loading state.
2. The backend validates the URL and its DNS addresses, then fetches the HTML with a 15-second timeout.
3. It removes scripts, navigation, forms, hidden elements, and other page chrome, preferring the article or main content.
4. Up to 16,000 characters of text are sent to Groq as untrusted source material. The AI returns an overview and key takeaways.
5. The UI displays the summary, source link, source word count, and copy button. Long-page truncation and failures are shown explicitly.

## API

`POST /api/summarize`, with `Content-Type: application/json`:

```json
{ "url": "https://example.com" }
```

Example successful response:

```json
{
  "summary": "A short overview of the page.",
  "takeaways": ["A key point.", "Another useful fact."],
  "model": "openai/gpt-oss-20b",
  "title": "Example Domain",
  "url": "https://example.com/",
  "wordCount": 25,
  "truncated": false,
  "elapsedMs": 1234
}
```

Errors use `{ "error": "A readable explanation." }`, with HTTP 400 for invalid input, 422 for unreadable pages, 429 for throttling, and 502/503/504 for service failures. `GET /api/health` reports server health and whether a key is configured, without exposing it.

## Tests

```bash
npm run check
```

Uses Node's built-in test runner. Tests cover URL validation, private-address rejection, DNS checks, text extraction, truncation, AI response validation and failures, and the HTTP API. Automated tests mock Groq and do not consume API quota.

## Deploy to Vercel

1. Push the repository to GitHub and import it in Vercel, or run `npx vercel link` from the root.
2. Vercel detects the Express app in `server.js`. Use Node.js 22 or newer. Leave build and output-directory overrides empty.
3. In **Project Settings → Environment Variables**, add `GROQ_API_KEY` and optionally `GROQ_MODEL=openai/gpt-oss-20b` for Production. Add them to Preview too if you want preview deployments to summarize pages.
4. Deploy the project, or run `npx vercel --prod`.
5. Open the production URL and summarize a public article. `/api/health` should return `"configured": true`.

If you add or change environment variables after deploying, redeploy for the new values to take effect. `vercel.json` allows up to 60 seconds for the API function.

## Limits and implementation notes

- Basic HTML only: no browser rendering, paywall bypass, login sessions, PDFs, or bot-protection bypass. Some websites block automated requests.
- Only HTTP(S) on standard web ports is accepted. All DNS results must be public; the validated address is pinned to the connection to prevent DNS rebinding. Each redirect is checked again, with a maximum of four redirects.
- HTML is limited to 2 MB, and the AI receives the first 16,000 extracted characters. Source word count refers to the full extracted text.
- AI output is rendered as text, never HTML. Summaries can contain errors; consult the original source when accuracy matters.
- No database, accounts, or saved history. Extracted text is sent to Groq to generate the summary; review [Groq's data policies](https://console.groq.com/docs/your-data) before submitting sensitive URLs.
- The demo limits requests to 10 per minute per IP **per server instance**. Serverless instances do not share this memory; use a shared limiter or hosting firewall for a heavily used public service.
- Groq's [free-tier quotas](https://console.groq.com/docs/rate-limits) apply across the API key. Quota exhaustion displays a friendly retry message. The app does not upgrade plans or configure billing.

## Project structure

```text
public/             Frontend HTML, styles, and browser JavaScript
lib/scraper.js      URL safety, HTML fetching, and text extraction
lib/ai.js           Groq integration and structured response validation
lib/errors.js       User-facing API errors
server.js           Express app, routes, static serving, and middleware
test/app.test.js    Automated tests
.env.example        Template for your root .env file
vercel.json         Deployment configuration
```
