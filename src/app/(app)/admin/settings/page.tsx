import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActor } from "@/server/auth/actor";
import { publicSetting } from "@/server/services/settings";
import { salesPeopleFor } from "@/server/services/people";
import { PageHeader } from "@/components/crm/page-header";
import { SettingsForms } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const actor = await requireActor();
  if (actor.role !== "ADMIN") redirect("/");
  const [company, mail, alerts, ai, zoho, people] = await Promise.all([publicSetting(actor, "company"), publicSetting(actor, "mail"), publicSetting(actor, "alerts"), publicSetting(actor, "ai"), publicSetting(actor, "zoho"), salesPeopleFor(actor)]);
  return (
    <>
      <PageHeader title="Settings" description="Your company on quotes, the mail server the portal sends through, the alerts the team sees, the assistant, and Zoho Books for billings." />
      <SettingsForms company={company} mail={mail} alerts={alerts} ai={ai} zoho={zoho} people={people.map((p) => ({ id: p.id, fullName: p.fullName }))} adminEmail={actor.email} />
    </>
  );
}
