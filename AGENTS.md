# Fedophone release workflow

- Keep finished fixes in the same release cycle. Run the relevant regression tests and the full `node --test` suite, then publish the verified web build to GitHub `main` and Cloudflare Pages Production.
- For each web release, keep the interface version in `index.html`, `web.version` in `version.json`, and the service worker cache version in sync. Write truthful Russian and English release notes for the changes users will receive.
- The current Cloudflare Pages project uses Direct Upload. A GitHub push alone does not publish to `fedophone.pages.dev`. Confirm the public HTML and manifest after deployment. Verify the update path in an installed client when one is available.
- Track the web interface, Windows installer, Windows ASAR, and Android package separately. Bump a native release only when its actual package has been rebuilt and verified. Preserve the signing identity and verify the updater's artifact URL, size and hash.
