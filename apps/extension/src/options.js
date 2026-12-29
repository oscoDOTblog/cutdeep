import { getSettings, serverOrigin, serverPattern } from "./settings.js";

const input = document.getElementById("server");
const message = document.getElementById("message");
input.value = (await getSettings()).server;

document.getElementById("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const server = serverOrigin(input.value);
  if (!server) {
    message.textContent = "Enter a web address, such as http://localhost:3000.";
    input.focus();
    return;
  }
  // Ask before any await, because the browser requires a direct click.
  chrome.permissions.request({ origins: [serverPattern(server)] }).then(async (granted) => {
    if (!granted) {
      message.textContent = "CutDeep needs access to that address to send scans. Nothing was changed.";
      return;
    }
    await chrome.storage.local.set({ server });
    input.value = server;
    message.textContent = "Saved. Checking the connection…";
    try {
      const response = await fetch(`${server}/api/search?limit=1`, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok || !Array.isArray((await response.json()).results)) throw new Error("unexpected reply");
      message.textContent = "Saved. CutDeep is connected.";
    } catch {
      message.textContent = "Saved, but CutDeep did not answer at that address. Check that it is running.";
    }
  }).catch(() => {
    message.textContent = "Could not save that address. Check it and try again.";
  });
});
