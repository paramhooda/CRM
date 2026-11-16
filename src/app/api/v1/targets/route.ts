import { handle } from "@/server/http";
import { fiscalYearQuery } from "@/contracts/targets";
import { listCards } from "@/server/services/targets";
import { fiscalYearOf } from "@/domain/fiscal";

/** Every sales person in scope for the fiscal year, with the headline numbers of their target card. */
export const GET = handle({
  roles: ["ADMIN", "SALES_HEAD", "SALES"],
  query: fiscalYearQuery,
  fn: ({ actor, query }) => listCards(actor, query.fiscal_year ?? fiscalYearOf(new Date())),
});
