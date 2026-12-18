export interface LegalSection { id: string; heading: string; paragraphs: string[] }

export const PRIVACY: LegalSection[] = [
  {
    id: "who",
    heading: "What this is",
    paragraphs: [
      "DealDesk is a buy/sell desk for one person. You describe something you want to buy, or you write a listing you want to sell. This page says what the software stores and what other people can see.",
      "This is a plain-language explanation, not a lawyer's privacy policy and not legal advice.",
    ],
  },
  {
    id: "account",
    heading: "Your account",
    paragraphs: [
      "When you sign up, DealDesk stores your email, a scrypt hash of your password, a hash of a recovery code, and the name you type. DealDesk does not keep the password or the recovery code themselves.",
      "A session cookie (hunt_session) keeps you signed in for up to 30 days. It is HttpOnly. Sign out deletes that session. Delete account deletes the user row and the hunts, listings, notes, and sessions that belong to it.",
    ],
  },
  {
    id: "private",
    heading: "What stays private",
    paragraphs: [
      "Your hunts, the private ceiling (the most you will pay), the private floor (the least you will take), notes, inquiries, and the name of who a hunt is for are visible only in your signed-in desk.",
      "Those fields are not included in listing.json, in the public share page, or in the account export file. The export leaves them out on purpose so a file you hand to someone else cannot leak your bottom line.",
    ],
  },
  {
    id: "public",
    heading: "What becomes public",
    paragraphs: [
      "A listing is private until you publish it. After you publish, anyone with the link can open the share page and the listing.json file. That includes the title, asking price, description, location text you wrote, photos you attached, and vehicle facts you entered.",
      "Do not put a phone number, a street address, or your floor in the description. DealDesk does not strip words you typed. It only guarantees that the private fields themselves are not copied onto the public page.",
    ],
  },
  {
    id: "sources",
    heading: "Where candidate listings come from",
    paragraphs: [
      "DealDesk does not scrape Facebook, Craigslist, KSL, OfferUp, or any other classifieds site. A candidate appears because you pasted it, because you loaded the fictional sample, or because someone sent an inquiry to a listing you published.",
      "Every card says which of those it is.",
    ],
  },
  {
    id: "nhtsa",
    heading: "VIN checks",
    paragraphs: [
      "The check digit is calculated on the server from the VIN you typed. Nothing leaves DealDesk for that math.",
      "If live recalls are enabled, DealDesk sends that VIN to NHTSA's public vPIC and recalls APIs and shows their response. NICB and NMVTIS are not connected. DealDesk does not buy vehicle-history reports.",
      "The value range is a small depreciation sketch in this app. It is not Kelley Blue Book. The KBB link only opens KBB's own site.",
    ],
  },
  {
    id: "logs",
    heading: "Rate limits",
    paragraphs: [
      "Sign-in and write requests are counted so one client cannot hammer the app. The counter key is a hash of the client address plus the route group, kept only for the current window.",
    ],
  },
  {
    id: "sale",
    heading: "No sale of data",
    paragraphs: [
      "DealDesk does not sell personal information, and it does not run advertising. There is no third-party analytics script on these pages.",
    ],
  },
];

export const TERMS: LegalSection[] = [
  {
    id: "tool",
    heading: "A tool, not a dealer",
    paragraphs: [
      "DealDesk helps you keep a hunt or a listing organized. It is not a licensed dealer, broker, escrow, insurer, or title company. It does not buy or sell anything for you.",
      "You are responsible for what you publish and for checking any vehicle, title, and person yourself.",
    ],
  },
  {
    id: "decisions",
    heading: "DealDesk does not make the deal",
    paragraphs: [
      "DealDesk does not agree to a price, a meetup, or a payment. It does not message buyers or sellers on its own. It does not post to other sites.",
      "Screening is a set of rules over text you pasted or an inquiry you received. It can miss a scam and it can flag an honest note. You decide.",
    ],
  },
  {
    id: "estimates",
    heading: "Estimates and checklists",
    paragraphs: [
      "Value ranges are a rough sketch, not an appraisal. Recall results, when live, come from NHTSA and can be incomplete. The Utah checklist is general information about public DMV guidance, not legal advice, and it can go out of date. Other states are not included until a module is added.",
      "The printable bill of sale is a worksheet lined up with Utah form TC-843. Sign the official form.",
    ],
  },
  {
    id: "acceptable",
    heading: "Acceptable use",
    paragraphs: [
      "Do not use DealDesk to scam, to harass, or to publish someone else's private information. Do not try to read another person's account.",
      "The operator of this instance may close an account that is being used to defraud people. Deleting your own account removes your hunts and listings, including public pages.",
    ],
  },
  {
    id: "account",
    heading: "Accounts",
    paragraphs: [
      "You need an email and a password of at least 10 characters. The recovery code is shown once. Without it, and without an email provider connected to this instance, a lost password cannot be reset.",
      "There is no warranty. The software is provided as-is. These terms are a plain-language agreement between you and the person who operates the DealDesk instance you are using.",
    ],
  },
];

export const FORMAT_PAGE = {
  title: "listing.json",
  lede: "Every published listing has a machine-readable twin. The format is open-listing/v1. Private fields are not in it.",
  paragraphs: [
    "GET /api/listings/:id/listing.json returns the public listing when the share page is published. GET /schema/open-listing-v1.json returns the JSON Schema.",
    "The file includes the title, asking price, description, location text, highlights, photos, vehicle facts you entered, and a short policy. It does not include floor, ceiling, notes, inquiries, your email, or your recovery code.",
    "An account export (hunt-account-export/v1) is the same idea for everything you can download: hunts without the ceiling, listings as open-listing files. Import it into another DealDesk instance. You will be asked to set a private floor and ceiling again, because those numbers are not in the file.",
    "DealDesk does not fetch other people's listings from the web. A candidate you pasted can be downloaded in the same shape from your desk, marked as something you observed.",
  ],
};
