# Wardrobe

Cobey's closet inventory and outfit builder. Static site (plain HTML/CSS/JS, no build step), hosted on GitHub Pages.

- **Closet**: every piece with photo, color, size and use case (casual / work / dressy).
- **Build**: fill slots, or hit *Surprise me* for a random outfit that passes the style checks (it builds around any pieces you picked yourself). Style checks cover (leather matching, formality, tie/shirt rules, pattern and accent-color discipline).
- **Outfits**: saved in the browser (localStorage). *Copy link* moves an outfit between devices; Export/Import backs them all up.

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

`data/outfits.json` holds the starter outfits loaded on a browser's first visit.

Photos are retailer/listing reference images, not photos of the actual garments.
