import { z } from "zod";
import { handle } from "@/server/http";
import { listBillings } from "@/server/services/billings";
import { fiscalYearOf } from "@/domain/fiscal";

/** Billing rows (from Zoho Books) behind the target cards, for people in the actor's scope. */
export const GET = handle({
  roles: ["ADMIN", "SALES_HEAD", "SALES"],
  query: z.object({ user_id: z.string().uuid().optional(), fiscal_year: z.coerce.number().int().min(2020).max(2100).optional() }),
  fn: ({ actor, query }) => listBillings(actor, { userId: query.user_id, fiscalYear: query.fiscal_year ?? fiscalYearOf(new Date()) }),
});
