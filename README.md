# RESTRO GC04 · Terrace edition

This is a pre-launch concept for the supplied Sector 19 venue. The site builds and runs with all contact destinations empty. The restaurant must approve the listing, photographs and contact details before public use. Start with OWNER-CHECKLIST.md.

## Design refresh

The visual language was audited against a "20 signs a design is AI slop" checklist and stripped of those tells:

- No decorative arrows on every button (only functional carousel/scroll controls remain).
- No middot separators between words in headings and lists.
- Fewer eyebrow labels above section headings (one contextual label remains).
- No cream/beige backgrounds — the palette is dark jade (`#191e1b`) with ivory text and lantern-gold accents.
- The opening year and other figures stay gated behind `config.js` confirmation, so nothing reads as a made-up stat.
- Removed the custom cursor dot, magnetic buttons, hover-tilt and cursor-following glow, and the button-press scale.

The dark palette is the default page background. The printed menu (pocket menu dialog) and the photo postcard are the intentional light "paper" exceptions. The primary call-to-action is lantern gold so it stays legible on dark.

## Responsive coverage

The layout adapts across phone, tablet and desktop with fluid units (`clamp`, `vw`, `svh`/`dvh`) rather than fixed sizes, and `overflow-x: clip` prevents horizontal scrolling.

| Range | Behaviour |
| --- | --- |
| ≤ 355px / ≤ 380px | Small-phone tweaks (tighter gaps, hero controls) |
| ≤ 600px | Enquiry forms collapse from two columns to one so fields stay full-width |
| ≤ 720px | Phone layout: single-column sections, stacked nav, bottom action bar, `21vw` hero type |
| 721px – 1000px | Tablet / small laptop: two-column sections with reduced padding |
| ≥ 1000px | Desktop: full two-column editorial grid |
| Short/landscape (max-height 570px / 450px / 560px) | Compact hero, walk and menu so nothing is cut off |

Device details:

- `viewport-fit=cover` is paired with `env(safe-area-inset-*)` so the fixed header clears the iPhone notch and the bottom action bar clears the home indicator.
- Enquiry dialogs use `max-height: 93dvh` with `overflow: auto`, so long forms scroll on short/landscape screens instead of clipping the submit button. The printed menu keeps its own internal scroll (`overflow: hidden` on the dialog).
- Buttons and controls keep a minimum 44px touch target.
- `prefers-reduced-motion` disables animation and smooth scrolling.

## See it in a minute

Open Restro-GC04-Preview.html in a full browser. It contains the site, local fonts, scripts and photos in one file. Some phone file viewers disable JavaScript. In that case choose Open with Chrome or use the local server below. For the intro again, use Replay intro in the footer. The standalone copy is for review. Deploy the split build in dist.

## Install and run

1. Extract the ZIP into a short path such as C:\Sites. Open the extracted Restro-GC04 folder in VS Code. Choose Terminal → New Terminal. Your terminal should be inside the folder containing package.json.
2. Install Node.js 22.12 or later in the Node 22 line, or Node 24. The project was built using Node 24. Close and reopen the terminal after installing Node.
3. Run each line in order. The first install needs internet. Keep package-lock.json so npm installs the pinned versions.

```sh
node --version
npm --version
npm ci
npm run dev
```

Open the Local address printed in the terminal, usually http://localhost:5173/. Stop the server with Ctrl+C. On Windows, if PowerShell blocks npm.ps1, use the Command Prompt terminal in VS Code or type npm.cmd in place of npm. Never double-click the source index.html or dist/index.html. Browser module loading requires an HTTP server for those two files.

To see the website on your phone on the same private Wi-Fi network, use the Network address printed by this command.

```sh
npm run dev -- --host 0.0.0.0
```

Tilt permission and clipboard access may require HTTPS. The site uses responsive photography, a path-based SVG intro and CSS perspective. It works without WebGL. Reduced motion replaces the zoom with a fade. The gallery supports keyboard arrows, taps and horizontal swipes.

## Edit the content

Use config.js as the approval record. Each listing(value) expands to an object with status 'confirm'. Every pending() has null value and status 'placeholder'. To approve an individual field, replace its entire right-hand side with an object containing value and status 'confirmed'. For example, only after the owner verifies the opening year, change the since line to the following.

```js
since: { value: 2016, status: 'confirmed' },
```

Leave the listing helper unchanged. Changing it would approve everything at once. The supplied name, address, year, type and event categories appear as concept copy for owner review. The code gates the capacity, event conditions, parking, estimates, live hours, contacts, social links, approved dishes and prices separately. Review all visible copy before release.

- Use international digits including country code for whatsapp. Enter the call number with its country code for phone. Give email as a plain address. Enter complete HTTPS links for instagram and maps. Use the verified Google Maps place page. The visitor can save the place there. This static site cannot save a place into a visitor's Google account.
- Use siteURL for the final absolute HTTPS address, including the repository path for GitHub Pages. Leave it unconfirmed until launch. The build emits a crawl block and an empty sitemap while this value is missing. After approval it emits canonical and OG URLs, robots and a populated sitemap. The current og-image is a 1200 × 630 crop of the supplied dusk view.
- Enter diningHours as an array of seven days starting on Sunday. Each day is null for closed, or a pair of opening and closing minutes after midnight. Multiply hours by 60 and add minutes. Use 1440 for midnight at the end of the day. Each day supports a single same-day interval. The IST clock is evaluated on page load and each minute. The eventHours pair is independent. The supplied event window must never be copied into dining hours without verification.
- Confirmed slot pickers offer half-hour start times from opening up to, and excluding, closing. Same-day options exclude times already passed. Before confirmation a table request uses a preferred time and the event form accepts free-text timing in Notes. The site has no inventory backend and makes no availability promise.
- Confirm veg and nonVeg separately as the event plate price floors. With only a minimum the form shows a starting total with a plus sign. A range appears only if an upper price is confirmed for the same meal type in vegMax or nonVegMax. The vegetarian and non-vegetarian starting prices are never mixed to create an upper bound.
- Add reviews only with permission. Each entry has quote, author and approved. Set approved to true individually and retain the exact supplied text. Review text stays verbatim across languages. With none approved the whole scene disappears.
- Set commissioned to true only when commissioned. The concept credit then disappears.
- Change English and Hindi UI text in translations.js. Two-element text arrays are ordered English, Hindi. The intro geometry lives in lettering.json. The palm emblem and GC04 signature are inline SVG symbols in index.html. If the brand changes, also review the custom lettering, page metadata and translations.

### Menu

Read MENU-NOTES.md for the printed menu, price conflicts, editing instructions and publication controls.

### Photos

Read SHOT-LIST.md and PHOTO-REPORT.md first. The originals folder holds the ten supplied WebP files. Several are visibly soft. Use sharper camera exports when available. Place each new original inside originals with a simple filename such as hero-wide.jpg. In images.json update source for the intended ID, supply truthful alt text in both languages and choose a category from food, lake, lawn, interiors or exterior. Leave source null when absent. Set original to true to skip the warm grade. The original file is always preserved. Do not manually edit the generated files array.

```sh
npm run photos
npm test
npm run dev
```

The script auto-orients photos, gives a mild warm balance and light sharpening, and writes WebP at available long edges up to 240, 720, 1100 and 2048 px without enlarging. Matching source files are reused. It regenerates PHOTO-REPORT.md. Runtime crops use cover, so inspect focus on both phones and desktops. The social crop is centred automatically. Required missing frames use a dark gradient with a development-only label. Extra unpublished items stay out of the rotation. The gallery lists supplied photos only. Remove obsolete WebP files from public/images before shipping a replacement set, then rerun npm run photos. Never put private material or unapproved originals under public.

## Build, check and package

```sh
npm test
npm run build
npm run preview
```

Visit the printed preview address, normally http://localhost:4173/. Stop with Ctrl+C. To regenerate the single-file preview after editing, run the following.

```sh
npm run portable
```

The portable file is larger because it embeds images and scripts. The hosted version uses responsive WebP variants and can cache images individually. See QA.md for measurements.

## Deploy after sign-off

Build again after every content or siteURL change. Keep originals, node_modules, project files and documentation off the public web server. Only dist should be exposed. The static output uses relative assets and works from a subfolder.

- **Netlify**. Run npm run build. Drag the dist folder into Netlify's manual deploy area. For a connected source use npm run build as the build command and dist as the publish directory.
- **Vercel**. Import the project into a private source repository that you control, select Vite, and use npm ci, npm run build and dist as the install command, build command and output folder. Alternatively run the commands below from the already built project. Sign in and select your own account when asked.

```sh
npx vercel@44.7.3 dist --prod
```

- **GitHub Pages**. Create an empty repository on GitHub. Replace YOUR-USER and YOUR-REPO in the command below. To publish only compiled files from this project, use a separate local Git repository inside dist after building. This sequence is for the first publish to an empty repository.

```sh
git -C dist init -b main
git -C dist add .
git -C dist commit -m "Publish approved Restro site"
git -C dist remote add origin https://github.com/YOUR-USER/YOUR-REPO.git
git -C dist push -u origin main
```

In the repository choose Settings → Pages → Deploy from a branch → main → /(root) → Save. Keep a separate source backup. For future updates clone the Pages repository to a separate folder, copy the new dist contents into it, commit and push. Vite cleans dist during builds.

## Project map

| File | Purpose |
| --- | --- |
| index.html and style.css | Semantic scene copy, native dialog shell, responsive layout and sticky pins |
| app.js and logic.js | Forms, menu, gallery, translations, opt-in WebAudio, IST, calendar and WhatsApp |
| experience.js | Single Lenis and ScrollTrigger director, normalized progress, session loader and motion preferences |
| DESIGN.md | Art direction and GitHub references |
| lettering.json | RESTRO paths and counter bounds centre from the supplied serif |
| config.js, menu.js, translations.js | Owner approvals, dishes and bilingual labels |
| images.json, originals, public/images | Slot instructions, unmodified owner files and responsive WebP files |
| public/fonts | Cormorant Garamond and DM Sans subsets from KOYA, Noto Sans Devanagari and licences |
| scripts | Photo pipeline, test suite and portable export |
| vite.config.js | Static SEO data, site origin, robots and sitemap |
| dist | Ready-built files for HTTP hosting |
