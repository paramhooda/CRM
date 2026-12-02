"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { NeutralPill } from "@/components/crm/pills";
import { OptionSelect } from "@/components/crm/form";
import { api, errorMessage } from "@/client/api";
import { ROLE_LABEL, type ROLES } from "@/contracts/users";
import { teamUserIds } from "@/domain/scope";
import { cn } from "@/lib/utils";

type Person = { id: string; fullName: string; role: (typeof ROLES)[number]; title: string | null; managerId: string | null };

/**
 * The reporting tree: sales heads at the top, their teams nested under them, with a "Reports to" select on every
 * sales person so the admin reshapes a team in place. Presales and purchase have no reporting line and are listed
 * at the end. The server refuses a loop or a manager who is not a Sales Head or Admin.
 */
export function TeamTree({ rows }: { rows: Person[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState<string | null>(null);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const sales = rows.filter((r) => r.role === "SALES" || r.role === "SALES_HEAD");
  const children = (id: string) => sales.filter((r) => r.managerId === id).sort((a, b) => (a.role === b.role ? a.fullName.localeCompare(b.fullName) : a.role === "SALES_HEAD" ? -1 : 1));
  const hasManager = (r: Person) => !!r.managerId && byId.has(r.managerId);
  const roots = sales.filter((r) => r.role === "SALES_HEAD" && !hasManager(r)).sort((a, b) => a.fullName.localeCompare(b.fullName));
  const unassigned = sales.filter((r) => r.role === "SALES" && !hasManager(r)).sort((a, b) => a.fullName.localeCompare(b.fullName));
  const managers = rows.filter((r) => r.role === "SALES_HEAD" || r.role === "ADMIN");
  const teamSize = (id: string) => teamUserIds(rows, id).length;

  const move = async (person: Person, managerId: string | null) => {
    if (managerId === person.managerId) return;
    setSaving(person.id);
    try {
      await api.patch(`/admin/users/${person.id}`, { managerId });
      toast.success(managerId ? `${person.fullName} now reports to ${byId.get(managerId)?.fullName}` : `${person.fullName} reports to nobody`);
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  const Node = ({ person, depth }: { person: Person; depth: number }) => {
    const team = children(person.id);
    // Nobody can report to themselves or to someone in their own team: that would be a loop
    const below = new Set(teamUserIds(rows, person.id));
    const options = managers.filter((m) => m.id !== person.id && !below.has(m.id)).map((m) => ({ id: m.id, name: m.fullName }));
    return (
      <li className={cn(depth > 0 && "border-l border-border pl-4")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg py-1.5 pr-2 text-sm" data-slot="team-node">
          <span className="font-medium">{person.fullName}</span>
          {person.title && <span className="text-xs text-muted-foreground">{person.title}</span>}
          <NeutralPill>{ROLE_LABEL[person.role]}</NeutralPill>
          {person.role === "SALES_HEAD" && <span className="text-xs text-muted-foreground">{team.length === 0 ? "No direct reports" : `${teamSize(person.id)} in team`}</span>}
          <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            Reports to
            <span className="w-48"><OptionSelect value={hasManager(person) ? person.managerId : null} onChange={(v) => void move(person, v)} options={options} none="Nobody" disabled={saving === person.id} label={`Reports to for ${person.fullName}`} /></span>
          </span>
        </div>
        {team.length > 0 && <ul className="ml-3 flex flex-col">{team.map((c) => <Node key={c.id} person={c} depth={depth + 1} />)}</ul>}
      </li>
    );
  };

  const support = (role: "PRESALES" | "PURCHASE", title: string) => {
    const people = rows.filter((r) => r.role === role).sort((a, b) => a.fullName.localeCompare(b.fullName));
    if (!people.length) return null;
    return (
      <section className="rounded-xl border border-border bg-card p-4" aria-label={title}>
        <h2 className="mb-2 text-sm font-semibold">{title}</h2>
        <p className="mb-2 text-xs text-muted-foreground">No reporting line: they work the deals assigned to them.</p>
        <ul className="flex flex-col divide-y divide-border">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 py-1.5 text-sm"><span className="font-medium">{p.fullName}</span>{p.title && <span className="text-xs text-muted-foreground">{p.title}</span>}</li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-border bg-card p-4" aria-label="Sales team">
        <h2 className="mb-2 text-sm font-semibold">Sales team</h2>
        {roots.length === 0 ? <p className="text-sm text-muted-foreground">No sales head yet. Create one under Users and put the team under them.</p> : <ul className="flex flex-col">{roots.map((r) => <Node key={r.id} person={r} depth={0} />)}</ul>}
      </section>
      {unassigned.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4" aria-label="Not in a team">
          <h2 className="mb-2 text-sm font-semibold">Not in a team</h2>
          <p className="mb-2 text-xs text-muted-foreground">Sales people with no manager: only an admin sees their deals. Pick who they report to.</p>
          <ul className="flex flex-col">{unassigned.map((r) => <Node key={r.id} person={r} depth={0} />)}</ul>
        </section>
      )}
      {support("PRESALES", "Presales")}
      {support("PURCHASE", "Purchase")}
    </div>
  );
}
