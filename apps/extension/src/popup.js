import { loadScans, removeScan, toScan } from "./library.js";
import { listenLinks, webUrl } from "./listen-links.js";
import { getSettings } from "./settings.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["idle", "listening", "matching", "done", "library"];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child != null && child !== ""));
  return node;
}

function link(text, href, className = "") {
  return el("a", { href, className, target: "_blank", rel: "noreferrer" }, text);
}

let scan = { phase: "idle" };
let level;
let clock;
let libraryOpen = false;

function trackActions(track) {
  const links = listenLinks(track);
  if (!links.length) return null;
  if (links.length === 1) return link("Open track ↗", links[0].url, "source-btn");
  return el("details", { className: "listen-on" },
    el("summary", { className: "source-btn" }, "Open track ▾"),
    el("ul", {}, ...links.map(({ name, url }) => el("li", {}, link(`${name} ↗`, url)))));
}

function resultCard(track, status) {
  const tile = el("div", { className: "tile", ariaHidden: "true" }, "◆");
  if (webUrl(track.coverUrl)) {
    const cover = el("img", { src: track.coverUrl, alt: "" });
    cover.addEventListener("error", () => cover.remove());
    tile.append(cover);
  }
  const release = [track.album, track.year].filter(Boolean).join(" · ");
  return el("article", { className: "card" }, tile, el("div", { className: "rowbody" },
    status && el("h2", { className: `match-status ${status}` }, status === "likely" ? "Likely match" : "Possible match"),
    el("div", { className: "t" }, track.title),
    track.artist && el("div", { className: "a" }, track.artist),
    release && el("div", { className: "a" }, release),
    trackActions(track),
    el("details", { className: "match-details" },
      el("summary", {}, "Match details"),
      el("p", {}, `${track.votes} aligned landmarks · ${Math.round(track.conf * 100)}% landmark overlap`))));
}

async function showResults() {
  const results = $("results");
  if (scan.error) {
    results.replaceChildren(el("p", { className: "err", role: "alert" }, scan.error));
    return;
  }
  const [top, ...others] = scan.candidates.map((candidate) => toScan(candidate, 0));
  if (!top) {
    const { server } = await getSettings();
    results.replaceChildren(el("p", { className: "status", role: "status" },
      "No reliable match. Try a clearer section, or ",
      link("add a reference track", `${server}/upload`), " if you know the remix."));
    return;
  }
  results.replaceChildren(...[
    resultCard(top, top.matchStatus),
    scan.saved === "saved" && el("p", { className: "status", role: "status" }, "Saved to Library."),
    scan.saved === "failed" && el("p", { className: "err", role: "status" }, "Could not save this scan."),
    others.length > 0 && el("details", { className: "others", open: top.matchStatus !== "likely" },
      el("summary", {}, `Other results (${others.length})`),
      ...others.map((other) => resultCard(other))),
  ].filter(Boolean));
}

async function showLibrary() {
  const scans = await loadScans();
  $("scans").replaceChildren(...(scans.length ? scans.map((saved) => {
    const remove = el("button", { type: "button", className: "text-btn", ariaLabel: `Remove ${saved.title} from Library` }, "Remove");
    remove.addEventListener("click", async () => {
      await removeScan(saved.ts);
      await showLibrary();
    });
    return el("div", { className: "saved" }, resultCard(saved),
      el("div", { className: "saved-meta" }, new Date(saved.ts).toLocaleString(), remove));
  }) : [el("p", { className: "status" }, "Nothing scanned yet.")]));
}

function tick() {
  const elapsed = scan.startedAt ? Math.max(0, Math.floor((Date.now() - scan.startedAt) / 1000)) : 0;
  $("elapsed").textContent = `${Math.min(elapsed, scan.seconds)} / ${scan.seconds}s`;
  $("level").style.width = `${(level ?? 0) * 100}%`;
  const signal = level === undefined ? "Checking the tab's sound…"
    : level === null ? "Sound level unavailable"
    : level > 0.05 ? "Sound detected"
    : "No sound yet. Press play in this tab.";
  if ($("signal").textContent !== signal) $("signal").textContent = signal;
}

function render() {
  const phase = scan.phase === "starting" ? "listening" : scan.phase;
  const view = libraryOpen ? "library" : phase;
  for (const name of VIEWS) $(name).hidden = name !== view;
  clearInterval(clock);
  if (phase === "listening") {
    tick();
    clock = setInterval(tick, 100);
  } else {
    level = undefined;
  }
  if (phase === "done") void showResults();
}

function setLibraryOpen(open) {
  libraryOpen = open;
  render();
  if (open) void showLibrary();
  (open ? $("close-library") : $("show-library")).focus();
}

$("listen").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.runtime.sendMessage({ type: "start", tabId: tab.id });
});
for (const button of document.querySelectorAll("[data-reset]")) {
  button.addEventListener("click", () => chrome.runtime.sendMessage({ type: "reset" }));
}
$("show-library").addEventListener("click", () => setLibraryOpen(true));
$("close-library").addEventListener("click", () => setLibraryOpen(false));
$("show-settings").addEventListener("click", async () => {
  await chrome.runtime.openOptionsPage();
  window.close();
});

const { seconds } = await getSettings();
for (const input of document.querySelectorAll("[name=seconds]")) {
  input.checked = Number(input.value) === seconds;
  input.addEventListener("change", () => chrome.storage.local.set({ seconds: Number(input.value) }));
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "level") level = message.level;
});
chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes.scan) return;
  scan = changes.scan.newValue ?? { phase: "idle" };
  render();
});
scan = (await chrome.storage.session.get("scan")).scan ?? scan;
if (scan.phase === "idle" || scan.phase === "done") await chrome.action.setBadgeText({ text: "" });
render();
