import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActor } from "@/server/auth/actor";
import { listUsers } from "@/server/services/users";
import { PageHeader } from "@/components/crm/page-header";
import { TeamTree } from "./team-tree";

export const metadata: Metadata = { title: "Team structure" };

/** The sales hierarchy as a tree, with each person's "Reports to" editable in place. Admin only. */
export default async function TeamPage() {
  const actor = await requireActor();
  if (actor.role !== "ADMIN") redirect("/");
  const { rows } = await listUsers(actor, false);
  return (
    <>
      <PageHeader title="Team structure" description="Who reports to whom. A team lead sees, reviews, approves for and targets exactly the people under them. Change a person's manager here or under Users." />
      <TeamTree rows={rows.map((r) => ({ id: r.id, fullName: r.fullName, role: r.role, title: r.title, managerId: r.managerId }))} />
    </>
  );
}
