import { redirect } from "next/navigation";

/** "My work" became "Needs you", one page for every role; old links still land there. */
export default function MyWorkPage() {
  redirect("/needs-you");
}
