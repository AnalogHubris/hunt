import type { AccountExport } from "../shared/export.js";
import type { AppState, Deal, FeedCard, PublicUser } from "../shared/types.js";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  headers.set("x-hunt-client", "1");
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const text = await response.text();
  let data: { error?: string } = {};
  if (text) {
    try { data = JSON.parse(text) as { error?: string }; }
    catch { throw new ApiError(response.status, response.ok ? "Unexpected response" : "Request failed"); }
  }
  if (!response.ok) throw new ApiError(response.status, data.error ?? "Request failed");
  return data as T;
}

const post = (body?: unknown) => ({ method: "POST", body: JSON.stringify(body ?? {}) });

export const api = {
  me: () => request<PublicUser>("/api/me"),
  state: () => request<AppState>("/api/state"),
  signup: (body: { email: string; password: string; displayName: string }) =>
    request<{ user: PublicUser; recoveryCode: string }>("/api/auth/signup", post(body)),
  login: (body: { email: string; password: string }) => request<{ user: PublicUser }>("/api/auth/login", post(body)),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", post({})),
  recover: (body: { email: string; code: string; password: string }) => request<{ user: PublicUser }>("/api/auth/recover", post(body)),
  deleteAccount: () => request<{ ok: boolean }>("/api/me", { method: "DELETE", body: JSON.stringify({ confirm: "DELETE" }) }),
  exportData: () => request<AccountExport>("/api/export"),
  createHunt: (body: unknown) => request<Deal>("/api/hunts", post(body)),
  createListing: (body: unknown) => request<Deal>("/api/listings", post(body)),
  loadSample: () => request<Deal>("/api/sample", post({})),
  patchDeal: (id: string, body: unknown) => request<Deal>("/api/deals/" + id, { method: "PATCH", body: JSON.stringify(body) }),
  restoreHunt: (body: unknown) => request<Deal>("/api/hunts/restore", post(body)),
  ebayStatus: () => request<{ clientConfigured: boolean; autoPosted: boolean; status: string; sellUrl: string }>("/api/integrations/ebay"),
  deleteDeal: (id: string) => request<{ ok: boolean }>("/api/deals/" + id, { method: "DELETE" }),
  addCard: (id: string, body: unknown) => request<FeedCard>("/api/deals/" + id + "/cards", post(body)),
  patchCard: (dealId: string, cardId: string, body: unknown) =>
    request<FeedCard>("/api/deals/" + dealId + "/cards/" + cardId, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCard: (dealId: string, cardId: string) => request<FeedCard>("/api/deals/" + dealId + "/cards/" + cardId, { method: "DELETE" }),
  restoreCard: (dealId: string, cardId: string) => request<FeedCard>("/api/deals/" + dealId + "/cards/" + cardId + "/restore", post({})),
  requestApproval: (dealId: string, action: string, cardId?: string) =>
    request<{ id: string }>("/api/deals/" + dealId + "/approvals", post({ action, cardId })),
  decide: (dealId: string, approvalId: string, status: "approved" | "declined") =>
    request<unknown>("/api/deals/" + dealId + "/approvals/" + approvalId, post({ status })),
  note: (dealId: string, text: string, cardId?: string) => request<unknown>("/api/deals/" + dealId + "/notes", post({ text, cardId })),
  trust: (vin: string, query: Record<string, string>) => request<import("../shared/trust.js").TrustReport>("/api/trust/" + encodeURIComponent(vin) + "?" + new URLSearchParams(query)),
  listingJson: (path: string) => request<unknown>(path),
  sendFeedback: (body: { kind: string; note: string; contact?: string }) => request<{ id: string; ok: boolean }>("/api/feedback", post(body)),
  feedbackList: () => request<{ items: { id: string; kind: string; note: string; contact?: string; createdAt: string }[] }>("/api/feedback"),
};
