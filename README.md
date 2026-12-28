# MirrorFit Studio

One photo, whole rail — a virtual try-on storefront for independent sellers,
built on the Clothsy AI try-on API for HackTheFashion Global'26
(Try-On Commerce track).

Upload one photo of yourself, pick garments from the rail, and see each one
on you before it ships. Your photo is uploaded once and reused across
garments; completed try-ons collect on a look board, with a before/after
slider on every result.

## Run locally

```bash
node server.js            # http://localhost:4173
```

No dependencies (Node >= 18, standard library only).

- **Demo mode** (no key): the full UX works end to end; try-on results are
  clearly labelled placeholders, never passed off as real AI output.
- **Live mode**: set the Clothsy API key and the server proxies real
  try-ons (person image uploaded once and cached by content hash, garment
  uploaded per item, async create + poll):

```bash
CLOTHSY_API_KEY=<your-key> node server.js
```

The key is read from the environment only and never reaches browser code.

## Deploy

`render.yaml` is included (Render free tier). Set `CLOTHSY_API_KEY` as an
environment variable in the host dashboard.

## Layout

- `server.js` — zero-dependency Node server + Clothsy API proxy
- `public/` — single-page frontend (`index.html`, `styles.css`, `app.js`)
- `tools/gen_assets.py` — regenerates the placeholder demo assets
