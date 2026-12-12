# Wardrobe

> **AI tools and contributors:** read [AGENTS.md](AGENTS.md) before editing. It covers the data schema and the exact steps for adding, removing and editing pieces. Run `node scripts/validate.mjs` before every commit.

Cobey's closet inventory and outfit builder. Static site (plain HTML/CSS/JS, no build step), hosted on GitHub Pages.

- **Closet**: every piece with photo, color, size and use case (casual / work / dressy).
- **Build**: fill slots, or hit *Surprise me* for a random outfit for the current conditions (it builds around any pieces you picked yourself), or *Surprise me: anything* to randomize the conditions too. Style checks cover (leather matching, formality, tie/shirt rules, pattern and accent-color discipline).
- **Conditions**: occasion, season (defaults to the current one), location, weather (clear/rain/snow) and temperature. Location auto-fills today's forecast (avg temp + conditions) and limits the slider to the range seen in that season there over the last 10 years (Open-Meteo, no key). Every piece has a `warmth` score; outfits outside the comfortable range for the temperature get flagged.
- **Fit**: body and garment measurements, foot scan, Proper Cloth profile (from `data/measurements.json`), plus sizes that fit, built live from the closet. Inches or cm.
- **Outfits**: saved in the browser (localStorage). *Copy link* moves an outfit between devices; Export/Import backs them all up.

## Adding and removing pieces

The item card has **Remove from wardrobe** (with undo, and a Removed list to restore), and the closet has **+ Add a piece**. With **Connect GitHub** (a fine-grained token with Contents: read/write on this repo only, stored in that browser), each add/remove/restore commits straight to `data/wardrobe.json` (and `images/`), so every device sees it. Removed pieces stay in the data with `"removed": true` so they can be restored. Without a token, changes stay in that browser until you connect; connecting pushes them.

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
