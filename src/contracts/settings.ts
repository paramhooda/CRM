import { z } from "zod";
import { email, gstin, optionalText, pincode, trimmed } from "./common";

/** Admin-set configuration, one JSON value per key. Secrets (`password`, `apiKey`) are write-only over the API. */
export const SETTING_KEYS = ["company", "mail", "alerts", "ai", "zoho"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const companySchema = z.object({
  name: trimmed(120),
  addressLine: optionalText(200),
  city: optionalText(80),
  state: optionalText(80),
  pincode: pincode.nullable().optional().or(z.literal("").transform(() => null)),
  gstin: gstin.nullable().optional().or(z.literal("").transform(() => null)),
  phone: optionalText(40),
  email: email.nullable().optional().or(z.literal("").transform(() => null)),
  website: optionalText(120),
  /** Printed under the lines of every quote: validity, delivery, payment terms. */
  quoteTerms: optionalText(2000),
});

export const mailSchema = z.object({
  host: optionalText(200),
  port: z.number().int().min(1).max(65535).default(587),
  /** TLS from the first byte (465); otherwise STARTTLS is used when the server offers it. */
  secure: z.boolean().default(false),
  user: optionalText(200),
  /** Write-only: omitted keeps the stored password, an empty string clears it. */
  password: z.string().max(500).optional(),
});

/** Every alert starts off; the owner switches on what matches the process. */
export const alertsSchema = z.object({
  /** Home tiles and BU rows turn amber when expected GM is below this; null = off. */
  gmAmberBelowPct: z.number().min(0).max(100).nullable().default(null),
  /** Pipeline review flags a deal with no change for this many days; null = off. */
  quietDays: z.number().int().min(1).max(365).nullable().default(null),
  stuck: z.boolean().default(false),
  closeDatePassed: z.boolean().default(false),
  commitWithoutProposal: z.boolean().default(false),
  noNextStep: z.boolean().default(false),
});

export const aiSchema = z.object({
  /** Write-only: omitted keeps the stored key, an empty string clears it. */
  apiKey: z.string().max(300).optional(),
  model: trimmed(80).default("gpt-4o-mini"),
});

/** Zoho Books: where the billings behind the target cards come from. Credentials are write-only. */
export const zohoSchema = z.object({
  /** Zoho data centre: accounts.zoho.<region> and www.zohoapis.<region> */
  region: z.enum(["in", "com", "eu", "au", "jp", "ca", "sa"]).default("in"),
  organizationId: optionalText(40),
  clientId: optionalText(200),
  /** Write-only: omitted keeps the stored secret, an empty string clears it. */
  clientSecret: z.string().max(300).optional(),
  /** Write-only, same rule. A refresh token with ZohoBooks.invoices.READ and ZohoBooks.settings.READ scope. */
  refreshToken: z.string().max(500).optional(),
  /** The invoice or line-item custom field (API name or label) that holds the business unit; its values match the CRM's BU names. */
  buField: trimmed(80).default("cf_business_unit"),
  /** Zoho salesperson name → CRM user id, for people whose Zoho name differs from their CRM name. */
  salespeople: z.record(z.string().max(120), z.string().uuid()).default({}),
  /** Written by the sync, not by the form. */
  lastSyncAt: z.string().nullable().optional(),
  lastSyncNote: z.string().max(2000).nullable().optional(),
});
export type ZohoConfig = z.infer<typeof zohoSchema>;

export const SETTING_SCHEMAS = { company: companySchema, mail: mailSchema, alerts: alertsSchema, ai: aiSchema, zoho: zohoSchema } as const;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>;
export type AlertConfig = z.infer<typeof alertsSchema>;

export const SETTING_DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  company: { name: "Progression", addressLine: null, city: null, state: null, pincode: null, gstin: null, phone: null, email: null, website: null, quoteTerms: "Prices are in INR and exclusive of GST, which is extra as applicable. Delivery and payment terms as agreed." },
  mail: { host: null, port: 587, secure: false, user: null },
  alerts: { gmAmberBelowPct: null, quietDays: null, stuck: false, closeDatePassed: false, commitWithoutProposal: false, noNextStep: false },
  ai: { model: "gpt-4o-mini" },
  zoho: { region: "in", organizationId: null, clientId: null, buField: "cf_business_unit", salespeople: {}, lastSyncAt: null, lastSyncNote: null },
};

/** Which fields of a key are secrets: never returned, redacted in the audit log. */
export const SECRET_FIELDS: Partial<Record<SettingKey, string[]>> = { mail: ["password"], ai: ["apiKey"], zoho: ["clientSecret", "refreshToken"] };
