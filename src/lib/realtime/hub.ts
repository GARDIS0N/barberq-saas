import { Client } from "pg";

export interface QueueRealtimePayload {
  event: string;
  branch_id?: string;
  queue_id?: string;
  ticket_id?: string;
  public_token?: string;
  status?: string;
  barber_id?: string;
}

type Listener = (payload: QueueRealtimePayload) => void;

class QueueRealtimeHub {
  private listeners = new Set<Listener>();
  private pgClient: Client | null = null;
  private connecting = false;

  async ensureConnected(): Promise<void> {
    if (this.pgClient || this.connecting) return;
    const url = process.env.DATABASE_URL;
    if (!url) return;

    this.connecting = true;
    try {
      const client = new Client({ connectionString: url });
      await client.connect();
      await client.query("LISTEN barberq_queue");
      client.on("notification", (msg) => {
        if (msg.channel !== "barberq_queue" || !msg.payload) return;
        try {
          const parsed = JSON.parse(msg.payload) as QueueRealtimePayload;
          for (const listener of this.listeners) {
            listener(parsed);
          }
        } catch {
          // Ignore malformed payloads
        }
      });
      client.on("error", () => {
        this.pgClient = null;
        this.connecting = false;
      });
      client.on("end", () => {
        this.pgClient = null;
        this.connecting = false;
      });
      this.pgClient = client;
    } catch {
      this.pgClient = null;
    } finally {
      this.connecting = false;
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    void this.ensureConnected();
    return () => {
      this.listeners.delete(listener);
    };
  }
}

declare global {
  var __barberqRealtimeHub: QueueRealtimeHub | undefined;
}

export function getRealtimeHub(): QueueRealtimeHub {
  if (!globalThis.__barberqRealtimeHub) {
    globalThis.__barberqRealtimeHub = new QueueRealtimeHub();
  }
  return globalThis.__barberqRealtimeHub;
}
