import type { Comm } from "./types.js";

/** Rule-based first pass. A model can replace this behind the same signature. Nothing is sent to the other person. */
export function screenMessage(text: string, ask?: number, floor?: number): { screen: Comm["screen"]; reason: string } {
  const t = text.toLowerCase();
  if (/(cashier'?s? check|money order|shipper|shipping|pick ?up|my (agent|cousin|driver)|overpay|extra for|gift card|verification code|wire|crypto|send me your (email|number|zelle)|out of (town|the country)|western union)/.test(t)) {
    return { screen: "scam", reason: "Remote payment, shipper, or a request to move the conversation off the listing. Do not share codes or contact details." };
  }
  const m = t.replace(/,/g, "").match(/\$?\s?(\d{3,7})(?!\s?(miles|mi\b|k\b|v\b))/);
  if (m && ask) {
    const offer = Number(m[1]);
    const minimum = floor ?? Math.round(ask * 0.85);
    if (offer < minimum) {
      return { screen: "lowball", reason: "Offer $" + offer.toLocaleString("en-US") + " is below your private minimum. You decide whether to answer. DealDesk will not counter." };
    }
    return { screen: "legit", reason: "Offer $" + offer.toLocaleString("en-US") + " is at or above your private minimum. It still needs your approval." };
  }
  if (/(see it|come by|look at|test drive|saturday|sunday|today|tomorrow|this weekend|meet in person)/.test(t)) {
    return { screen: "legit", reason: "They want to see it in person. You choose the time and a public place." };
  }
  return { screen: "question", reason: "A question. Answer only with facts you already put on the listing." };
}
