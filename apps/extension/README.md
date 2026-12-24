# CutDeep browser extension

Identify the remix playing in the current tab. Click the toolbar icon, tap the
dial, and the extension listens to the tab for 10 or 20 seconds, sends the clip to
CutDeep's `/api/identify`, and shows the match. The music keeps playing, and the
scan carries on if the popup closes.

## Install for development

Start CutDeep with `docker compose up --build` from the repository root, then build
the extension. It needs Node 20 or later and has no dependencies to install.

```sh
cd apps/extension
npm run build
```

- **Chrome:** open `chrome://extensions`, turn on **Developer mode**, choose
  **Load unpacked**, and select `apps/extension/dist/chrome`.
- **Firefox 149 or later:** open `about:debugging#/runtime/this-firefox`, choose
  **Load Temporary Add-on**, and select `apps/extension/dist/firefox/manifest.json`.
  Firefox removes temporary add-ons when it restarts.

This build talks to `http://localhost:3000`. To use another server without
rebuilding, open **Settings** in the popup. The browser asks for access to that address.

## Build for a deployed site

```sh
CUTDEEP_SERVER=https://cutdeep.example npm run build
```

The site becomes the default server, and access to it is granted at install in place of
localhost. The address must use HTTPS. Each build replaces `dist/`, so run
`npm run build` again to return to the local app. An address someone has already saved
in **Settings** takes priority over the build's default.

Set the final domain before publishing to a store. Chrome can disable an installed
extension after an update that adds a site, until the user accepts the new access.

## How each browser captures audio

| | Chrome | Firefox |
| --- | --- | --- |
| Method | Records the whole tab with `tabCapture` in an offscreen page | Records the page's playing `<audio>` or `<video>` element, because Firefox has no tab capture |
| Embedded players from another site | Works | Not available |
| Audio served from another site without permission to read it | Works | Works for Bandcamp, whose audio host is listed in `remote-clip.js` and the manifest |
| Players that keep their audio element out of the page | Works | Works on SoundCloud. On other sites, scan once, then pause and play the track and scan again |

## Layout

- `src/` has the popup, settings page, scan state, and recorder shared by both browsers.
- `platforms/chrome/` and `platforms/firefox/` have each browser's capture code and manifest fields.
- `build.mjs` combines them into `dist/`.

Saved scans stay in the extension. They use the same record shape as the web app's
Library, which is stored separately in the web page. `listen-links.js` and the
Library threshold mirror code in `apps/web`, so change both together.

Run the unit tests with `npm test`.
