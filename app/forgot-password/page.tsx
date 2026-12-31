import { db } from "@/lib/db/client";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/password-recovery-form";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export default async function ForgotPasswordPage() {
  if (await getCurrentUser(db)) redirect("/calendar/2027");
  return <ForgotPasswordForm opaqueRecoveryEnabled={process.env.OPAQUE_PROTOTYPE_ENABLED === "true"} />;
}
