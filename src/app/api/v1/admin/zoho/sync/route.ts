import { z } from "zod";
import { handle } from "@/server/http";
import { syncZoho } from "@/server/services/billings";

/** Pulls invoices changed since a date (default: the last sync, else the start of the fiscal year) into billings. */
export const POST = handle({
  roles: ["ADMIN"],
  body: z.object({ since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).default({}),
  fn: ({ actor, body, requestId }) => syncZoho(actor, { since: body.since ?? null }, requestId),
});
