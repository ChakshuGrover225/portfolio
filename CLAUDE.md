# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Chakshu Grover's personal portfolio: a single-page static site (`index.html`, `style.css`, `script.js`, images in `resource/`). There is no build step, package manager, linter or test suite.

- **Deploy:** pushing to `main` runs `.github/workflows/static.yml`, which uploads the **entire repo** (`path: '.'`) to GitHub Pages at https://chakshugrover225.github.io/portfolio/. Every file committed here becomes public, which is why `.gitignore` excludes the `resume` file at the root (it includes a phone number).
- **Local preview:** `python -m http.server 8765` from the repo root, then open http://localhost:8765. Use port 8765 because it's the only local origin the chat backend accepts.

## Architecture

### Page and progressive enhancement
- An inline `<script>` in `<head>` adds the `js` class to `<html>` and sets `data-theme` before first paint, using `localStorage.theme` or `prefers-color-scheme`. CSS hides JS-only controls under `html:not(.js)` and applies the reveal animation only under `.js [data-reveal]`, so the page still works without JS.
- `script.js` is one IIFE: theme toggle, mobile nav, header scroll state, active-section highlighting, reveal-on-scroll, and `setupChat()`.
- Active nav highlighting finds sections by each `.nav-links a` `href`. A new nav entry needs a matching section `id`.
- `[data-reveal]` elements get `.is-visible` from an IntersectionObserver. Children of `[data-reveal-group]` are tagged automatically with a staggered `--d` delay. With `prefers-reduced-motion`, everything is shown immediately.

### CSS
- `style.css` runs in this order: tokens → base → components → numbered page sections (`01 · Lifecycle` … `04 · Ask Me`, matching the `section-index` labels in `index.html`) → motion/print.
- Dark-mode token values appear **twice**: in `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and in `:root[data-theme="dark"]`. Change both when editing colors.

### "Ask Me" chat (two backends)
The frontend is `setupChat()` in `script.js`. In `ask()`, it picks a backend:
1. **Direct to Groq (current, testing only):** used when `groqApiKey` is set in `chat-config.js`. `askGroq()` calls `https://api.groq.com/openai/v1/chat/completions` from the browser. Groq allows CORS. The key and the `systemPrompt` (rules plus `RESUME`) live in `chat-config.js`, which loads before `script.js`. **The key is public to every visitor once pushed.** The in-repo resume deliberately leaves out the phone number.
2. **Cloudflare Worker (the private setup):** used when there's no key and `data-endpoint` on `.chat` in `index.html` is set. `askWorker()` POSTs `{ question, history: [{question, answer}, …] }` and gets back `{ answer }`, or `{ error }` with a non-2xx status. The worker is in the **sibling folder `../ask-worker/`**, outside this repo on purpose because its resume copy includes the phone number. Its key is a Wrangler secret (`GROQ_API_KEY`), and the model is `GROQ_MODEL` in `../ask-worker/wrangler.toml`.

With neither configured, the chat shows a "not connected" message.

- `askGroq()` builds the same messages as the worker: system prompt, then the last `MAX_TURNS = 5` Q&A pairs, then the question. It uses `max_tokens: 1000` because `openai/gpt-oss-120b` reasons first and that counts toward the limit. Groq retired `llama-3.3-70b-versatile`, which the worker still defaults to. The system prompt and resume now exist in both `chat-config.js` and `../ask-worker/worker.js`; keep them in sync. `MAX_TURNS` and `MAX_QUESTION_CHARS = 500` are also defined on both sides.
- `renderAnswer()` in `script.js` builds DOM without `innerHTML` and supports only paragraphs, `- ` / numbered bullets, `**bold**`, emails and http(s) links. The system prompt tells the model to answer in exactly that format, so change them together.
- Worker allowlist: `ALLOWED_ORIGINS` in `worker.js` (the Pages origin plus localhost/127.0.0.1:8765). Add any custom domain there.

Worker commands (run in `../ask-worker/`):
```sh
npx wrangler deploy                    # deploy; prints the *.workers.dev URL for data-endpoint
npx wrangler secret put GROQ_API_KEY   # set or rotate the Groq key
npx wrangler tail                      # live logs
```
When resume content changes, update `index.html`, `RESUME` in `chat-config.js`, and `RESUME` in `../ask-worker/worker.js` (then redeploy the worker).
