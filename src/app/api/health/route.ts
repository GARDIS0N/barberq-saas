import { NextResponse } from "next/server";
import { withServiceDb } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await withServiceDb(async (client) => {
      await client.query("SELECT 1");
    });

    return NextResponse.json({
      status: "ok",
      service: "barberq",
      environment: process.env.NEXT_PUBLIC_APP_ENV || "development",
      timezone: "Africa/Nairobi",
      currency: "KES",
      dbLatencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "degraded",
        service: "barberq",
        error: err instanceof Error ? err.message : "Database unreachable",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
