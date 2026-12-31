import { db } from "@/lib/db/client";
import { redirect } from "next/navigation";
import AuthForm from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";
import { sessionRedirectSchema } from "@/lib/schemas/calendar";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ next?: string }> };
export default async function RegisterPage({ searchParams }: Props) {
  const user = await getCurrentUser(db);
  if (user) redirect(user.role === "ADMIN" ? "/admin/holidays" : "/calendar/2027");
  const params = await searchParams;
  const parsed = sessionRedirectSchema.safeParse(params.next ?? "/calendar/2027");
  return <AuthForm mode="register" nextPath={parsed.success ? parsed.data : "/calendar/2027"} />;
}
