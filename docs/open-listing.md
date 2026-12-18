# open-listing/v1

`listing.json` is a portable for-sale or wanted record. A published listing is available without an account at:

- `GET /l/:id` — the share page
- `GET /api/listings/:id/listing.json` — the file, with `Access-Control-Allow-Origin: *`
- `GET /schema/open-listing-v1.json` — the JSON Schema

The signed-in owner can also download the same public shape from `/api/deals/:id/listing.json` before or after publishing. Unpublished listings are not served on the public routes. A missing listing and an unpublished listing both respond as not found.

## What is in the file

`format` is `open-listing/v1`. The object has an id, a kind (`for-sale` or `wanted`), a title, a description, highlights, includes, photos, channels that have been marked posted, an agent block, and `updatedAt`. Price, when present, is whole US dollars and marked negotiable. Vehicle facts live under `item`.

The agent block says that DealDesk answers from the facts on the listing, that a person agrees the price and the meetup, and that the page does not offer shipping, deposits, or a phone number.

Photos are either an `https` URL you supplied or a `data:image/svg+xml` placeholder. The share page will not render any other image URL. Open Graph uses an `https` photo only.

## What is not in the file

These keys are rejected by `validateOpenListing` and by the JSON Schema (`additionalProperties: false`):

- `floor` — the least the seller will take
- `ceiling` — the most a buyer will pay
- `forWho` — a private note on a hunt
- `notes`, `comms`, `approvals`, `ownerNotes`

The account export (`hunt-account-export/v1`) uses this same listing object for each listing, and it drops the same private fields from hunts. A sentence in the export says they were left out. The numbers themselves are not in the file.

## Example

A full example is rendered on `/format`. The smallest listing is a title, a description, and a price. Channels you have not posted are omitted so the file does not advertise places the listing is not actually on.
