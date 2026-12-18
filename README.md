# DealDesk

DealDesk is a buy-and-sell classifieds and deal-hunting desk for one person. You keep one card on screen, swipe through every photo, and decide with a button.

A hunt is something you want to buy. A listing is something you want to sell. A new account starts empty. DealDesk does not scrape Facebook, Craigslist, KSL, OfferUp, or any other site. You can load one fictional sample hunt, labeled as made up.

## Features

- **Swipeable photo feed.** Scroll, drag, or use the arrow keys through every photo on a card. A counter and dots show where you are. Swiping changes the photo, not the card.
- **Save and Remove.** A heart saves the card. Remove takes it out of the pile, with Undo for 6 seconds. Filter by New, Kept, Passed, or All.
- **Saved searches.** Edit a hunt in place: title, keywords, prices, radius, categories, and sources. Pause it or delete it, and undo a delete.
- **eBay sell draft.** On the Sell tab, List on eBay opens a drawer with an 80-character title, Buy It Now, Best Offer, shipping or local pickup, condition, and copy buttons. DealDesk drafts the fields and links you to eBay. It does not post the listing.
- **Light and dark.** The theme follows your system until you choose Light or Dark.
- **A share page only when you publish.** The private ceiling, floor, and minimum price stay in your account. They are not on the share page, not in `listing.json`, and not in the account export.

## Run it locally

Node 22 or newer.

```bash
npm install
npm run dev
```

The web app is at http://127.0.0.1:5173 and the API at http://127.0.0.1:5180.

Without `DATABASE_URL`, DealDesk stores data in an embedded Postgres directory at `data/pglite`. Set `DATABASE_URL` to use your own Postgres. Copy `.env.example` for the other settings. Do not commit a real `.env`.

```bash
npm run verify
```

That typechecks, lints, runs the tests, builds, and smoke-tests the production server against a temporary embedded database.

## Production

```bash
npm run build
npm start
```

That serves the built app and the API on `0.0.0.0` and `PORT` (default `5180`). See [docs/self-host.md](docs/self-host.md). Health checks are `GET /health` and `GET /api/health`.

## Privacy

`/privacy` and `/terms` are plain-language pages in the app. Your hunts and private prices are visible only to you. A published listing shows only the fields you put on it. Passwords and recovery codes are stored as hashes. DealDesk does not sell data and does not load third-party analytics.

The value numbers are a depreciation sketch, not Kelley Blue Book. NHTSA recalls are queried live only when `HUNT_LIVE_NHTSA` is not `0`, and that request sends the VIN to NHTSA.
