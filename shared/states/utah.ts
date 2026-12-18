import type { Side, Vehicle } from "../types.js";
import type { BillOfSaleInput, CheckItem, CheckSection, CloseModule } from "./types.js";

const DMV = "https://dmv.utah.gov/other-services-overview/buying-selling/responsibilities/";

function vehicleChecklist(side: Side, vehicle: Vehicle | undefined, asOfYear: number): CheckSection[] {
  const needsOdo = vehicle ? asOfYear - vehicle.year < 20 && !vehicle.ohv : true;
  const paperwork: CheckItem[] = [
    { id: "title", text: "Negotiable title signed by every owner listed (\"and\" means both sign). VIN on the title matches the vehicle.", why: "Utah law: the seller must deliver the signed title within 48 hours. Best practice is to hand it over at the sale.", link: DMV },
    { id: "lien", text: "Title shows no lienholder, or a lien release is in hand." },
  ];
  if (needsOdo) paperwork.push({ id: "odo", text: "Odometer disclosure (form TC-891) signed by seller and buyer.", why: "Required unless the vehicle is 20 or more model years old, or it is an off-highway vehicle.", link: "https://dmv.utah.gov/wp-content/uploads/forms/tc-891.pdf" });
  paperwork.push({ id: "bos", text: "Bill of sale (form TC-843) in ink: names, addresses, signatures, VIN, price, trade-in, and net price.", why: "The DMV uses a proper bill of sale for sales tax. Without one it can use fair market value.", link: "https://dmv.utah.gov/wp-content/uploads/forms/tc-843.pdf" });
  if (vehicle?.ohv) paperwork.push({ id: "ohv", text: "OHV: transfer the Utah OHV registration (decal). Street use needs street-legal registration, insurance, and inspection.", link: "https://recreation.utah.gov/off-highway-vehicles/ohv-registration-and-permits/" });

  const after: CheckItem[] = side === "buy"
    ? [
        { id: "reg", text: "Registration deadline: do not drive it on public roads until it is titled in your name or you hold a temporary permit.", link: "https://dmv.utah.gov/register/temporary-permits/" },
        { id: "tax", text: "Sales tax: the buyer pays it at the DMV when titling, on the bill-of-sale net price. A private seller does not collect it.", link: DMV },
        { id: "ins", text: "Insurance is active before anyone drives away." },
      ]
    : [
        { id: "plates", text: "Keep your plates. In Utah the plates stay with the seller (Utah Code 41-1a-701)." },
        { id: "tax-s", text: "Sales tax: a private seller does not collect it. The buyer pays at the DMV.", link: DMV },
        { id: "copy", text: "Photograph the signed title, the bill of sale, and the buyer's ID. Cancel insurance only after the transfer." },
        { id: "upp", text: "Optional: Utah Person-to-Person online transfer when the record qualifies.", link: "https://dmv.utah.gov/other-services-overview/buying-selling/" },
      ];

  const payment: CheckItem[] = side === "buy"
    ? [
        { id: "ppi", text: "Have a mechanic inspect it, including a cold start. On a high-mile engine, ask for a compression test." },
        { id: "pay", text: "Pay only after the title is in hand. Cashier's check from your bank, or a transfer inside a bank. No deposits sight-unseen." },
      ]
    : [
        { id: "cash", text: "Count cash at a bank, or call the issuing bank to verify a cashier's check. No overpayments and no shippers." },
      ];

  const meetup: CheckItem[] = [
    { id: "place", text: "Meet at a police-station safe-exchange zone or a bank lobby, in daylight." },
    { id: "buddy", text: "Bring someone. Tell a friend the time and the place." },
    { id: "id", text: "Match photo ID to the name on the title." },
    { id: "drive", text: "On a test drive the seller rides along, and the buyer shows a license and insurance." },
    { id: "nopii", text: "The share page does not include a phone number or a street address. You decide what to share, in person." },
  ];

  return [
    { id: "paper", title: "Title and paperwork", items: paperwork },
    { id: "pay", title: side === "buy" ? "Inspect and pay" : "Get paid", items: payment },
    { id: "after", title: side === "buy" ? "Register, tax, and insure" : "After the sale", items: after },
    { id: "meet", title: "Meetup", items: meetup },
  ];
}

export function billOfSale(b: BillOfSaleInput): string {
  const net = b.price - (b.tradeInAllowance ?? 0);
  const v = b.vehicle;
  const usd = (n: number) => "$" + n.toLocaleString("en-US");
  return [
    "UTAH BILL OF SALE — fields lined up with DMV form TC-843",
    "This is a worksheet. Sign the official form: https://dmv.utah.gov/wp-content/uploads/forms/tc-843.pdf",
    "Date of sale: " + b.date,
    "",
    "VEHICLE",
    "Year / make / model: " + [v.year, v.make, v.model, v.trim].filter(Boolean).join(" "),
    "VIN: " + (v.vin ?? "________________"),
    "Odometer: " + (b.odometer ?? v.miles ?? "______") + " miles",
    "Title status: " + v.titleStatus,
    "",
    "SELLER: " + (b.sellerName || "________________") + " — " + (b.sellerAddress || "________________"),
    "BUYER: " + (b.buyerName || "________________") + " — " + (b.buyerAddress || "________________"),
    "",
    "Purchase price: " + usd(b.price),
    "Trade-in: " + (b.tradeIn || "none") + "    Allowance: " + usd(b.tradeInAllowance ?? 0),
    "Net purchase price: " + usd(net),
    "",
    "Sold as-is. No warranty, expressed or implied.",
    "Seller signature: ______________________    Buyer signature: ______________________",
  ].join("\n");
}

export const utah: CloseModule = {
  code: "UT",
  name: "Utah",
  checklist: vehicleChecklist,
  billOfSale,
};
