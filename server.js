#!/usr/bin/env node
/**
 * MirrorFit Studio — server
 *
 * A small zero-dependency Node server that:
 *  - serves the single-page storefront in ./public
 *  - proxies the Clothsy AI try-on API from the server side, so the API
 *    key never reaches the browser (per Clothsy docs: server only)
 *  - caches the shopper-photo upload by content hash, so one photo can
 *    be reused for many garments within the id's 24 h lifetime
 *  - falls back to a clearly-labelled DEMO mode when CLOTHSY_API_KEY is
 *    not set, so the whole UX can be tried and screenshotted offline
 *
 * Clothsy API contract (verified 2026-12-10 against
 * https://clothsyai.fabricvton.com/docs/api):
 *  - POST /api/v1/images        multipart field "file" -> 201 { id: "img_...", expiresAt }
 *  - POST /api/v1/tryons        JSON { personImageId|personImageUrl,
 *                               garmentImageId|garmentImageUrl, title?, consent: true }
 *                               headers: Authorization: Bearer <key>,
 *                               Idempotency-Key (required) -> 202 { id, status, pollUrl }
 *  - GET  /api/v1/tryons/{id}   -> { id, status: pending|success|failed, resultUrl, message? }
 *  - 1 credit per finished try-on; failures are refunded automatically.
 */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// Minimal .env loader for local runs (real environment variables win).
// The .env file is git-ignored; hosted deployments inject CLOTHSY_API_KEY
// through the platform's environment settings instead.
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split("\n")) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { /* no .env file: demo mode or platform-injected env */ }

const PORT = process.env.PORT || 4173;
const API_BASE = "https://api.clothsyai.fabricvton.com/api/v1";
const API_KEY = process.env.CLOTHSY_API_KEY || "";
const MODE = API_KEY ? "live" : "demo";
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY = 14 * 1024 * 1024; // two images, base64-inflated

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** "data:image/png;base64,...." -> { buffer, contentType } */
function parseDataUri(uri) {
  const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/.exec(uri || "");
  if (!m) return null;
  return { buffer: Buffer.from(m[2], "base64"), contentType: m[1] };
}

function loadAsset(name) {
  // Only allow the bundled demo assets, never arbitrary paths.
  const safe = path.basename(name || "");
  const file = path.join(PUBLIC_DIR, "assets", safe);
  if (!fs.existsSync(file)) return null;
  return { buffer: fs.readFileSync(file), contentType: "image/png", dataUri: null, file };
}

/** Resolve an image supplied as data URI or bundled asset name. */
function resolveImage({ dataUri, asset }) {
  if (dataUri) {
    const parsed = parseDataUri(dataUri);
    if (!parsed) return null;
    return { ...parsed, dataUri };
  }
  if (asset) {
    const a = loadAsset(asset);
    if (!a) return null;
    return { ...a, dataUri: "data:image/png;base64," + a.buffer.toString("base64") };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Clothsy API (live mode)                                             */
/* ------------------------------------------------------------------ */

const personUploadCache = new Map(); // sha256 -> { id, expiresAt }

async function clothsyUpload(buffer, contentType) {
  const form = new FormData();
  const ext = contentType === "image/png" ? "png" : "jpg";
  form.append("file", new Blob([buffer], { type: contentType }), `image.${ext}`);
  const r = await fetch(`${API_BASE}/images`, {
    method: "POST",
    headers: { Authorization: `Bearer ${API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(data.code || `UPLOAD_HTTP_${r.status}`);
    err.payload = data;
    throw err;
  }
  return data; // { id, expiresAt }
}

async function clothsyUploadPersonCached(buffer, contentType) {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const hit = personUploadCache.get(hash);
  if (hit && new Date(hit.expiresAt).getTime() - Date.now() > 60_000) return hit.id;
  const up = await clothsyUpload(buffer, contentType);
  personUploadCache.set(hash, up);
  return up.id;
}

async function clothsyCreateTryon({ person, garment, garmentUrl, title }) {
  const body = { consent: true };
  if (title) body.title = String(title).slice(0, 120);

  body.personImageId = await clothsyUploadPersonCached(person.buffer, person.contentType);

  if (garment) {
    const up = await clothsyUpload(garment.buffer, garment.contentType);
    body.garmentImageId = up.id;
  } else {
    body.garmentImageUrl = garmentUrl;
  }

  const r = await fetch(`${API_BASE}/tryons`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 202) {
    const err = new Error(data.code || `TRYON_HTTP_${r.status}`);
    err.payload = data;
    throw err;
  }
  return data; // { id, status: "pending", pollUrl }
}

async function clothsyGetTryon(id) {
  const r = await fetch(`${API_BASE}/tryons/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${API_KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(data.code || `POLL_HTTP_${r.status}`);
    err.payload = data;
    throw err;
  }
  return data;
}

/* ------------------------------------------------------------------ */
/* Demo mode (no API key): full UX with a labelled mock result         */
/* ------------------------------------------------------------------ */

const demoJobs = new Map(); // id -> { createdAt, personDataUri, garmentDataUri, garmentUrl, title }

function demoCreate({ person, garment, garmentUrl, title }) {
  const id = "demo_" + crypto.randomUUID();
  demoJobs.set(id, {
    createdAt: Date.now(),
    personDataUri: person.dataUri,
    garmentDataUri: garment ? garment.dataUri : null,
    garmentUrl: garmentUrl || null,
    title: title || "Garment",
  });
  return { id, status: "pending" };
}

function demoStatus(id) {
  const job = demoJobs.get(id);
  if (!job) return null;
  const elapsed = Date.now() - job.createdAt;
  if (elapsed < 5000) return { id, status: "pending", resultUrl: null };
  return { id, status: "success", resultUrl: `/api/mock-result/${id}` };
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function demoResultSvg(id) {
  const job = demoJobs.get(id);
  if (!job) return null;
  const garmentRef = job.garmentDataUri || job.garmentUrl || "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="1024" viewBox="0 0 768 1024">
  <rect width="768" height="1024" fill="#efe9df"/>
  <image href="${job.personDataUri}" x="0" y="0" width="768" height="1024" preserveAspectRatio="xMidYMid slice"/>
  <rect x="468" y="664" width="264" height="264" rx="18" fill="#ffffff" opacity="0.92"/>
  <image href="${garmentRef}" x="484" y="680" width="232" height="232" preserveAspectRatio="xMidYMid meet"/>
  <rect x="0" y="0" width="768" height="64" fill="#2b2b30"/>
  <text x="384" y="41" font-family="sans-serif" font-size="24" fill="#ffffff" text-anchor="middle">DEMO PREVIEW — not a real try-on</text>
  <rect x="24" y="936" width="720" height="56" rx="12" fill="#2b2b30" opacity="0.88"/>
  <text x="384" y="972" font-family="sans-serif" font-size="24" fill="#ffffff" text-anchor="middle">${esc(job.title)} · set CLOTHSY_API_KEY for the real AI result</text>
</svg>`;
}

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

async function handleTryonCreate(req, res) {
  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch {
    return sendJson(res, 400, { error: "Invalid request body", code: "BAD_JSON" });
  }

  if (payload.consent !== true) {
    return sendJson(res, 403, {
      error: "Consent is required: the person in the photo must be an adult who agreed to the try-on.",
      code: "CONSENT_REQUIRED",
    });
  }

  const person = resolveImage({ dataUri: payload.personDataUri, asset: payload.personAsset });
  if (!person) return sendJson(res, 400, { error: "A person photo is required (JPEG or PNG).", code: "PERSON_REQUIRED" });
  if (person.buffer.length > 4 * 1024 * 1024) {
    return sendJson(res, 413, { error: "Person photo is larger than 4 MB.", code: "IMAGE_TOO_LARGE" });
  }

  const garment = payload.garmentUrl
    ? null
    : resolveImage({ dataUri: payload.garmentDataUri, asset: payload.garmentAsset });
  if (!garment && !payload.garmentUrl) {
    return sendJson(res, 400, { error: "A garment image is required.", code: "GARMENT_REQUIRED" });
  }
  if (garment && garment.buffer.length > 4 * 1024 * 1024) {
    return sendJson(res, 413, { error: "Garment image is larger than 4 MB.", code: "IMAGE_TOO_LARGE" });
  }
  if (payload.garmentUrl && !/^https:\/\//.test(payload.garmentUrl)) {
    return sendJson(res, 400, { error: "Garment URL must be HTTPS.", code: "INVALID_IMAGE_URL" });
  }

  try {
    if (MODE === "live") {
      const created = await clothsyCreateTryon({
        person,
        garment,
        garmentUrl: payload.garmentUrl,
        title: payload.title,
      });
      return sendJson(res, 202, { id: created.id, status: created.status || "pending", mode: MODE });
    }
    const created = demoCreate({ person, garment, garmentUrl: payload.garmentUrl, title: payload.title });
    return sendJson(res, 202, { ...created, mode: MODE });
  } catch (err) {
    const timedOut = err && (err.name === "AbortError" || /aborted|timeout/i.test(err.message || ""));
    return sendJson(res, 502, {
      error: timedOut
        ? "The try-on service took too long to respond — please try again."
        : "The try-on service could not start this try-on.",
      code: timedOut ? "UPSTREAM_TIMEOUT" : err.message || "START_FAILED",
      detail: err.payload || undefined,
    });
  }
}

async function handleTryonStatus(res, id) {
  try {
    if (MODE === "live") {
      const data = await clothsyGetTryon(id);
      return sendJson(res, 200, { id: data.id, status: data.status, resultUrl: data.resultUrl, message: data.message, mode: MODE });
    }
    const data = demoStatus(id);
    if (!data) return sendJson(res, 404, { error: "Unknown try-on", code: "NOT_FOUND" });
    return sendJson(res, 200, { ...data, mode: MODE });
  } catch (err) {
    return sendJson(res, 502, { error: "Could not read the try-on status.", code: err.message || "POLL_FAILED" });
  }
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (urlPath === "/") urlPath = "/index.html";
  const file = path.join(PUBLIC_DIR, urlPath);
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://x");
  try {
    if (req.method === "GET" && pathname === "/api/config") {
      return sendJson(res, 200, { mode: MODE });
    }
    if (req.method === "POST" && pathname === "/api/tryon") {
      return await handleTryonCreate(req, res);
    }
    const statusMatch = /^\/api\/tryon\/([A-Za-z0-9_-]+)$/.exec(pathname);
    if (req.method === "GET" && statusMatch) {
      return await handleTryonStatus(res, statusMatch[1]);
    }
    const mockMatch = /^\/api\/mock-result\/([A-Za-z0-9_-]+)$/.exec(pathname);
    if (req.method === "GET" && mockMatch) {
      const svg = demoResultSvg(mockMatch[1]);
      if (!svg) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not found");
      }
      res.writeHead(200, { "Content-Type": "image/svg+xml" });
      return res.end(svg);
    }
    if (req.method === "GET") return serveStatic(req, res);
    res.writeHead(405, { "Content-Type": "text/plain" });
    res.end("Method not allowed");
  } catch (err) {
    sendJson(res, 500, { error: "Internal error", code: "INTERNAL_ERROR" });
  }
});

server.listen(PORT, () => {
  console.log(`MirrorFit Studio listening on http://localhost:${PORT} (mode: ${MODE})`);
});
