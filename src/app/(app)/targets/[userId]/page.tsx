import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActor } from "@/server/auth/actor";
import { getCard } from "@/server/services/targets";
import { NotFound } from "@/server/errors";
import { can } from "@/domain/permissions";
import { fiscalYearOf } from "@/domain/fiscal";
import { PageHeader } from "@/components/crm/page-header";
import { Button } from "@/components/ui/button";
import { FySelect } from "../fy-select";
import { TargetCardEditor } from "./target-card";

export const metadata: Metadata = { title: "Target card" };

/** One person's variable-pay target card: the plan, the actuals and the payout, laid out as the owner's sheet. */
export default async function TargetCardPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ fy?: string }> }) {
  const actor = await requireActor();
  if (!can(actor.role, "targets.view")) redirect("/");
  const { userId } = await params;
  const { fy } = await searchParams;
  const current = fiscalYearOf(new Date());
  const fiscalYear = fy && /^\d{4}$/.test(fy) ? Number(fy) : current;
  let data: Awaited<ReturnType<typeof getCard>>;
  try {
    data = await getCard(actor, userId, fiscalYear);
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
  const canSet = can(actor.role, "targets.set");
  return (
    <>
      <PageHeader
        title={data.user.fullName}
        description={`Variable pay target card · ${data.fyLabel}${data.user.manager ? ` · reports to ${data.user.manager}` : ""}. Amounts in ₹ lakh.`}
        actions={<><FySelect fiscalYear={fiscalYear} years={[current - 1, current, current + 1]} />{canSet && <Button asChild variant="outline" size="sm"><Link href={`/targets?fy=${fiscalYear}`}><ArrowLeft /> All cards</Link></Button>}</>}
      />
      <TargetCardEditor userId={userId} fiscalYear={fiscalYear} initial={data.card} isLeader={data.isLeader} canSet={canSet} />
    </>
  );
}
