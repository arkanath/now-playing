"use strict";

const API = "https://ws.audioscrobbler.com/2.0/";
const NO_COVER = "2a96cbd8b46e442fc41c2b86b821562f"; // Last.fm's grey-star "no cover" image
const POLL_MS = 6000;
const IDLE_MS = 2 * 60 * 1000;
const BRIGHT_MS = 15000; // how long the text stays at full brightness after a track change
const DRIFT_MS = 45000;
const DRIFT_X = 14; // the stage moves a lot sideways but barely up or down, so the cover stays vertically centered
const DRIFT_Y = 4;
const TEXT_DRIFT_X = 20; // the text wanders on its own, a little more vertically since its lines are what burn in
const TEXT_DRIFT_Y = 16;
const FATAL_ERRORS = [6, 10, 26]; // user not found, invalid API key, suspended API key

const $ = (id) => document.getElementById(id);
const body = document.body;
const demo = new URLSearchParams(location.search).has("demo");

function load(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } }
function save(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } }

let pollTimer = null;
let idleTimer = null;
let titleTimer = null;
let hintTimer = null;
let noteTimer = null;
let wakeLock = null;
let trackId = "";
let artKey = null;
let artToken = 0;

/* ---------- Last.fm ---------- */

async function poll() {
  if (demo) { handleTrack(demoTrack()); return; }
  const user = load("lastfm_user");
  const key = load("lastfm_key");
  if (!user || !key) { showSetup(); return; }
  try {
    const url = `${API}?method=user.getrecenttracks&format=json&limit=1`
      + `&user=${encodeURIComponent(user)}&api_key=${encodeURIComponent(key)}`;
    const data = await (await fetch(url, { cache: "no-store" })).json();
    if (data.error) {
      if (FATAL_ERRORS.includes(data.error)) showSetup(data.message);
      return;
    }
    handleTrack([].concat(data.recenttracks && data.recenttracks.track || [])[0]);
  } catch { /* network hiccup: keep the current screen and retry */ }
}

async function loop() {
  clearTimeout(pollTimer);
  if (!$("setup").hidden) return;
  if (document.visibilityState === "visible") await poll();
  if (!$("setup").hidden) return;
  pollTimer = setTimeout(loop, POLL_MS);
}

/* Original-size JPEG first (sharper on the phone), then the API's own 300x300 as a fallback. */
function coverUrls(t) {
  const imgs = (t.image || []).map((i) => i["#text"]).filter(Boolean);
  const best = imgs[imgs.length - 1];
  if (!best) return [];
  const m = best.match(/^(https:\/\/[^/]+\/i\/u\/)(?:[^/]+\/)?([0-9a-f]{32})\.\w+$/);
  if (!m) return [best];
  if (m[2] === NO_COVER) return [];
  return [`${m[1]}${m[2]}.jpg`, best];
}

function handleTrack(t) {
  const playing = !!(t && t["@attr"] && t["@attr"].nowplaying === "true");
  if (!playing) {
    if (!idleTimer) idleTimer = setTimeout(() => body.classList.add("idle"), IDLE_MS);
    return;
  }
  clearTimeout(idleTimer);
  idleTimer = null;
  const wasIdle = body.classList.contains("idle");
  body.classList.remove("idle");

  const title = t.name || "";
  const artist = (t.artist && t.artist["#text"]) || "";
  const album = (t.album && t.album["#text"]) || "";
  const id = [artist, title, album].join("|");
  if (id === trackId) { if (wasIdle) flashTitle(); return; }
  trackId = id;

  $("title").textContent = title;
  $("artist").textContent = artist;
  $("album").textContent = album;
  flashTitle();

  const urls = coverUrls(t);
  const key = urls[0] || "";
  if (key !== artKey) { artKey = key; loadArt(urls, ++artToken); }
}

/* ---------- Cover art ---------- */

function loadArt(urls, token) {
  const [first, ...rest] = urls;
  if (!first) { applyArt(""); return; }
  const probe = new Image();
  probe.onload = () => { if (token === artToken) applyArt(first); };
  probe.onerror = () => { if (token === artToken) loadArt(rest, token); };
  probe.src = first;
}

function applyArt(url) {
  const art = $("art");
  body.classList.toggle("noart", !url);
  if (!url) return;
  const swap = () => { art.src = url; $("bg").src = url; art.style.opacity = ""; };
  if (!art.getAttribute("src")) { swap(); return; }
  art.style.opacity = "0";
  setTimeout(swap, 400);
}

function flashTitle() {
  $("meta").classList.add("show");
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => $("meta").classList.remove("show"), BRIGHT_MS);
}

/* ---------- Burn-in care ---------- */

function drift() {
  const r = (px) => Math.round((Math.random() * 2 - 1) * px) + "px";
  const s = $("stage").style;
  s.setProperty("--dx", r(DRIFT_X));
  s.setProperty("--dy", r(DRIFT_Y));
  s.setProperty("--mx", r(TEXT_DRIFT_X));
  s.setProperty("--my", r(TEXT_DRIFT_Y));
}

function updateNight() {
  const h = new Date().getHours();
  body.classList.toggle("night", h >= 22 || h < 7);
}

/* ---------- Screen on, fullscreen, settings ---------- */

async function keepAwake() {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch { wakeLock = null; }
}

function showSetup(message) {
  clearTimeout(pollTimer);
  $("setup").hidden = false;
  $("settings").hidden = true;
  $("err").textContent = message || "";
  if (!$("user").value) $("user").value = load("lastfm_user");
}

function note(message) {
  $("note").textContent = message;
  $("note").hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { $("note").hidden = true; }, 8000);
}

function goFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement) return;
  if (!root.requestFullscreen) { note("This browser has no fullscreen mode."); return; }
  root.requestFullscreen().catch((err) => note(`Fullscreen was refused (${(err && err.name) || err}).`));
}

document.addEventListener("click", (e) => {
  if (!$("setup").hidden || e.target.closest("#settings")) return;
  goFullscreen();
  keepAwake();
  $("settings").hidden = false;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { $("settings").hidden = true; }, 4000);
});

$("settings").addEventListener("click", () => showSetup());

$("setup").addEventListener("submit", (e) => {
  e.preventDefault();
  const user = $("user").value.trim();
  const key = $("key").value.trim();
  if (!user || !/^[0-9a-f]{32}$/i.test(key)) {
    $("err").textContent = "Enter your Last.fm username and the 32-character API key.";
    return;
  }
  save("lastfm_user", user);
  save("lastfm_key", key);
  $("key").value = "";
  trackId = "";
  artKey = null;
  $("setup").hidden = true;
  loop();
});

/* ---------- ?demo: a fake track so the design can be previewed without Last.fm ---------- */

function demoTrack() {
  const c = document.createElement("canvas");
  c.width = c.height = 600;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 600, 600);
  grad.addColorStop(0, "#ff7a59");
  grad.addColorStop(1, "#4b2bd1");
  g.fillStyle = grad;
  g.fillRect(0, 0, 600, 600);
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.beginPath(); g.arc(300, 300, 150, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1b1340";
  g.beginPath(); g.arc(300, 300, 40, 0, Math.PI * 2); g.fill();
  return {
    name: "Golden Hour",
    artist: { "#text": "Sample Artist" },
    album: { "#text": "Demo" },
    image: [{ size: "extralarge", "#text": c.toDataURL("image/png") }],
    "@attr": { nowplaying: "true" },
  };
}

/* ---------- Start ---------- */

if ("serviceWorker" in navigator && !demo) navigator.serviceWorker.register("sw.js").catch(() => {});
updateNight();
setInterval(updateNight, 60000);
drift();
setInterval(drift, DRIFT_MS);
keepAwake();
document.addEventListener("visibilitychange", () => {
  keepAwake();
  if (document.visibilityState === "visible") loop();
});
if (demo || (load("lastfm_user") && load("lastfm_key"))) loop(); else showSetup();
