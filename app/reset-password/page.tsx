import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/password-recovery-form";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ token?: string }> };
export default async function ResetPasswordPage({ searchParams }: Props) {
  if (await getCurrentUser()) redirect("/calendar/2027");
  const params = await searchParams;
  const token = params.token ?? "";
  return <ResetPasswordForm token={token} />;
}
