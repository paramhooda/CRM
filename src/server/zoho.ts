import "server-only";
import { AppError } from "./errors";
import { getSetting } from "./services/settings";
import type { ZohoConfig } from "@/contracts/settings";
import type { ZohoInvoice } from "@/domain/billing";

/**
 * Zoho Books, through its REST API with an OAuth refresh token the admin saves under Settings. Nothing here
 * decides anything: it fetches invoices and the organisation's name, and reports plainly when Zoho is not set
 * up (409 ZOHO_OFF) or does not answer (502 ZOHO_FAILED).
 */
export async function zohoConfig(): Promise<(ZohoConfig & { clientSecret: string; refreshToken: string; organizationId: string; clientId: string }) | null> {
  const z = await getSetting("zoho");
  const secret = (z as { clientSecret?: string }).clientSecret;
  const refresh = (z as { refreshToken?: string }).refreshToken;
  if (!z.organizationId || !z.clientId || !secret || !refresh) return null;
  return { ...z, clientSecret: secret, refreshToken: refresh, organizationId: z.organizationId, clientId: z.clientId };
}

const off = () => new AppError(409, "ZOHO_OFF", "Zoho Books is not connected. An administrator adds the organisation id, client id, client secret and refresh token under Settings.");
const failed = (why: string) => new AppError(502, "ZOHO_FAILED", `Zoho Books did not answer: ${why}`);

let token: { value: string; expiresAt: number; key: string } | null = null;

/** An access token from the refresh token, kept in memory until it expires. */
async function accessToken(cfg: NonNullable<Awaited<ReturnType<typeof zohoConfig>>>): Promise<string> {
  const key = `${cfg.clientId}:${cfg.refreshToken.slice(-8)}`;
  if (token && token.key === key && token.expiresAt > Date.now() + 60_000) return token.value;
  const body = new URLSearchParams({ refresh_token: cfg.refreshToken, client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "refresh_token" });
  let res: Response;
  try {
    res = await fetch(`https://accounts.zoho.${cfg.region}/oauth/v2/token`, { method: "POST", body, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw failed(e instanceof Error ? e.message : "no connection");
  }
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !json.access_token) throw failed(json.error ?? `token request answered ${res.status}`);
  token = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000, key };
  return token.value;
}

async function call<T>(cfg: NonNullable<Awaited<ReturnType<typeof zohoConfig>>>, path: string, params: Record<string, string> = {}): Promise<T> {
  const t = await accessToken(cfg);
  const url = new URL(`https://www.zohoapis.${cfg.region}/books/v3/${path}`);
  url.searchParams.set("organization_id", cfg.organizationId);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${t}` }, signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw failed(e instanceof Error ? e.message : "no connection");
  }
  const json = (await res.json().catch(() => ({}))) as T & { code?: number; message?: string };
  if (!res.ok || (json.code !== undefined && json.code !== 0)) throw failed(json.message ?? `answered ${res.status}`);
  return json;
}

/** One cheap call that proves the credentials: the organisation's name. */
export async function testZoho(): Promise<{ organisation: string }> {
  const cfg = await zohoConfig();
  if (!cfg) throw off();
  const r = await call<{ organization?: { name?: string } }>(cfg, `organizations/${cfg.organizationId}`);
  return { organisation: r.organization?.name ?? cfg.organizationId };
}

/** Every invoice changed since `since` (ISO date), with its line items; drafts and voids are left out. */
export async function fetchInvoices(since: string, onPage?: (n: number) => void): Promise<ZohoInvoice[]> {
  const cfg = await zohoConfig();
  if (!cfg) throw off();
  const out: ZohoInvoice[] = [];
  for (let page = 1; page <= 200; page++) {
    const r = await call<{ invoices?: ZohoInvoice[]; page_context?: { has_more_page?: boolean } }>(cfg, "invoices", { page: String(page), per_page: "200", last_modified_time: since, sort_column: "date" });
    const list = (r.invoices ?? []).filter((i) => !["draft", "void"].includes((i.status ?? "").toLowerCase()));
    for (const i of list) {
      const d = await call<{ invoice?: ZohoInvoice }>(cfg, `invoices/${i.invoice_id}`);
      if (d.invoice) out.push(d.invoice);
    }
    onPage?.(out.length);
    if (!r.page_context?.has_more_page) break;
  }
  return out;
}

export const zohoEnabled = async () => !!(await zohoConfig());
