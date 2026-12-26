import { NextResponse } from "next/server";
import { withServiceDb } from "@/lib/db/pool";
import { apiErrorResponse } from "@/lib/http";

export async function GET() {
  try {
    const plans = await withServiceDb(async (client) => {
      const res = await client.query(
        `SELECT id, code, name, description, price_kes, billing_interval,
                max_branches, max_barbers, includes_notifications,
                includes_analytics, includes_advanced_reports, is_custom, features
         FROM public.subscription_plans
         WHERE is_active = true
         ORDER BY sort_order ASC`
      );
      return res.rows;
    });
    return NextResponse.json({ plans });
  } catch (err) {
    return apiErrorResponse(err, "public_plans");
  }
}
