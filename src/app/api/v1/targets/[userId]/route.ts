import { handle } from "@/server/http";
import { fiscalYearQuery, targetCardSchema } from "@/contracts/targets";
import { getCard, putCard } from "@/server/services/targets";
import { fiscalYearOf } from "@/domain/fiscal";

/** One person's target card for the fiscal year (own card for a rep; the team for a manager). */
export const GET = handle({
  roles: ["ADMIN", "SALES_HEAD", "SALES"],
  query: fiscalYearQuery,
  fn: ({ actor, params, query }) => getCard(actor, params.userId!, query.fiscal_year ?? fiscalYearOf(new Date())),
});

/** Creates or replaces the card: the pool and every line. Managers only, within their team. */
export const PUT = handle({
  roles: ["ADMIN", "SALES_HEAD"],
  query: fiscalYearQuery,
  body: targetCardSchema,
  fn: ({ actor, params, query, body, requestId }) => putCard(actor, params.userId!, query.fiscal_year ?? fiscalYearOf(new Date()), body, requestId),
});
