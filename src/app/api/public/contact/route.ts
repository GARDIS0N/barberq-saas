import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120),
  email: z.string().trim().email("Please enter a valid email address"),
  phone: z.string().trim().max(30).optional().default(""),
  shopName: z.string().trim().max(120).optional().default(""),
  topic: z.string().trim().min(2).max(100),
  message: z.string().trim().min(10, "Please share a few details (10+ characters)").max(2000),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`contact:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many messages submitted. Please try again later." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = contactSchema.parse(body);

    await recordAuditLog({
      action: "contact_inquiry_submitted",
      entityType: "support",
      ipAddress: ip,
      metadata: parsed,
    });

    return NextResponse.json(
      {
        ok: true,
        message: "Thank you for contacting BarberQ. Our Kenya support team will respond shortly.",
      },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err, "public_contact");
  }
}
