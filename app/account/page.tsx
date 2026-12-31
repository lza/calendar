import { redirect } from "next/navigation";
import { getCurrentAuthSessionContext } from "@/lib/session";
import AccountSettings from "@/components/account-settings";
import { db } from "@/lib/db/client";
import { recordAccountPageAccess } from "@/lib/security/account-page-audit";

export const dynamic = "force-dynamic";
export default async function AccountPage() {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) redirect("/login?next=%2Faccount");
  const currentSessionDeviceStatus = context.deviceId === null && context.deviceOwnerId === null
    ? "UNBOUND"
    : context.deviceId !== null && context.deviceOwnerId === context.user.id
      ? "BOUND"
      : "INCONSISTENT";
  await recordAccountPageAccess(db, context, currentSessionDeviceStatus);
  return <AccountSettings
    user={context.user}
    opaquePrototypeEnabled={process.env.OPAQUE_PROTOTYPE_ENABLED === "true"}
    deviceEnrollmentPrototypeEnabled={process.env.DEVICE_ENROLLMENT_PROTOTYPE_ENABLED === "true"}
    currentSessionDeviceStatus={currentSessionDeviceStatus}
  />;
}
