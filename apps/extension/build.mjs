/** Assemble dist/chrome and dist/firefox from the shared source and each platform's files. */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));

const { version } = await json("package.json");
const shared = await json("manifest.json");

for (const platform of ["chrome", "firefox"]) {
  const out = new URL(`dist/${platform}/`, root);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(new URL("src/", root), out, { recursive: true });
  await cp(new URL(`platforms/${platform}/`, root), out, { recursive: true });
  const manifest = { ...shared, version, ...(await json(`platforms/${platform}/manifest.json`)) };
  await writeFile(new URL("manifest.json", out), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Built dist/${platform}`);
}
