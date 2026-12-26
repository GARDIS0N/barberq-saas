import { withServiceDb } from "@/lib/db/pool";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/**
 * Sliding-window rate limiter to protect auth, queue join, and webhook endpoints.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }

  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "127.0.0.1";
}

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  data: Record<string, unknown> = {}
) {
  const entry = {
    ts: new Date().toISOString(),
    service: "barberq",
    level,
    event,
    ...data,
  };
  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else if (level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}

export async function recordAuditLog(params: {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await withServiceDb(async (client) => {
      await client.query(
        `INSERT INTO public.audit_logs (
           organization_id, actor_user_id, action, entity_type, entity_id,
           ip_address, user_agent, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          params.organizationId ?? null,
          params.actorUserId ?? null,
          params.action,
          params.entityType,
          params.entityId ?? null,
          params.ipAddress ?? null,
          params.userAgent ?? null,
          JSON.stringify(params.metadata ?? {}),
        ]
      );
    });
  } catch (err) {
    logStructured("error", "audit_log_write_failed", {
      action: params.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
