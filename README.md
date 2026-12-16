# Wardrobe

> **AI tools and contributors:** read [BRIEF.md](BRIEF.md) before advising and [AGENTS.md](AGENTS.md) before editing. It covers the data schema and the exact steps for adding, removing and editing pieces. Run `node scripts/validate.mjs` before every commit.

A personal closet inventory and outfit builder. Static site (plain HTML/CSS/JS, no build step), hosted on GitHub Pages.

- **Closet**: search or pick a category, then see every piece with photo, color, size and use case (casual / work / dressy).
- **Build**: pick a shirt, pants and shoes, or let the main button suggest an outfit or complete one around your picks. *Try another* swaps only the suggested pieces. *More* has Surprise me, Copy link and Start over. Style checks cover (leather matching, formality, tie/shirt rules, pattern and accent-color discipline). *Make it weird* builds a deliberately silly outfit from a random theme.
- **Conditions**: occasion, season (defaults to the current one), location, weather (clear/rain/snow) and temperature. Location auto-fills today's forecast (avg temp + conditions) and limits the slider to the range seen in that season there over the last 10 years (Open-Meteo, no key). Every piece has a `warmth` score; outfits outside the comfortable range for the temperature get flagged.
- **Active**: workout gear, kept separate from the closet. Type "8 mile run tomorrow at 6:30am" and it picks a kit from the hourly forecast. *Copy AI prompt* (on a suggestion or a saved kit) makes the same kind of image prompt as Build.
- **Fit**: body and garment measurements, foot scan, Proper Cloth profile (from `data/measurements.json`), plus sizes that fit, built live from the closet. Inches or cm.
- **Outfits**: saved in the browser (localStorage). *Copy link* moves one outfit to another device. *More → Sync & backup* can keep every device the same through a private GitHub repo (one `saves.json` file; the access key stays in the browser), or save a file that covers everything saved in the browser: outfits, trips, workout kits, care edits and settings.

## Adding and removing pieces

The site is read-only. Pieces are added, removed and edited by AI tools (or by hand) following [AGENTS.md](AGENTS.md), then validated with `node scripts/validate.mjs`.

## Updating the inventory

`data/wardrobe.json` is the source of truth. Each item:

| field | meaning |
|---|---|
| `id` | 3-digit id; photo lives at `images/<id>.webp` |
| `group` / `sub` | closet section and subsection |
| `slot` | builder slot: `top`, `bottom`, `shoes`, `belt`, `mid`, `jacket`, `suit`, `outer`, `tie`, `watch`, `extra`, `socks` |
| `formality` | any of `casual`, `work`, `dressy` |
| `colorFamily` | drives the swatch and color rules |
| `leather` / `tone` | shoes, belts, watch straps: `brown`/`black`, tone 1 light – 3 dark |
| `pattern`, `accent`, `collared`, `kind` | inputs to the style checks |
| `weatherproof` | `rain` and/or `snow`, for outerwear and boots that handle it |
| `seasons` | which seasons the piece belongs in; drives the season vibe check |
| `warmth` | rough insulation score: tee 1, chinos 2, sweater 3, puffer 6, overcoat 7, down coat 10 |

`data/outfits.json` holds the starter outfits loaded on a browser's first visit.

Photos are retailer/listing reference images, not photos of the actual garments.
