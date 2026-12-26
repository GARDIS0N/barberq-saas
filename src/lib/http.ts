import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth/session";
import { logStructured } from "@/lib/security";

export function apiErrorResponse(err: unknown, context = "api"): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { error: err.message },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message || "Invalid request input",
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  if (err && typeof err === "object" && "code" in err) {
    const pgErr = err as { code?: string; message?: string };
    if (pgErr.code === "23505") {
      return NextResponse.json(
        { error: pgErr.message || "Duplicate record conflict" },
        { status: 409 }
      );
    }
    if (pgErr.code === "P0001" || pgErr.code === "22023") {
      return NextResponse.json(
        { error: pgErr.message || "Operation not allowed in current state" },
        { status: 400 }
      );
    }
    if (pgErr.code === "P0002") {
      return NextResponse.json(
        { error: pgErr.message || "Requested resource not found" },
        { status: 404 }
      );
    }
    if (pgErr.code === "42501") {
      return NextResponse.json(
        { error: "Access denied" },
        { status: 403 }
      );
    }
  }

  const message =
    err instanceof Error ? err.message : "An unexpected error occurred";
  logStructured("error", `${context}_error`, { message });

  return NextResponse.json({ error: message }, { status: 500 });
}
