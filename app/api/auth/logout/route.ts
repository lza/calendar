import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { destroyAuthSession } from "@/lib/session";
export const runtime = "nodejs";
export async function POST() {
  try {
    await destroyAuthSession(db, "calendar.auth.logout.post");
    return NextResponse.json({ success: true });
  } catch {
    // Do not clear the cookie or claim success when revocation/audit did not commit.
    return NextResponse.json({ success: false, code: "LOGOUT_UNAVAILABLE" }, { status: 500 });
  }
}
