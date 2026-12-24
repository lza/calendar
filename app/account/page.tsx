import { redirect } from "next/navigation";
import { getCurrentAuthSessionContext } from "@/lib/session";
import AccountSettings from "@/components/account-settings";

export const dynamic = "force-dynamic";
export default async function AccountPage() {
  const context = await getCurrentAuthSessionContext();
  if (!context) redirect("/login?next=%2Faccount");
  const currentSessionDeviceStatus = context.deviceId === null && context.deviceOwnerId === null
    ? "UNBOUND"
    : context.deviceId !== null && context.deviceOwnerId === context.user.id
      ? "BOUND"
      : "INCONSISTENT";
  return <AccountSettings
    user={context.user}
    opaquePrototypeEnabled={process.env.OPAQUE_PROTOTYPE_ENABLED === "true"}
    deviceEnrollmentPrototypeEnabled={process.env.DEVICE_ENROLLMENT_PROTOTYPE_ENABLED === "true"}
    currentSessionDeviceStatus={currentSessionDeviceStatus}
  />;
}
