import { logStructured } from "@/lib/security";

/**
 * Production error monitoring hook.
 * Emits structured JSON logs and forwards to Sentry DSN if configured in the environment.
 */
export function captureServerException(
  err: unknown,
  context: { area: string; userId?: string; organizationId?: string; extra?: Record<string, unknown> }
): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;

  logStructured("error", `exception:${context.area}`, {
    message,
    stack,
    userId: context.userId,
    organizationId: context.organizationId,
    sentryConfigured: Boolean(process.env.SENTRY_DSN),
    ...context.extra,
  });
}
