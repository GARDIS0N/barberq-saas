import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb, withUserDb } from "@/lib/db/pool";
import {
  hashPassword,
  requireAuth,
  resolveAuthorizedMembership,
} from "@/lib/auth/session";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);

    const staff = await withServiceDb(async (client) => {
      const res = await client.query(
        `SELECT m.id, m.role, m.status, m.branch_id, m.created_at,
                p.id AS user_id, p.full_name, p.email, p.phone,
                b.name AS branch_name
         FROM public.memberships m
         JOIN public.profiles p ON p.id = m.user_id
         LEFT JOIN public.branches b ON b.id = m.branch_id
         WHERE m.organization_id = $1
         ORDER BY m.created_at ASC`,
        [membership.organizationId]
      );
      return res.rows;
    });

    return NextResponse.json({ staff });
  } catch (err) {
    return apiErrorResponse(err, "owner_staff_get");
  }
}

const inviteStaffSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Enter a valid email").toLowerCase(),
  phone: z.string().trim().optional().default(""),
  password: z.string().min(8, "Temporary password must be 8+ characters").max(100),
  role: z.enum(["manager", "barber", "receptionist"]),
  branchId: z.string().uuid().nullable().optional().default(null),
  linkBarberId: z.string().uuid().nullable().optional().default(null),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = inviteStaffSchema.parse(body);

    if (parsed.role === "manager" && membership.role !== "owner") {
      return NextResponse.json(
        { error: "Only organization owners can assign the manager role." },
        { status: 403 }
      );
    }

    const phoneE164 = parsed.phone ? normalizeKenyanPhone(parsed.phone) : null;

    // Verify branch belongs to this organization via RLS
    if (parsed.branchId) {
      const okBranch = await withUserDb(user.id, async (client) => {
        const res = await client.query<{ id: string }>(
          `SELECT id FROM public.branches WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
          [parsed.branchId, membership.organizationId]
        );
        return Boolean(res.rows[0]);
      });
      if (!okBranch) {
        return NextResponse.json(
          { error: "Selected branch does not belong to your organization." },
          { status: 404 }
        );
      }
    }

    const created = await withServiceDb(async (client) => {
      let targetUserId: string;
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM auth.users WHERE lower(email) = $1`,
        [parsed.email]
      );

      if (existing.rows[0]) {
        targetUserId = existing.rows[0].id;
      } else {
        const insUser = await client.query<{ id: string }>(
          `INSERT INTO auth.users (email, encrypted_password, raw_user_meta_data)
           VALUES ($1, $2, $3) RETURNING id`,
          [
            parsed.email,
            hashPassword(parsed.password),
            JSON.stringify({ full_name: parsed.fullName }),
          ]
        );
        targetUserId = insUser.rows[0]!.id;

        await client.query(
          `INSERT INTO public.profiles (id, full_name, email, phone, is_platform_admin)
           VALUES ($1, $2, $3, $4, false)
           ON CONFLICT (id) DO NOTHING`,
          [targetUserId, parsed.fullName, parsed.email, phoneE164]
        );
      }

      const memRes = await client.query(
        `INSERT INTO public.memberships (organization_id, branch_id, user_id, role, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (organization_id, user_id)
         DO UPDATE SET role = EXCLUDED.role, branch_id = EXCLUDED.branch_id, status = 'active'
         RETURNING id, role, status, branch_id`,
        [membership.organizationId, parsed.branchId, targetUserId, parsed.role]
      );

      if (parsed.linkBarberId) {
        await client.query(
          `UPDATE public.barbers SET user_id = $1
           WHERE id = $2 AND organization_id = $3`,
          [targetUserId, parsed.linkBarberId, membership.organizationId]
        );
      }

      return {
        userId: targetUserId,
        email: parsed.email,
        fullName: parsed.fullName,
        membership: memRes.rows[0],
      };
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "staff_member_invited",
      entityType: "membership",
      entityId: created.membership?.id ?? null,
      ipAddress: getClientIp(request),
      metadata: {
        email: parsed.email,
        role: parsed.role,
        branchId: parsed.branchId,
      },
    });

    return NextResponse.json({ staffMember: created }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "owner_staff_post");
  }
}
