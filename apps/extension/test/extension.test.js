import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build, serverConfig } from "../build.mjs";
import { loadScans, removeScan, saveTopResult } from "../src/library.js";
import { listenLinks } from "../src/listen-links.js";
import { getSettings, serverOrigin, serverPattern } from "../src/settings.js";

// Build into a temporary folder so tests never replace a build in dist/.
const folder = await mkdtemp(join(tmpdir(), "cutdeep-extension-"));
after(() => rm(folder, { recursive: true }));
const local = pathToFileURL(`${folder}/local/`);
const deployed = pathToFileURL(`${folder}/deployed/`);
await build({ dist: local });
await build({ dist: deployed, address: "https://cutdeep.example/" });
const { clipFromUrl, clipStart, wav } = await import(new URL("firefox/remote-clip.js", local));
const manifest = async (dist, platform) => JSON.parse(await readFile(new URL(`${platform}/manifest.json`, dist), "utf8"));

let stored;
beforeEach(() => {
  stored = {};
  globalThis.chrome = { storage: { local: {
    get: async (keys) => Object.fromEntries([keys].flat().filter((key) => key in stored).map((key) => [key, stored[key]])),
    set: async (values) => { Object.assign(stored, values); },
  } } };
});

const candidate = { title: "Remix", artist: "DJ", confidence: 0.4, votes: 80, source_url: "" };

test("server addresses are reduced to an http origin", () => {
  assert.equal(serverOrigin(" localhost:3000/library "), "http://localhost:3000");
  assert.equal(serverOrigin("https://cutdeep.example/upload?x=1"), "https://cutdeep.example");
  assert.equal(serverOrigin("ftp://cutdeep.example"), null);
  assert.equal(serverOrigin(""), null);
  assert.equal(serverPattern("http://localhost:3000"), "http://localhost/*");
});

test("invalid saved settings fall back to the defaults", async () => {
  stored = { server: "javascript:alert(1)", seconds: 900 };
  assert.deepEqual(await getSettings(), { server: "http://localhost:3000", seconds: 10 });
});

test("only results above the web app's overlap threshold are saved", async () => {
  assert.equal(await saveTopResult([], 1), false);
  assert.equal(await saveTopResult([{ ...candidate, confidence: 0.1 }], 1), false);
  assert.equal(await saveTopResult([candidate], 2), true);
  assert.equal(await saveTopResult([{ ...candidate, title: "Newer" }], 3), true);
  assert.deepEqual((await loadScans()).map((scan) => scan.title), ["Newer", "Remix"]);
  assert.deepEqual((await removeScan(3)).map((scan) => scan.title), ["Remix"]);
});

test("track links open the source, or search services for a streaming source", () => {
  const track = { artist: "DJ", title: "Remix & Edit" };
  assert.deepEqual(listenLinks({ ...track, sourceUrl: "https://soundcloud.com/dj/remix" }),
    [{ name: "Open track", url: "https://soundcloud.com/dj/remix" }]);
  const searches = listenLinks({ ...track, sourceUrl: "https://youtu.be/abcdefghijk" });
  assert.equal(searches.length, 4);
  assert.equal(searches[2].url, "https://open.spotify.com/search/DJ%20Remix%20%26%20Edit");
  assert.deepEqual(listenLinks({ ...track, sourceUrl: "javascript:alert(1)" }), []);
});

test("a remote section stays inside the track and is written as WAV", async () => {
  assert.equal(clipStart(50, 200, 10), 50);
  assert.equal(clipStart(198, 200, 10), 190);
  assert.equal(clipStart(2, 5, 10), 0);
  const view = new DataView(await wav(new Float32Array([0, 1, -1]), 11025).arrayBuffer());
  assert.equal(view.byteLength, 50);
  assert.equal(view.getUint32(24, true), 11025);
  assert.equal(view.getInt16(46, true), 32767);
});

test("a page cannot make the extension read an arbitrary address", async () => {
  for (const url of ["http://localhost:3000/api/search", "https://bcbits.com.example/a.mp3", "file:///etc/passwd", ""]) {
    await assert.rejects(clipFromUrl({ url, at: 0, duration: 60 }, 10), { message: "blocked-audio" });
  }
});

test("a build defaults to the local app", async () => {
  const hosts = ["http://localhost/*", "http://127.0.0.1/*"];
  assert.deepEqual((await manifest(local, "chrome")).host_permissions, hosts);
  assert.deepEqual((await manifest(local, "firefox")).host_permissions, [...hosts, "https://*.bcbits.com/*"]);
});

test("a deployed build uses only that site by default", async () => {
  assert.deepEqual((await manifest(deployed, "chrome")).host_permissions, ["https://cutdeep.example/*"]);
  assert.deepEqual((await manifest(deployed, "firefox")).host_permissions,
    ["https://cutdeep.example/*", "https://*.bcbits.com/*"]);
  for (const platform of ["chrome", "firefox"]) {
    const { getSettings: settings } = await import(new URL(`${platform}/settings.js`, deployed));
    assert.equal((await settings()).server, "https://cutdeep.example");
  }
});

test("a deployed address must use https", () => {
  for (const address of ["http://cutdeep.example", "cutdeep.example", "ftp://cutdeep.example", "nonsense://"]) {
    assert.throws(() => serverConfig(address), /https address/);
  }
  assert.equal(serverConfig("http://localhost:4000").server, "http://localhost:4000");
});
