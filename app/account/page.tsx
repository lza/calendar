import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import AccountSettings from "@/components/account-settings";

export const dynamic = "force-dynamic";
export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount");
  return <AccountSettings user={user} opaquePrototypeEnabled={process.env.OPAQUE_PROTOTYPE_ENABLED === "true"} />;
}
