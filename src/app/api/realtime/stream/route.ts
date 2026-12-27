import { getRealtimeHub } from "@/lib/realtime/hub";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId");
  const publicToken = searchParams.get("publicToken");

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      send("connected", { ok: true, ts: Date.now() });

      const hub = getRealtimeHub();
      cleanup = hub.subscribe((payload) => {
        // Minimal public payload matching requested branch or public token
        if (publicToken && payload.public_token !== publicToken && payload.branch_id !== branchId) {
          return;
        }
        if (branchId && payload.branch_id && payload.branch_id !== branchId) {
          return;
        }
        send("queue_update", {
          event: payload.event,
          branch_id: payload.branch_id,
          status: payload.status,
          ts: Date.now(),
        });
      });

      heartbeat = setInterval(() => {
        send("ping", { ts: Date.now() });
      }, 20_000);
    },
    cancel() {
      if (cleanup) cleanup();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
