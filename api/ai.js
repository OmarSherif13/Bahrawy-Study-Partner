"use strict";
/**
 * Bahrawy AI endpoint (Vercel serverless function, Node, no dependencies).
 *
 * POST /api/ai   body: { messages:[{role,content}], tier:"quick"|"default"|"complex", images:[{mime,data}] }
 *   -> 200 { text }                       the answer
 *   -> 429 { error:"slow_down", message } per-IP rate limit
 *   -> 503 { error:"resting",  message }  every model failed ("Bahrawy is resting, try again in a minute.")
 * GET  /api/ai   -> { ok:true, gemini:bool, openrouter:bool, claude:bool }   (health check, never shows keys)
 *
 * Models are tried in order. Cheap tasks (quick / default): Gemini free tier, then Claude Haiku 5.5 (only if
 * ANTHROPIC_API_KEY is set), then OpenRouter free models. Hard tasks (complex: lecture structuring, mock exam,
 * gap analysis): Claude Sonnet 5.5 first when the key is set, then the same chain.
 * Keys come from the environment variables GEMINI_API_KEY, OPENROUTER_API_KEY and (optional) ANTHROPIC_API_KEY.
 */

const FRIENDLY = "Bahrawy is resting, try again in a minute.";
const SLOW = "Bahrawy needs a short breather, try again in a minute.";
const BAD = "Bahrawy could not read that request.";

const MAX_BODY_BYTES = 3500000;     // Vercel's own limit is 4.5 MB; stay under it
const MAX_PROMPT_CHARS = 60000;
const MAX_MESSAGES = 20;
const MAX_IMAGES = 3;
const MAX_IMAGE_B64 = 2000000;      // characters of base64 per image
const TOTAL_BUDGET_MS = 55000;      // the function is configured for 60 s in vercel.json
const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];
const TIERS = ["quick", "default", "complex"];

/* ---------------------------------------------------------------- config */
const list = (v, d) => (v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : d);

// Model names and free-tier limits change often (checked 27 Nov 2026). Every list can be
// overridden with an environment variable in Vercel, so the code never has to be edited.
function config() {
  const e = process.env;
  return {
    geminiKey: e.GEMINI_API_KEY || "",
    orKey: e.OPENROUTER_API_KEY || "",
    // Paid, optional. Checked 27 Nov 2026: Haiku 5.5 = $0.10 in / $0.50 out per million tokens (up to 100k-token prompts,
    // five times more above that), Sonnet 5.5 = $2 in / $10 out. CLAUDE_DISABLED=1 is the budget kill switch.
    claudeKey: e.CLAUDE_DISABLED === "1" ? "" : (e.ANTHROPIC_API_KEY || ""),
    claudeFast: e.CLAUDE_FAST_MODEL || "claude-haiku-5-5",
    claudeStrong: e.CLAUDE_STRONG_MODEL || "claude-sonnet-5-5",
    complexFirst: e.COMPLEX_PROVIDER === "gemini" ? "gemini" : "claude",
    gemini: {
      // Flash-Lite models: about 500 requests/day free, accept images. Used first for quick tasks.
      quick: list(e.GEMINI_MODELS_QUICK, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]),
      // Full Flash models are smarter but only about 20 requests/day free, so they come first
      // for the harder tasks and the lite models catch the overflow.
      default: list(e.GEMINI_MODELS_DEFAULT, ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]),
      complex: list(e.GEMINI_MODELS_COMPLEX, ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]),
    },
    // Gemini models confirmed on Google's pricing page to accept images
    geminiImage: list(e.GEMINI_IMAGE_MODELS, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]),
    or: list(e.OPENROUTER_MODELS, [
      "nvidia/nemotron-3.5-super-vl:free",
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "openrouter/free",
    ]),
    orImage: list(e.OPENROUTER_IMAGE_MODELS, [
      "nvidia/nemotron-3.5-super-vl:free",
      "inclusionai/ling-3.2-flash:free",
      "openrouter/free",
    ]),
    rlMax: Number(e.RATE_LIMIT_MAX) || 150,   // lecture processing makes many requests (scanned pages, structuring)
    rlWindow: Number(e.RATE_LIMIT_WINDOW_MS) || 600000,
    allowed: list(e.ALLOWED_ORIGINS, []),
    denyCollect: e.OPENROUTER_DENY_DATA_COLLECTION === "1",
  };
}

/* ----------------------------------------------- per-process state (best effort) */
// Serverless instances are recycled, so these maps only protect a warm instance.
const hits = new Map();      // ip -> { n, reset }
const cooldown = new Map();  // "provider/model" -> timestamp until which we skip it
function resetState() { hits.clear(); cooldown.clear(); }

function rateLimited(ip, cfg) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  let h = hits.get(ip);
  if (!h || h.reset <= now) { h = { n: 0, reset: now + cfg.rlWindow }; hits.set(ip, h); }
  h.n += 1;
  return h.n > cfg.rlMax;
}

function clientIp(req) {
  const xf = req.headers["x-forwarded-for"];
  if (xf) return String(xf).split(",")[0].trim();
  return String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "unknown");
}

/* ----------------------------------------------------------------- origin */
function allowedOrigins(req, cfg) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const out = new Set(cfg.allowed);
  if (host) {
    out.add("https://" + host);
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) out.add("http://" + host);
  }
  return out;
}

function setHeaders(res, origin, ok) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (ok && origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

/* ------------------------------------------------------- request validation */
function parseRequest(raw) {
  let b = raw;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { return null; } }
  if (!b || typeof b !== "object") return null;
  const msgs = b.messages;
  if (!Array.isArray(msgs) || msgs.length < 1 || msgs.length > MAX_MESSAGES) return null;
  let chars = 0;
  const messages = [];
  for (const m of msgs) {
    if (!m || typeof m.content !== "string" || !m.content.trim()) return null;
    chars += m.content.length;
    messages.push({ role: m.role === "assistant" ? "assistant" : "user", content: m.content });
  }
  if (chars > MAX_PROMPT_CHARS) return { tooBig: true };
  if (messages[messages.length - 1].role !== "user") return null;
  const tier = TIERS.includes(b.tier) ? b.tier : "default";
  const images = [];
  if (b.images !== undefined) {
    if (!Array.isArray(b.images) || b.images.length > MAX_IMAGES) return null;
    for (const im of b.images) {
      if (!im || !IMAGE_MIMES.includes(im.mime) || typeof im.data !== "string" || !/^[A-Za-z0-9+/=]+$/.test(im.data)) return null;
      if (im.data.length > MAX_IMAGE_B64) return { tooBig: true };
      images.push({ mime: im.mime, data: im.data });
    }
  }
  // optional output cap for short replies (the Stuck and Focus tutor); never trusted beyond 2048
  const maxTokens = Number.isInteger(b.maxTokens) ? Math.min(2048, Math.max(40, b.maxTokens)) : 0;
  return { messages, tier, images, maxTokens };
}

/* ----------------------------------------- structured-answer expectations */
// The app asks for JSON with "Return ONLY JSON..." / "Return ONLY a JSON array...".
function expectation(prompt) {
  if (!/Return ONLY (a )?JSON/i.test(prompt)) return null;
  if (prompt.includes('{"records":[')) return "struct";
  if (prompt.includes('{"items":[{"heading"')) return "walk";
  if (prompt.includes('{"asked":')) return "problem";
  if (prompt.includes('{"found":')) return "ask";
  if (prompt.includes('JSON array of objects: {"type"')) return "quiz";
  if (prompt.includes('"q":"","a":"","topic"')) return "cards";
  if (prompt.includes('"pieces"')) return "lesson";
  if (prompt.includes('"screen"')) return "note";
  if (prompt.includes('{"right":[')) return "recall";
  if (prompt.includes('"score":0 or 0.5 or 1')) return "grade";
  return "json";
}

function stripFences(t) {
  return String(t).replace(/```(?:json|JSON)?/g, "").trim();
}
function grab(t, open, close) {
  const s = stripFences(t);
  const i = s.indexOf(open), j = s.lastIndexOf(close);
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
}
const nonEmpty = (x) => typeof x === "string" && x.trim().length > 0;
function validQuestion(q) {
  if (!q || !nonEmpty(q.q)) return false;
  if (q.type === "mcq") return Array.isArray(q.options) && q.options.length === 4 && q.options.every(nonEmpty) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4;
  if (q.type === "short") return nonEmpty(q.answer);
  return false;
}

// Returns { ok, text } where text is the cleaned answer to send back.
function validate(kind, text) {
  if (kind === null) return nonEmpty(text) ? { ok: true, text: String(text).trim() } : { ok: false };
  if (kind === "quiz" || kind === "cards") {
    const arr = grab(text, "[", "]");
    if (!Array.isArray(arr) || !arr.length) return { ok: false };
    const good = arr.filter(kind === "quiz" ? validQuestion : (c) => c && nonEmpty(c.q) && nonEmpty(c.a));
    if (!good.length || good.length < arr.length * 0.5) return { ok: false };
    return { ok: true, text: JSON.stringify(good) };
  }
  const obj = grab(text, "{", "}");
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false };
  if (kind === "lesson") {
    if (!Array.isArray(obj.pieces) || !obj.pieces.length || !obj.pieces.every((p) => p && nonEmpty(p.text))) return { ok: false };
  } else if (kind === "struct") {
    const arr = (x) => (Array.isArray(x) ? x : []);
    const str = (x) => (typeof x === "string" ? x : x && typeof x === "object" ? Object.values(x).filter((v) => typeof v === "string").join(" ") : "");
    const recs = arr(obj.records).filter((r) => r && nonEmpty(String(r.id || ""))).map((r) => ({
      id: String(r.id), topic: str(r.topic),
      defs: arr(r.defs).map((d) => ({ t: str(d && d.t), d: str(d && d.d) })).filter((d) => d.t || d.d),
      points: arr(r.points).map(str).filter(Boolean),
      formulas: arr(r.formulas).map(str).filter(Boolean),
      examples: arr(r.examples).map(str).filter(Boolean),
      problems: arr(r.problems).map((p) => ({ q: str(p && p.q), solved: !!(p && p.solved), a: str(p && p.a) })).filter((p) => p.q),
      stress: arr(r.stress).map(str).filter(Boolean),
    }));
    if (!recs.length) return { ok: false };
    obj.records = recs;
  } else if (kind === "walk") {
    if (!Array.isArray(obj.items)) return { ok: false };
    obj.items = obj.items.filter((i) => i && nonEmpty(i.text)).map((i) => ({ heading: String(i.heading || ""), text: String(i.text), src: String(i.src || "") }));
    if (!obj.items.length) return { ok: false };
  } else if (kind === "problem") {
    if (!nonEmpty(obj.asked) || !Array.isArray(obj.steps)) return { ok: false };
    obj.steps = obj.steps.filter((s) => s && nonEmpty(s.do)).map((s) => ({ do: String(s.do), why: String(s.why || "") }));
    if (!obj.steps.length || !nonEmpty(obj.answer)) return { ok: false };
    obj.idea = String(obj.idea || ""); obj.src = String(obj.src || "");
  } else if (kind === "ask") {
    if (typeof obj.found !== "boolean") return { ok: false };
    obj.sources = Array.isArray(obj.sources) ? obj.sources.map(String).filter(Boolean) : [];
    obj.answer = String(obj.answer || "");
    if (obj.found && !obj.answer.trim()) return { ok: false };
  } else if (kind === "recall") {
    const list = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === "object") : []);
    obj.right = list(obj.right).filter((i) => nonEmpty(i.note));
    obj.off = list(obj.off).filter((i) => nonEmpty(i.fix) || nonEmpty(i.why));
    obj.missed = list(obj.missed).filter((i) => nonEmpty(i.point)).slice(0, 5);
    if (!obj.right.length && !obj.off.length && !obj.missed.length) return { ok: false };
  } else if (kind === "note") {
    if (!nonEmpty(obj.screen)) return { ok: false };
  } else if (kind === "grade") {
    const s = Number(obj.score);
    if (![0, 0.5, 1].includes(s)) return { ok: false };
    obj.score = s;
  }
  return { ok: true, text: JSON.stringify(obj) };
}

/* ------------------------------------------------------------ provider calls */
function classify(status, bodyText) {
  const b = String(bodyText || "").toLowerCase();
  if (status === 429 || /resource_exhausted|quota|rate.?limit/.test(b)) {
    return { kind: "rate", cool: /per ?day|daily|perday/.test(b) ? 30 * 60000 : 60000 };
  }
  if (status === 401 || status === 403) return { kind: "auth", cool: 5 * 60000 };
  if (status === 400 || status === 404) return { kind: "bad", cool: 10 * 60000 };
  if (status === 408 || status >= 500) return { kind: "server", cool: 20000 };
  return { kind: "other", cool: 20000 };
}

async function post(url, headers, body, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctl.signal });
    const text = await r.text();
    return { status: r.status, text };
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(cfg, model, req, timeoutMs, structured) {
  const last = req.messages.length - 1;
  const contents = req.messages.map((m, i) => {
    const parts = [];
    if (i === last) req.images.forEach((im) => parts.push({ inline_data: { mime_type: im.mime, data: im.data } }));
    parts.push({ text: m.content });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  const generationConfig = { temperature: structured ? 0.4 : 0.7, maxOutputTokens: structured ? 8192 : (req.maxTokens ? req.maxTokens + 512 : 2048) };   // +512: thinking models count their reasoning against this limit
  if (structured) generationConfig.responseMimeType = "application/json";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const r = await post(url, { "Content-Type": "application/json", "x-goog-api-key": cfg.geminiKey }, { contents, generationConfig }, timeoutMs);
  if (r.status !== 200) return Object.assign({ ok: false, status: r.status }, classify(r.status, r.text));
  let j;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, kind: "server", cool: 20000 }; }
  const cand = j.candidates && j.candidates[0];
  const parts = (cand && cand.content && cand.content.parts) || [];
  const text = parts.filter((p) => p && typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  if (!nonEmpty(text)) return { ok: false, kind: j.promptFeedback && j.promptFeedback.blockReason ? "safety" : "empty", cool: 0 };
  const um = j.usageMetadata || {};
  return { ok: true, text, usage: { in: um.promptTokenCount || 0, out: um.candidatesTokenCount || 0 } };
}

async function callOpenRouter(cfg, model, req, timeoutMs, structured, referer) {
  const last = req.messages.length - 1;
  const messages = req.messages.map((m, i) => {
    if (i === last && req.images.length) {
      return {
        role: m.role,
        content: [{ type: "text", text: m.content }].concat(
          req.images.map((im) => ({ type: "image_url", image_url: { url: "data:" + im.mime + ";base64," + im.data } }))
        ),
      };
    }
    return { role: m.role, content: m.content };
  });
  const body = { model, messages, max_tokens: structured ? 6000 : (req.maxTokens || 1500), temperature: structured ? 0.4 : 0.7 };
  if (cfg.denyCollect) body.provider = { data_collection: "deny" };
  const headers = { "Content-Type": "application/json", Authorization: "Bearer " + cfg.orKey, "X-Title": "Bahrawy" };
  if (referer) headers["HTTP-Referer"] = referer;
  const r = await post("https://openrouter.ai/api/v1/chat/completions", headers, body, timeoutMs);
  let j = null;
  try { j = JSON.parse(r.text); } catch (e) { /* not JSON */ }
  if (r.status !== 200) return Object.assign({ ok: false, status: r.status }, classify(r.status, r.text));
  if (j && j.error) {
    const code = Number(j.error.code) || 500;
    return Object.assign({ ok: false, status: code }, classify(code, JSON.stringify(j.error)));
  }
  const msg = j && j.choices && j.choices[0] && j.choices[0].message;
  let text = msg && msg.content;
  if (Array.isArray(text)) text = text.map((p) => (p && p.text) || "").join("");
  if (!nonEmpty(text)) return { ok: false, kind: "empty", cool: 0 };
  const u = (j && j.usage) || {};
  return { ok: true, text, usage: { in: u.prompt_tokens || 0, out: u.completion_tokens || 0 } };
}

async function callClaude(cfg, model, req, timeoutMs, structured) {
  const last = req.messages.length - 1;
  const messages = req.messages.map((m, i) => {
    if (i === last && req.images.length) {
      return {
        role: m.role,
        content: req.images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.mime, data: im.data } }))
          .concat([{ type: "text", text: m.content }]),
      };
    }
    return { role: m.role, content: m.content };
  });
  const body = { model, max_tokens: structured ? 8000 : (req.maxTokens || 2000), messages };
  const headers = { "Content-Type": "application/json", "x-api-key": cfg.claudeKey, "anthropic-version": "2023-06-01" };
  const r = await post("https://api.anthropic.com/v1/messages", headers, body, timeoutMs);
  if (r.status !== 200) {
    const c = classify(r.status === 529 ? 503 : r.status, r.text);
    return Object.assign({ ok: false, status: r.status }, c);
  }
  let j;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, kind: "server", cool: 20000 }; }
  const text = (Array.isArray(j.content) ? j.content : []).filter((p) => p && p.type === "text").map((p) => p.text || "").join("");
  if (!nonEmpty(text)) return { ok: false, kind: "empty", cool: 0 };
  const u = j.usage || {};
  return { ok: true, text, usage: { in: u.input_tokens || 0, out: u.output_tokens || 0 } };
}

/* ---------------------------------------------------------------- the chain */
function buildChain(cfg, tier, hasImages) {
  const chain = [];
  const seen = new Set();
  const add = (provider, model) => {
    const k = provider + "/" + model;
    if (!seen.has(k)) { seen.add(k); chain.push({ provider, model, key: k }); }
  };
  const addGemini = () => {
    if (!cfg.geminiKey) return;
    let ms = cfg.gemini[tier] || cfg.gemini.default;
    if (hasImages) { ms = ms.filter((m) => cfg.geminiImage.includes(m)); if (!ms.length) ms = cfg.geminiImage; }
    ms.forEach((m) => add("gemini", m));
  };
  // Hard tasks go to the stronger model first (if a Claude key exists). Everything else uses the free tier first.
  if (tier === "complex" && !hasImages && cfg.claudeKey && cfg.complexFirst === "claude") add("claude", cfg.claudeStrong);
  addGemini();
  if (cfg.claudeKey) add("claude", cfg.claudeFast);          // cheap, reliable safety net before the free OpenRouter hosts
  if (cfg.orKey) (hasImages ? cfg.orImage : cfg.or).forEach((m) => add("openrouter", m));
  return chain;
}

async function answer(cfg, req, referer) {
  const prompt = req.messages[req.messages.length - 1].content;
  const kind = expectation(prompt);
  const structured = kind !== null;
  const hasImages = req.images.length > 0;
  const long = ["quiz", "cards", "lesson", "recall", "struct", "walk", "problem", "ask"].includes(kind) || hasImages;
  const perAttempt = long ? (req.tier === "complex" ? 38000 : 25000) : req.tier === "quick" ? 8000 : 15000;
  const chain = buildChain(cfg, req.tier, hasImages);
  const end = Date.now() + TOTAL_BUDGET_MS;

  const attemptModel = async (c) => {
    // two tries on the same model only when the answer comes back malformed
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      const left = end - Date.now();
      if (left < 3000) return { stop: true };
      const timeout = Math.min(perAttempt, left);
      let r;
      const r0 = tryNo === 0 ? req : Object.assign({}, req, {
        messages: req.messages.slice(0, -1).concat([{ role: "user", content: prompt + "\n\nYour previous answer was not valid. Reply again with ONLY the valid JSON, no code fences and no commentary." }]),
      });
      try {
        r = c.provider === "gemini"
          ? await callGemini(cfg, c.model, r0, timeout, structured)
          : c.provider === "claude"
            ? await callClaude(cfg, c.model, r0, timeout, structured)
            : await callOpenRouter(cfg, c.model, r0, timeout, structured, referer);
      } catch (e) {
        r = { ok: false, kind: e && e.name === "AbortError" ? "timeout" : "network", cool: 20000 };
      }
      if (!r.ok) {
        if (r.cool) cooldown.set(c.key, Date.now() + r.cool);
        console.warn("[ai] " + c.key + " failed: " + r.kind + (r.status ? " " + r.status : ""));
        return { failed: true };
      }
      const v = validate(kind, r.text);
      if (v.ok) {
        const u = r.usage || { in: 0, out: 0 };
        console.log("[ai] ok " + c.key + " tier=" + req.tier + " in=" + u.in + " out=" + u.out);   // never logs content
        return { text: v.text, model: c.provider + ":" + c.model, usage: u };
      }
      console.warn("[ai] " + c.key + " returned an invalid " + (kind || "text") + " answer" + (tryNo === 0 ? ", retrying" : ""));
    }
    return { failed: true };
  };

  let attempted = 0;
  for (const c of chain) {
    if ((cooldown.get(c.key) || 0) > Date.now()) continue;   // recently rate-limited or broken
    attempted++;
    const out = await attemptModel(c);
    if (out.text) return out;
    if (out.stop) break;
  }
  if (!attempted) {
    // everything is cooling down: give the first model of each provider one more chance
    const firsts = [];
    ["gemini", "claude", "openrouter"].forEach((p) => { const f = chain.find((c) => c.provider === p); if (f) firsts.push(f); });
    for (const c of firsts) {
      const out = await attemptModel(c);
      if (out.text) return out;
      if (out.stop) break;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ handler */
async function handler(req, res) {
  const cfg = config();
  const origin = req.headers.origin ? String(req.headers.origin) : "";
  const allowed = allowedOrigins(req, cfg);
  const originOk = origin && allowed.has(origin);
  setHeaders(res, origin, originOk);

  if (req.method === "OPTIONS") {
    res.statusCode = originOk ? 204 : 403;
    return res.end();
  }
  if (req.method === "GET") {
    return send(res, 200, { ok: true, gemini: !!cfg.geminiKey, openrouter: !!cfg.orKey, claude: !!cfg.claudeKey });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method", message: BAD });

  // Only pages served from this site may call the endpoint (browsers always send Origin on POST).
  if (!originOk) return send(res, 403, { error: "forbidden", message: BAD });

  if (rateLimited(clientIp(req), cfg)) {
    res.setHeader("Retry-After", "60");
    return send(res, 429, { error: "slow_down", message: SLOW });
  }

  const len = Number(req.headers["content-length"] || 0);
  if (len > MAX_BODY_BYTES) return send(res, 413, { error: "too_big", message: BAD });

  const parsed = parseRequest(req.body);
  if (!parsed) return send(res, 400, { error: "bad_request", message: BAD });
  if (parsed.tooBig) return send(res, 413, { error: "too_big", message: BAD });

  if (!cfg.geminiKey && !cfg.orKey && !cfg.claudeKey) {
    console.error("[ai] no API keys configured (GEMINI_API_KEY / OPENROUTER_API_KEY / ANTHROPIC_API_KEY)");
    return send(res, 503, { error: "resting", message: FRIENDLY });
  }

  let out = null;
  try { out = await answer(cfg, parsed, origin); }
  catch (e) { console.error("[ai] unexpected error: " + (e && e.name)); }

  if (!out || !out.text) return send(res, 503, { error: "resting", message: FRIENDLY });
  return send(res, 200, { text: out.text, model: out.model, usage: out.usage });   // model + token counts feed the team's hidden usage counter
}

module.exports = handler;
module.exports._test = { resetState, validate, expectation, parseRequest, buildChain, config };
