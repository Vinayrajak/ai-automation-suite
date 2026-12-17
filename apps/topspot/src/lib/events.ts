import { EventEmitter } from "events";

export interface RealtimeBroadcastPayload {
  type: string;
  listingId?: string;
  amountCents?: number;
  newTotalPaidCents?: number;
  timestamp?: string;
}

// Global EventEmitter instance shared across the Node.js runtime process
class LeaderboardEventBus extends EventEmitter {
  private activeClients = new Set<(data: string) => void>();

  constructor() {
    super();
    this.setMaxListeners(500);
  }

  registerClient(send: (data: string) => void) {
    this.activeClients.add(send);
    return () => {
      this.activeClients.delete(send);
    };
  }

  getOnlineCount(): number {
    return Math.max(1, this.activeClients.size);
  }

  broadcast(event: string, payload: any) {
    const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const send of this.activeClients) {
      try {
        send(message);
      } catch (err) {
        // Client disconnected
      }
    }
  }
}

const globalForBus = globalThis as unknown as {
  topspotEventBus?: LeaderboardEventBus;
};

export const eventBus = globalForBus.topspotEventBus ?? new LeaderboardEventBus();
if (process.env.NODE_ENV !== "production") globalForBus.topspotEventBus = eventBus;

export function broadcastLeaderboardUpdate(payload: RealtimeBroadcastPayload) {
  eventBus.broadcast("leaderboard_update", {
    ...payload,
    timestamp: new Date().toISOString(),
  });
}

export function broadcastPresence(count: number) {
  eventBus.broadcast("presence", { count, timestamp: new Date().toISOString() });
}
