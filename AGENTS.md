# AGENTS.md — instructions for AI tools editing this repo

This repo is the owner's personal wardrobe site: a closet inventory, an outfit builder with style checks, and saved outfits. It is a **static site** (plain HTML/CSS/JS, no build step, no dependencies) served by **GitHub Pages from the root of `main`**. Every push to `main` goes live in about a minute, so a broken commit breaks the live site.

**Advising on outfits, purchases, fit or care?** Read [BRIEF.md](BRIEF.md) first: it holds the owner's style rules, workflows and answer format. This file covers editing the repo.

Most requests will be "add this piece", "remove that piece" or "fix this item". Follow this file exactly.

---

## Golden rules

1. **`data/wardrobe.json` is the only source of truth for the inventory.** Do not create other inventory files. (The owner keeps an old `Wardrobe.txt` on his computer; it is not used by the site. Don't edit it unless asked.)
2. **Never delete an item to remove it.** Set `"removed": true`. Only hard-delete if the owner explicitly asks, and then follow the hard-delete steps below.
3. **Run the validator before every commit, and only commit when it prints `OK`:**
   ```bash
   node scripts/validate.mjs --fix   # formats both data files, then validates
   node scripts/validate.mjs         # must exit 0
   ```
4. **Keep the canonical format.** Data files are `JSON.stringify(data, null, 1) + "\n"` (1-space indent, UTF-8, real characters like `×` and `é`, not `\u` escapes). The live site writes the file in exactly this format too, so `--fix` keeps diffs small.
5. **Don't rename or renumber existing ids.** Saved outfits in people's browsers and share links point at ids.
6. **Boolean flags are `true` or absent, never `false`.** Delete the key instead of setting it to `false`.
7. **Set `"updated"`** (top of `wardrobe.json`) to today's date, `YYYY-MM-DD`, whenever you change items.
8. **Workout gear goes in `data/activewear.json`, never in `wardrobe.json`.** See "Activewear".
9. **Inventory changes touch only `data/` and `images/`.** Don't edit `app.js`, `styles.css` or `index.html` unless the owner asks for a site change (see "Changing the site code").
10. **Never commit secrets.** No tokens, keys or `.env` files in the repo.
11. **One logical change per commit**, with messages like `Add Red Wing Iron Ranger boots`, `Remove Goodfellow black belt`, `Update J.Crew 770 olive chino size`.

---

## File map

| Path | What it is |
|---|---|
| `BRIEF.md` | Shared AI brief: the owner's style profile, ground rules, workflows and answer format. Read before advising |
| `data/wardrobe.json` | Inventory: `{ "updated": "YYYY-MM-DD", "items": [ ... ] }` |
| `data/activewear.json` | Workout, running and ski gear for the **Active** page. Separate from the closet; see "Activewear" below |
| `active.js` | Activewear types, validation and the what-to-wear logic (`recommend()`), shared by the site, the validator and `scripts/what_to_wear.mjs` |
| `scripts/what_to_wear.mjs` | Answers "8 mile run tomorrow at 6:30am" from the hourly forecast and the owner's gear |
| `data/measurements.json` | Body, garment, foot-scan and Proper Cloth measurements shown on the **Fit** page |
| `data/outfits.json` | Starter outfits, loaded only on a browser's first visit (user-saved outfits live in each browser's localStorage) |
| `images/<id>.webp` | One photo per item, named by item id |
| `sync.js` | Optional sync of outfits, trips, kits and care edits through `saves.json` in the owner's private repo. Merge rules and safety notes are at the top of the file |
| `care.js` | Laundry rules shared by the site and scripts: care validation, how items group into loads, best-practice tips, and the routine profile for shopping. Loaded before `app.js` |
| `scripts/care_profile.mjs` | Prints the owner's laundry routine, or how a possible purchase fits it (`--candidate '<json>'`) |
| `index.html`, `styles.css`, `app.js` | The site. Main tabs are Closet, Build, Active and Pack; saved outfits sit under Build, and Laundry, Fit, Insights and Backup sit under More. On phones the tabs are a bar at the bottom and Closet opens on category tiles (`#closet?c=pants` opens one). Active › Gear (`#active?gear&c=tops`) uses the same layout through `renderBrowser()`. Route names (`#outfits`, `#laundry`…) must not change. `app.js` holds the style checks (`checks()`), the Surprise-me generator (`generate()`), the joke-outfit themes behind *Make it weird* (`WEIRD`, which breaks the style rules on purpose), the temperature model (`comfort()`), the Insights page (`versatility()` scores how many clean outfits each piece makes using `checks()` and `colorPenalty()`; `TARGET` holds the owner's casual/work/dressy split, 75/15/10) the Fit page (`renderFit()`) and the Pack page (Plan → Bag → Pack: `packPrompt()` builds the AI packing-list prompt, `importBag()` loads `#pack?...&bag=&wear=` links, and saved trips with their bags and checklists live in localStorage under `wardrobe.trips.v1`). The site is read-only: it never writes to the repo |
| `scripts/validate.mjs` | Validator + formatter for both data files (Node 18+, no installs) |
| `scripts/check_site.mjs` | Opens the site in headless Chrome and checks every page and the main workflows (Node 22+ and Chrome, no installs) |
| `scripts/add_photo.py` | Converts any image into `images/<id>.webp` with the site's standard framing: background trimmed, garment centered on a 720×720 white square (needs Pillow). `--all` re-frames every photo |
| `.github/workflows/validate.yml` | Runs the validator and the site check on every push and PR |

---

## Item schema

Every item in `items` has these **required** fields:

| Field | Type | Rules |
|---|---|---|
| `id` | string | 3+ digits, e.g. `"103"` (added by AI/manual edits), or `"c"` + base36, e.g. `"cmxk2o6xo"` (added from the site). Unique. Never changes. |
| `group` | string | Closet section. One of `Footwear, Shirts, Pants, Shorts, Sweaters, Outerwear, Tailoring, Belts, Ties, Accessories, Socks, Care` |
| `sub` | string | Subsection label shown in the item details. Reuse an existing one (see table below) |
| `brand` | string | `""` if unknown |
| `name` | string | Model/style without brand or color: `"770 chino"`, not `"J.Crew navy 770 chino"` |
| `color` | string | Human color name: `"Espresso brown"`, `"Heather gray"` |
| `colorFamily` | string | One of `brown, tan, white, black, navy, gray, charcoal, olive, green, burgundy, salmon, coral, gold, lightblue, blue, silver` (drives swatches and color rules) |
| `size` | string | As the owner states it (`"M"`, `"32×32"`, `"11D"`, `"40L · 34 trouser"`); `""` if unknown |
| `slot` | string | Builder slot. Must match the group (see table) |
| `formality` | array | Non-empty subset of `casual, work, dressy`, in that order |
| `seasons` | array | Non-empty subset of `spring, summer, fall, winter`, in that order |
| `warmth` | number | Insulation score 0–12 (scale below). Must be 0 for belts, ties, watches, extras and socks |
| `photo` | string or null | `"images/<id>.webp"`, or `null` if there is no photo yet |

**Optional** fields. Only add them when they apply, and omit any flag that would be `false`:

| Field | Applies to | Meaning |
|---|---|---|
| `kind` | top, bottom, shoes (required for these); mid (`"hoodie"` only) | top: `tee, polo, dress, ocbd, casual-ls, ss` · bottom: `chino, trouser, jogger, shorts` · shoes: `dress, sneaker, boot` |
| `collared` | top | `true` for `dress`, `ocbd`, `casual-ls`; absent for others. Ties require it |
| `leather` | shoes, belts, watches | `"brown"` or `"black"`. Leather shoes and belts also need `tone` |
| `tone` | leather shoes/belts | `1` light, `2` mid, `3` dark. Belts must be within 1 of the shoes |
| `suede` | shoes, belts | Suede. Shoes get flagged in rain/snow |
| `leatherSole` | shoes | Leather-soled dress shoes (slick in snow) |
| `severeOnly` | shoes | Only for severe weather (snow, or rain at 45°F or below), e.g. duck boots. Surprise me skips them otherwise and the checks flag them |
| `braided` | belts | Casual braided/stretch belt |
| `metal` | watches | Metal bracelet (goes with any leather) |
| `square` | extras | Pocket square (needs a jacket) |
| `pattern` | any | Visibly patterned (stripes, checks, dots). 3+ patterns get flagged |
| `accent` | tops, mids, ties | Loud accent color (burgundy, salmon, coral, gold). 2+ accents get flagged |
| `logo` | any | Graphic/logo piece (casual only) |
| `weatherproof` | outer, shoes | Array of `"rain"` and/or `"snow"` |
| `note` | any | Short fact shown on the item (`"Tailored waist"`) |
| `separates` | suits | The jacket also works on its own as a sport coat. The builder then offers a virtual jacket-only item (id = suit id + `j`, e.g. `079j`) in the Jacket slot; it isn't listed twice in the closet and share links can use it |
| `fabric` | any wearable | Fiber content from the maker's published specs, shown as "Fabric" in item details (`"97% cotton / 3% elastane"`, mill and weight optional). Only add it when a public source confirms it; don't guess. The Laundry page uses it to place items that have no label care |
| `care` | washable items (Shirts, Pants, Shorts, Sweaters, Outerwear, Tailoring, Ties, Socks, pocket squares) | What the garment label or the maker says about washing. Object; see "Laundry & care" below |
| `source` | any | URL where the photo came from |
| `hex` | any with a photo | Main color estimated from the photo, `"#3e2921"` (lowercase). Drives the color sort; see below |
| `added` | any | `YYYY-MM-DD` the item was added (the site sets this) |
| `removed` | any | `true` = removed from the wardrobe (hidden, restorable) |
| `activeOnly` | any | `true` = workout only: shows on the Active and Laundry pages, not in the closet, builder, Surprise me or Insights. Must also be listed in `activewear.json` `shared` |

Any other field fails validation. To add a new field, update this file, `OPTIONAL` in `scripts/validate.mjs`, and the code in `app.js` that reads it, all in the same commit.

### Care items

Care items (`group: "Care"`, `slot: "care"`) are things that look after the clothes, not things you wear. They show in the closet only: the builder, Surprise me, Insights and the Fit page leave them out (`live()` in `app.js` skips them; `inCloset()` includes them).

- Required: `id, group, sub, brand, name, slot, photo`.
- Optional: `color`, `colorFamily` (e.g. a polish color), `size` (e.g. `"8 fl oz"`), `note`, `source`, `hex`, `added`, `removed`.
- Not allowed: `formality, seasons, warmth`, `care` and every outfit flag (`kind`, `leather`, `pattern`…). The validator rejects them.
- Photos can be square crops of the owner's own photos when no product shot exists.

### Group → slot → sub → kind → typical warmth

| What it is | group | slot | sub (reuse these) | kind | warmth |
|---|---|---|---|---|---|
| T-shirt | Shirts | top | Short-Sleeve Tees | tee | 1 |
| Long-sleeve tee | Shirts | top | Long-Sleeve Tees | tee | 1.3 |
| Polo | Shirts | top | Polos | polo | 1 |
| Dress shirt | Shirts | top | Dress Shirts | dress | 1.5 |
| Oxford button-down | Shirts | top | Long-Sleeve Casual | ocbd | 1.6 |
| Other long-sleeve button-up (chambray, corduroy, flannel) | Shirts | top | Long-Sleeve Casual | casual-ls | 1.8 (corduroy/flannel 2.5) |
| Short-sleeve button-up | Shirts | top | Short-Sleeve Casual | ss | 0.8 (linen/airy 0.6) |
| Chinos / casual pants | Pants | bottom | Chinos & Trousers (or Elevated Athleisure) | chino | 2 |
| Dress trousers | Pants | bottom | Chinos & Trousers | trouser | 2.2 |
| Joggers / sweatpants | Pants | bottom | Sweatpants / Joggers | jogger | 2.5 (fleece 3) |
| Shorts | Shorts | bottom | Shorts | shorts | 0 |
| Swim shorts / 2-in-1 quick-dry | Shorts | bottom | Swim (Surprise me skips these) | shorts | 0 |
| Sweater / quarter-zip / sweatshirt | Sweaters | mid | Quarter-Zips or Crewnecks | (none) | 2.5–3 |
| Hoodie | Outerwear | mid | Hoodies | hoodie | 3.5–4 |
| Light jacket (Harrington, bomber, field jacket) | Outerwear | outer | Lightweight Jackets | (none) | 2.5–5 |
| Rain shell | Outerwear | outer | Functional | (none) | 1.5, `weatherproof: ["rain"]` |
| Puffer / insulated shell | Outerwear | outer | Functional | (none) | 5–6, usually `["rain","snow"]` |
| Overcoat / heavy coat | Outerwear | outer | Coats | (none) | 7 (down parka 10) |
| Blazer / sport coat | Tailoring | jacket | Blazers or Sport Coats | (none) | 1.5–2.5 |
| Suit (jacket + trousers as one item) | Tailoring | suit | Suits | (none) | wool 4, cotton-linen 2.5 |
| Dress shoes | Footwear | shoes | Dress / Smart Casual | dress | 0 |
| Sneakers | Footwear | shoes | Casual Sneakers | sneaker | 0 |
| Boots | Footwear | shoes | Boots | boot | 0.5 (suede 0.3) |
| Belt | Belts | belt | Dress (smooth leather belts for dress shoes and tailoring) or Casual (light or rugged leather, suede with `suede: true`, braided) | (none) | 0 |
| Tie | Ties | tie | Solid or Patterned (patterned ties also get `pattern: true`) | (none) | 0 |
| Watch | Accessories | watch | Watches | (none) | 0 |
| Pocket square | Accessories | extra | Pocket Squares | (none) | 0, `square: true` |
| Sunglasses | Accessories | extra | Sunglasses | (none) | 0 |
| Socks | Socks | socks | Socks | (none) | 0 |
| Care item (polish, brushes, lint rollers, leather cleaner) | Care | care | Fabric care, Leather care, Shoe Polish, Brushes & Kits | (none) | (none; see below) |

The warmth scale is additive: an outfit's warmth is the sum of its pieces, compared against a comfort band for the chosen temperature. Rough anchors: tee 1, chinos 2, merino sweater 3, puffer 6, overcoat 7, down parka 10.

### Hex color and the closet's color sort

Every item with a photo gets a `hex`: its main color estimated from the photo. The closet's color sort runs on it (perceived lightness, dark → light or the reverse), and the item details show it. Black, charcoal and navy items are held in fixed bands so they always sort black → charcoal → navy, whatever their photos say.

- After adding or replacing a photo: `python3 scripts/photo_hex.py <id> --write` (or `--all --write` for every item missing one).
- If the estimate is clearly off from the real garment, or breaks one of the owner's sort rules, set `hex` by hand (lowercase `#rrggbb`). Owner's rules so far: footwear runs espresso → brandy → mid-brown → terracotta; sweaters run black → dark brown → UNC quarter-zip → brown sweatshirt → oatmeal; hats run Panthers → Superlite → Dodgers → UNC.

### Choosing formality and seasons

- **Formality:** `casual` = errands and weekends. `work` = office smart-casual (polos, OCBDs, chinos, blazers). `dressy` = weddings, interviews, suits. Most pieces are two of these, e.g. polo `casual, work`, dress shirt `work, dressy`. Joggers, hoodies, shorts, tees and sneakers are `casual` only.
- **Seasons:** list every season the piece is really worn in. Year-round basics get all four. Linen and short sleeves: `spring, summer`. Corduroy, flannel, heavy wool, puffers: `fall, winter` (add `spring` for coats worn on cold early-spring days). Down parkas: `winter`. Avoid single-season tags unless the piece truly is one.

---

## Adding an item

1. **Pick the id:** the highest all-digit id + 1, zero-padded to 3 digits (`102` → `"103"`). Never reuse an id, even one marked removed.
2. **Photo** (optional but preferred): a clean product image of the exact item and color, ideally on a white background. Convert it:
   ```bash
   python3 scripts/add_photo.py 103 /path/to/image.jpg   # writes images/103.webp
   ```
   Put the image's page URL in `source`. No photo yet? Set `"photo": null`.
   Then add its color: `python3 scripts/photo_hex.py 103 --write` (after the item is in the file).
3. **Append the item** to the end of `items` with every required field, using the tables above. Example:
   ```json
   {
    "id": "103",
    "group": "Footwear",
    "sub": "Boots",
    "brand": "Red Wing",
    "name": "Iron Ranger",
    "color": "Amber harness",
    "colorFamily": "brown",
    "size": "10.5D",
    "slot": "shoes",
    "formality": ["casual", "work"],
    "seasons": ["spring", "fall", "winter"],
    "warmth": 0.5,
    "kind": "boot",
    "leather": "brown",
    "tone": 2,
    "weatherproof": ["rain", "snow"],
    "photo": "images/103.webp",
    "source": "https://example.com/product-page",
    "added": "2026-12-12"
   }
   ```
   (Write it however you like; `--fix` reformats it.)
4. Update `"updated"`, run `node scripts/validate.mjs --fix` then `node scripts/validate.mjs`, and commit `Add <Brand> <name>`.

## Removing an item

1. Find it by id (search brand + name + color; several items can share a name, e.g. four `770 chino` colors).
2. Add `"removed": true`. Leave everything else, including its photo file and any `outfits.json` references. Removed items disappear from the closet, builder, Surprise me and the Fit page's size table.
3. Update `"updated"`, validate, commit `Remove <Brand> <name> (<color>)`.

**Restoring** = delete the `removed` key.

**Hard delete** (only when the owner explicitly asks to erase it): remove the object from `items`, remove every reference to its id from `data/outfits.json` (drop the slot; for `extra` arrays drop the id and delete the key if the array empties), `git rm images/<id>.*`, then validate. The validator fails if any outfit still points at the id.

## Editing an item

Change only the fields that are wrong. Keep the id. If you change `slot`, re-check `group`, `kind`, `collared` and `warmth` against the table, and run the validator, which also checks that `data/outfits.json` still puts the item in a valid slot.

## Older site-added items

The site used to let the owner add and remove pieces itself; that was removed in Dec 2026, so **all inventory changes now come through AI tools following this file**. The schema still accepts ids like `"c…"` and the `added` field in case any site-added items exist. If you find one, it's valid as-is; keep its id.

## Activewear (`data/activewear.json`)

Workout, running, bike, kickball and ski gear. It's kept apart on purpose: the closet, builder, Surprise me, Insights and style checks never read this file. The Active page uses it to suggest a kit from the hourly forecast, and Pack lets it go in a trip bag.

```json
{ "updated": "YYYY-MM-DD", "prefs": { "runsWarm": 0, "vestMiles": 10 }, "shared": [ ... ], "items": [ ... ] }
```

**Adding a piece**
1. Id: `"a"` + 3 digits, the highest existing one + 1 (`a001`, `a002`…). Never reuse or renumber.
2. Photo: `python3 scripts/add_photo.py a001 /path/to/photo.jpg` writes `images/a001.webp` (fixes phone rotation and drops location data). No photo: `"photo": null`.
3. Append to `items`, set `"updated"`, then `python3 scripts/photo_hex.py a001 --write`.
4. `node scripts/validate.mjs --fix`, then `node scripts/validate.mjs` must print `OK`. Commit `Add activewear: <what>` (a batch of photos can be one commit).

```json
{ "id": "a001", "type": "longsleeve", "brand": "Nike", "name": "Dri-FIT long-sleeve top", "color": "Black", "colorFamily": "black", "size": "M", "activities": ["run", "gym"], "photo": "images/a001.webp", "added": "2026-12-16" }
```

Required: `id, type, brand, name, color, colorFamily, size, activities, photo`. Use `""` for an unknown brand or size and don't guess either.

| Field | Values |
|---|---|
| `type` | **Headwear** `cap, visor, beanie, earband` (ear warmer)`, sweatband, gaiter, balaclava, bike-helmet, ski-helmet` · **Eyewear** `sunglasses, ski-goggles` · **Tops** `singlet, tee, longsleeve, compression-top, base-top` (thermal) · **Layers** `arm-sleeves, midlayer` (quarter-zip, fleece)`, wind-vest` (wind or insulated vest you wear)`, windbreaker` (running jacket)`, rain-jacket, ski-jacket` · **Bottoms** `shorts, half-tights, tights, compression-shorts, base-bottom` (thermal)`, joggers, bike-shorts` (padded)`, ski-pants` · **Gloves** `light-gloves, heavy-gloves, bike-gloves, ski-gloves` · **Socks** `socks, compression-socks, ski-socks` · **Shoes** `run-shoes, trail-shoes, gym-shoes, cleats, slides, ski-boots` · **Carry & tech** `run-vest` (hydration vest)`, flask, run-belt` (FlipBelt)`, handheld, race-belt, headlamp, reflective, lights, bike-lights, watch, hr` (heart rate)`, headphones, bag` · **Equipment** `skis, other` |
| `activities` | One or more of `run, gym` (Orangetheory too)`, bike, kickball, ski`. A piece is only suggested for the activities listed |
| `colorFamily` | The closet's list plus `red, orange, yellow, pink, purple, multi` |

Optional: `short` (2–3 word name for the What to wear cards, e.g. "Thermal mock neck"; also allowed in `shared`; add one whenever `name` is long) · `qty` (whole number above 1, for interchangeable duplicates kept as one entry) · `use` (shoes only: any of `easy, long, speed, race`) · `temp` (`[low, high]`, the feels-like °F range the owner likes it in; only from him) · `rain`, `reflective`, `favorite` (`true` or absent) · `fabric`, `note`, `source`, `hex`, `added`, `removed`.

- **Pieces used both ways** keep their one entry in `wardrobe.json`. Add `{ "id": "149", "type": "cap", "activities": ["run", "gym"] }` to `shared`. Edit their details in `wardrobe.json` only.
- **Removing:** `"removed": true`, as in the closet.
- **Feedback** like "too warm in the vest at 38°": set or narrow that piece's `temp`. If he's regularly too warm or too cold, change `prefs.runsWarm` (`5` = runs hot, `-5` = runs cold). `prefs.vestMiles` is the distance where the running vest replaces the belt.
- **Photos are public.** Reject any that show a face, an address, mail, or a race bib with a name.
- **AI image prompts:** `kitPrompt()` (Active) and `mockupPrompt()` (Build) share their wording through `imagePrompt()` in `app.js`; change shared wording there.
- **Pack is the one page that mixes both.** Bags hold closet ids and activewear ids (`a012`) side by side; gear shows as one "Activewear" group (`PK_BY` in `app.js`), and `packPrompt()` points the AI at both files. Laundry still shows only the shared pieces.

## Laundry & care

The **Laundry** page is simple buckets: wash cold / warm / hot / hand wash / dry clean only, each split by drying (dry low, dry medium, hang dry, lay flat). Care comes from `care.js`.

**`care` object** (only include what's actually known; blanks are fine):

| Key | Values |
|---|---|
| `source` (required) | `label` (read off the garment), `manufacturer` (maker's or retailer's listing; needs `url`), `unverified` |
| `text` | The label's exact wording, as printed. Don't paraphrase |
| `url` | Listing the care came from |
| `wash` | `machine`, `hand`, `dry-clean`, `no-wash` |
| `temp` | `cold`, `warm`, `hot` (not for dry-clean / no-wash) |
| `cycle` | `normal`, `permanent-press`, `gentle` |
| `dry` | `tumble`, `line`, `flat`, `none` (= do not tumble) |
| `heat` | `low`, `medium`, `high`, `none` (only with `dry: "tumble"`) |
| `bleach` | `any`, `non-chlorine`, `none` |
| `iron` | `low`, `medium`, `high`, `none` |
| `dryClean` | `ok`, `no` |
| `flags` | any of `wash-separately`, `like-colors`, `inside-out`, `close-zips`, `no-softener`, `garment-bag`, `reshape`, `remove-promptly` |
| `note` | Any other label instruction, or a caveat about the source |

Rules:
- **Store only what the label or maker says in `care`.** Don't write fabric-based guesses into `care`; leave unknown keys out.
- **Fabric fills the gaps at runtime.** `care.js` (`fromFabric`, `effective`) works out wash, temperature, cycle and drying from `fabric` (or fabric words in the name) using standard laundering practice, conservatively (the most delicate fiber sets the rule; tailoring, silk and wool coats/trousers go to the cleaner; wool knits are hand wash, lay flat). Label/maker fields always win; fabric only fills keys they leave out, and nothing is borrowed if the label names a different wash method. The page marks these "Based on fabric". Items with neither get typical care for their type (`typical`: ties and tailoring dry clean, jackets hang dry, knits lay flat, sweats inside out, everything else cold + dry low), marked "Typical". The owner won't read tags, so don't ask him to; improve care by adding a published `fabric` or maker care instead.
- **Edits from the site.** The page lets the owner edit care on his phone. Those edits stay in that browser until he taps *Copy for Claude* and pastes the result. To apply: for each entry set the item's `care` (or delete it when `care` is null), then validate and commit `Update care for <items>`.

**Shopping agents:** run `node scripts/care_profile.mjs` for the routine and `--candidate '<json>'` for a purchase. Without code, use the same logic: the routine is mostly what's in "Cold wash + tumble dry". Say plainly what a purchase adds ("This would add a hang-dry item", "dry clean only"). Treat care as a tradeoff unless the owner has made it a requirement (e.g. "must be dryer-safe"). If the listing has no verified care instructions, say so, then judge it from the fabric the same way `care.js` does and label that as fabric-based. While most items still have no `care`, say the routine is only partly known.

## Starter outfits (`data/outfits.json`)

An array of `{ id, name, occ, season?, temp?, weather?, items }` where `items` maps slots (`outer, jacket, mid, top, tie, bottom, belt, shoes, socks, watch`) to an item id, and `extra` to an array of ids. A suit goes in `jacket` with no `bottom`. Starter outfits should pass the site's style checks for their own `occ`/`season`/`temp`/`weather`. Ids start with `seed-`.

## Measurements (`data/measurements.json`)

Feeds the **Fit** page. The "Sizes that fit" table on that page is built live from `wardrobe.json` sizes, so it needs no edits here.

- Store lengths in **inches** (`"in": 31.5`, or a range `"in": [31, 32]`), weight in **pounds** (`"lb": 180`, `"approx": true` for "~"), height as total inches with `"format": "height"` (`"in": 74` shows 6′2″). Text-only values use `"value"`. The page converts to cm/kg itself; never store metric.
- Each row has exactly one of `in`, `lb` or `value`, plus a `label`.
- `summary` (top of the page, "At a glance"): a short list of `{label, text}` bullets about overall sizing. Keep it in sync when sizes change (e.g. a new shoe size or jacket size).
- Sections: `body.rows`, `garments[]` (each `{title, rows}`, flat garment measurements of things that fit well), `feet` (scan sizes and `traits` with positions 0–3 across a 3-step scale: 0–1 first box, 1–2 middle, 2–3 last), `properCloth` (`sizes`, `estimated`), plus text lists `notes` and `fitRules`.
- When the owner gives a new measurement, update the matching row (or add one), set `"updated"`, and validate. Keep each source's date accurate (`YYYY-MM` or `YYYY-MM-DD`); dates show on the page.

---

## Changing the site code

Only when asked. Then:

- **Bump the cache version** whenever `app.js` or `styles.css` changes: `const VERSION = "N"` in `app.js` **and** both `?v=N` in `index.html` (the validator checks they match). Otherwise browsers keep the old script against the new page.
- **Sync:** never put the sync key (`wardrobe.sync.v1`) in a backup, link, log or the repo, and never ask the owner for it. The Content-Security-Policy in `index.html` protects it: no inline scripts or `on…=` attributes, no outside scripts, and any new web service must be added to `connect-src`.
- **Anything new saved in localStorage** goes through `store()` (so failed saves are reported) and must be added to the backup: `makeBackup()`, `readBackup()`, `planRestore()` and `applyRestore()` in `app.js`. Don't rename existing keys without a migration.
- `GROUPS` and `SWATCH` in `app.js` must match `GROUPS` and `COLOR_FAMILIES` in `scripts/validate.mjs` (the validator checks this).
- **Keep the site hidden from search engines.** Every HTML page keeps the `robots`/`googlebot`/`bingbot` noindex meta tags and `<meta name="referrer" content="no-referrer">`; external links use `rel="noopener noreferrer nofollow"`. Don't add a sitemap, analytics, social/Open Graph tags, or links to the site from public pages.
- No build tools, frameworks or npm dependencies. Keep it plain files that GitHub Pages serves directly.
- **Run `node scripts/check_site.mjs` before pushing any site change; it must print `OK`.** When you add or fix a workflow, add a check for it there.
- Also look at it yourself: `python3 -m http.server 8000`, open `http://localhost:8000`, check the closet, build an outfit, hit both Surprise buttons, and look for console errors.

## Before you push: checklist

- [ ] `git pull` first
- [ ] Only `data/` and `images/` changed (unless a site change was requested)
- [ ] New item ids are unique, new photos exist at `images/<id>.webp`
- [ ] `"updated"` is today
- [ ] `node scripts/validate.mjs` prints `OK`
- [ ] For site changes, `node scripts/check_site.mjs` prints `OK`
- [ ] Commit message says what changed, in plain words
