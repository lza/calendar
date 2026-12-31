import { db } from "@/lib/db/client";
import { redirect } from "next/navigation";
import AuthForm from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";
import { sessionRedirectSchema } from "@/lib/schemas/calendar";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ next?: string; registered?: string }> };
export default async function LoginPage({ searchParams }: Props) {
  const user = await getCurrentUser(db);
  if (user) redirect(user.role === "ADMIN" ? "/admin/holidays" : "/calendar/2027");
  const params = await searchParams;
  const parsed = sessionRedirectSchema.safeParse(params.next ?? "/calendar/2027");
  return (
    <AuthForm
      mode="login"
      nextPath={parsed.success ? parsed.data : "/calendar/2027"}
      registeredNotice={params.registered === "1"}
      opaquePrototypeEnabled={process.env.OPAQUE_PROTOTYPE_ENABLED === "true"}
    />
  );
}
