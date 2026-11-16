import { redirect } from "next/navigation";
import { requireActor } from "@/server/auth/actor";

/** Admin screens are for administrators and, for their team, sales heads (each page checks what it needs). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  if (actor.role !== "ADMIN" && actor.role !== "SALES_HEAD") redirect("/");
  return children;
}
