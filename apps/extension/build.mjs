/**
 * Assemble dist/chrome and dist/firefox from the shared source and each platform's files.
 * Set CUTDEEP_SERVER to build for a deployed site. The default is the local app.
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { DEFAULT_SERVER as LOCAL_SERVER } from "./src/server.js";
import { serverOrigin, serverPattern } from "./src/settings.js";

const LOCAL_HOSTS = ["http://localhost/*", "http://127.0.0.1/*"];
const root = new URL("./", import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));

/** The server's origin and the host permissions granted when the extension is installed. */
export function serverConfig(address) {
  const server = address ? serverOrigin(address) : LOCAL_SERVER;
  const pattern = server && serverPattern(server);
  if (LOCAL_HOSTS.includes(pattern)) return { server, hosts: LOCAL_HOSTS };
  if (!pattern?.startsWith("https:")) {
    throw new Error(`CUTDEEP_SERVER must be an https address, such as https://cutdeep.example. Received "${address}".`);
  }
  return { server, hosts: [pattern] };
}

export async function build({ address, dist = new URL("dist/", root) } = {}) {
  const { server, hosts } = serverConfig(address);
  const { version } = await json("package.json");
  const shared = await json("manifest.json");

  for (const platform of ["chrome", "firefox"]) {
    const out = new URL(`${platform}/`, dist);
    await rm(out, { recursive: true, force: true });
    await mkdir(out, { recursive: true });
    await cp(new URL("src/", root), out, { recursive: true });
    await cp(new URL(`platforms/${platform}/`, root), out, { recursive: true });
    await writeFile(new URL("server.js", out), `export const DEFAULT_SERVER = ${JSON.stringify(server)};\n`);
    const manifest = { ...shared, version, ...(await json(`platforms/${platform}/manifest.json`)) };
    manifest.host_permissions = [...hosts, ...(manifest.host_permissions ?? [])];
    await writeFile(new URL("manifest.json", out), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(`Built dist/chrome and dist/firefox for ${await build({ address: process.env.CUTDEEP_SERVER })}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
