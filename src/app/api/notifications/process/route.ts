import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { processNotificationOutbox } from "@/lib/notifications/providers";
import { apiErrorResponse } from "@/lib/http";

export async function POST() {
  try {
    await requireAuth();
    const stats = await processNotificationOutbox(50);
    return NextResponse.json({ ok: true, ...stats });
  } catch (err) {
    return apiErrorResponse(err, "notifications_process");
  }
}
