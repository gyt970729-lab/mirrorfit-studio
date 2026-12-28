"use strict";

/* MirrorFit Studio — front end.
   Talks only to our own server; the Clothsy API key never reaches the
   browser. One uploaded photo is reused across every garment. */

const CATALOGUE = [
  {
    asset: "garment-denim-jacket.png",
    title: "Cropped denim jacket",
    meta: "Mid-wash denim · sizes XS–XL",
    kind: "jacket",
    fit: {
      short: "will sit right at the waist — good with high-rise trousers",
      mid: "will crop just above the hip — the intended look",
      tall: "will read extra cropped — size up if you want it longer",
    },
  },
  {
    asset: "garment-knit-sweater.png",
    title: "Cream knit sweater",
    meta: "Chunky knit · relaxed fit",
    kind: "sweater",
    fit: {
      short: "will fall below the hip — a cosy, oversized read",
      mid: "will land at the hip — as designed",
      tall: "will sit at the waist — works tucked or untucked",
    },
  },
  {
    asset: "garment-summer-dress.png",
    title: "Terracotta floral dress",
    meta: "Midi length · adjustable straps",
    kind: "dress",
    fit: {
      short: "will fall to the ankle — check the hem if you prefer midi",
      mid: "will land mid-calf — the intended midi length",
      tall: "will sit above the calf — closer to a knee-length read",
    },
  },
  {
    asset: "garment-wide-trousers.png",
    title: "Black wide-leg trousers",
    meta: "High rise · floor-grazing leg",
    kind: "trousers",
    fit: {
      short: "will pool at the shoe — plan a hem or a heel",
      mid: "will just graze the floor — as designed",
      tall: "will break cleanly at the ankle — no pooling",
    },
  },
];

const state = {
  mode: "demo",
  person: null, // { kind: "upload", dataUri } | { kind: "asset", asset }
  personPreviewUrl: null,
  garment: null, // { kind: "catalogue", item } | { kind: "upload", dataUri, title }
  looks: [],
};

const $ = (id) => document.getElementById(id);
const els = {
  modeBadge: $("modeBadge"),
  personPreview: $("personPreview"),
  personEmpty: $("personEmpty"),
  personFile: $("personFile"),
  useDemoPerson: $("useDemoPerson"),
  demoPersonNote: $("demoPersonNote"),
  fitHeight: $("fitHeight"),
  fitSize: $("fitSize"),
  fitNote: $("fitNote"),
  rail: $("rail"),
  garmentFile: $("garmentFile"),
  garmentChoice: $("garmentChoice"),
  consent: $("consent"),
  tryonBtn: $("tryonBtn"),
  status: $("status"),
  compare: $("compare"),
  beforeImg: $("beforeImg"),
  afterImg: $("afterImg"),
  afterWrap: $("afterWrap"),
  compareRange: $("compareRange"),
  resultEmpty: $("resultEmpty"),
  resultFitNote: $("resultFitNote"),
  boardGrid: $("boardGrid"),
  boardEmpty: $("boardEmpty"),
};

/* ------------------------------------------------------------ catalogue */

function renderRail() {
  els.rail.innerHTML = "";
  for (const item of CATALOGUE) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "garment";
    btn.innerHTML = `<img src="assets/${item.asset}" alt="${item.title}">
      <div class="g-name">${item.title}</div><div class="g-meta">${item.meta}</div>`;
    btn.addEventListener("click", () => {
      state.garment = { kind: "catalogue", item };
      els.garmentChoice.textContent = `Selected: ${item.title}`;
      document.querySelectorAll(".garment").forEach((g) => g.classList.remove("selected"));
      btn.classList.add("selected");
      updateFitNote();
      updateReady();
    });
    els.rail.appendChild(btn);
  }
}

/* ------------------------------------------------------------ inputs */

function readFileAsDataUri(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function checkFile(file) {
  if (!file) return "No file chosen.";
  if (!/^image\/(png|jpeg)$/.test(file.type)) return "Please choose a JPEG or PNG image.";
  if (file.size > 4 * 1024 * 1024) return "That image is over 4 MB — please resize it (about 1600 px on the long side works well).";
  return null;
}

els.personFile.addEventListener("change", async () => {
  const file = els.personFile.files[0];
  const problem = checkFile(file);
  if (problem) return setStatus(problem, true);
  const dataUri = await readFileAsDataUri(file);
  state.person = { kind: "upload", dataUri };
  state.personPreviewUrl = dataUri;
  showPersonPreview(dataUri);
  els.demoPersonNote.hidden = true;
  setStatus("");
  updateReady();
});

els.useDemoPerson.addEventListener("click", () => {
  state.person = { kind: "asset", asset: "demo-person.png" };
  state.personPreviewUrl = "assets/demo-person.png";
  showPersonPreview(state.personPreviewUrl);
  els.demoPersonNote.hidden = false;
  setStatus("");
  updateReady();
});

function showPersonPreview(url) {
  els.personPreview.src = url;
  els.personPreview.hidden = false;
  els.personEmpty.hidden = true;
}

els.garmentFile.addEventListener("change", async () => {
  const file = els.garmentFile.files[0];
  const problem = checkFile(file);
  if (problem) return setStatus(problem, true);
  const dataUri = await readFileAsDataUri(file);
  state.garment = { kind: "upload", dataUri, title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ") || "Uploaded garment" };
  els.garmentChoice.textContent = `Selected: your uploaded garment (${file.name})`;
  document.querySelectorAll(".garment").forEach((g) => g.classList.remove("selected"));
  setStatus("");
  updateFitNote();
  updateReady();
});

els.consent.addEventListener("change", updateReady);
els.fitHeight.addEventListener("input", updateFitNote);
els.fitSize.addEventListener("change", updateFitNote);

function updateReady() {
  els.tryonBtn.disabled = !(state.person && state.garment && els.consent.checked);
}

/* ------------------------------------------------------------ fit note */

function fitBand() {
  const h = parseInt(els.fitHeight.value, 10);
  if (!h) return null;
  if (h < 160) return "short";
  if (h > 175) return "tall";
  return "mid";
}

function updateFitNote() {
  const band = fitBand();
  const g = state.garment;
  if (!band || !g || g.kind !== "catalogue") {
    if (!band) {
      els.fitNote.textContent = "Tell us your height and usual size and we'll flag how each piece is likely to fall on you.";
    }
    return;
  }
  const size = els.fitSize.value || "M";
  els.fitNote.textContent = `At ${els.fitHeight.value} cm in your usual size ${size}, the ${g.item.title.toLowerCase()} ${g.item.fit[band]}.`;
}

/* ------------------------------------------------------------ try-on */

function setStatus(text, isError) {
  els.status.textContent = text;
  els.status.classList.toggle("error", !!isError);
}

function payloadForTryon() {
  const body = { consent: true };
  if (state.person.kind === "upload") body.personDataUri = state.person.dataUri;
  else body.personAsset = state.person.asset;

  if (state.garment.kind === "catalogue") {
    body.garmentAsset = state.garment.item.asset;
    body.title = state.garment.item.title;
  } else {
    body.garmentDataUri = state.garment.dataUri;
    body.title = state.garment.title;
  }
  return body;
}

function garmentTitle() {
  return state.garment.kind === "catalogue" ? state.garment.item.title : state.garment.title;
}

async function pollTryon(id) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const r = await fetch(`/api/tryon/${encodeURIComponent(id)}`);
    const data = await r.json();
    if (data.status === "success") return data;
    if (data.status === "failed") {
      throw new Error(data.message || "That try-on did not finish. Your credit has been returned — try another photo.");
    }
    setStatus("The stylist is working… most try-ons are ready in under 30 seconds.");
    await new Promise((res) => setTimeout(res, 2500));
  }
  throw new Error("This is taking longer than usual — please try again.");
}

els.tryonBtn.addEventListener("click", async () => {
  els.tryonBtn.disabled = true;
  setStatus("Uploading your photo and the garment…");
  try {
    const r = await fetch("/api/tryon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadForTryon()),
    });
    const created = await r.json();
    if (!r.ok) throw new Error(created.error || "Could not start the try-on.");
    const done = await pollTryon(created.id);
    showResult(done.resultUrl);
    addToBoard(done.resultUrl, garmentTitle());
    setStatus(state.mode === "demo"
      ? "Demo result shown — connect a Clothsy API key for a real AI try-on."
      : "Done. Slide to compare, or pick another garment — your photo is already here.");
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    updateReady();
  }
});

function showResult(resultUrl) {
  els.beforeImg.src = state.personPreviewUrl;
  els.afterImg.src = resultUrl;
  els.compare.hidden = false;
  els.resultEmpty.hidden = true;
  els.afterWrap.style.clipPath = "inset(0 0 0 50%)";
  els.compareRange.value = 50;
  const band = fitBand();
  if (band && state.garment.kind === "catalogue") {
    els.resultFitNote.textContent = `Fit note: the ${state.garment.item.title.toLowerCase()} ${state.garment.item.fit[band]}. Check the retailer's size guide before ordering.`;
  } else {
    els.resultFitNote.textContent = "";
  }
}

els.compareRange.addEventListener("input", () => {
  els.afterWrap.style.clipPath = `inset(0 0 0 ${els.compareRange.value}%)`;
});

/* ------------------------------------------------------------ look board */

function addToBoard(resultUrl, title) {
  state.looks.unshift({ resultUrl, title, at: new Date() });
  els.boardEmpty.hidden = true;
  const card = document.createElement("div");
  card.className = "look";
  card.innerHTML = `<img src="${resultUrl}" alt="Try-on: ${title}">
    <div class="l-name">${title}</div>
    <div class="l-time">${state.looks[0].at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>`;
  els.boardGrid.prepend(card);
}

/* ------------------------------------------------------------ init */

(async function init() {
  renderRail();
  try {
    const r = await fetch("/api/config");
    const cfg = await r.json();
    state.mode = cfg.mode;
    els.modeBadge.textContent = cfg.mode === "live" ? "Live · Clothsy AI connected" : "Demo mode · add CLOTHSY_API_KEY for live try-ons";
    els.modeBadge.classList.add(cfg.mode === "live" ? "live" : "demo");
  } catch {
    els.modeBadge.textContent = "mode unknown";
  }
})();
