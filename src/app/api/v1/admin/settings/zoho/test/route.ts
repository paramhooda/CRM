import { handle } from "@/server/http";
import { testZoho } from "@/server/zoho";

/** Proves the saved Zoho Books credentials with one call: the organisation's name comes back. */
export const POST = handle({ roles: ["ADMIN"], fn: () => testZoho() });
