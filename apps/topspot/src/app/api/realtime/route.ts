import { NextRequest } from "next/server";
import { eventBus } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // Send initial connect ping
      controller.enqueue(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({ connected: true, timestamp: new Date().toISOString() })}\n\n`
        )
      );

      // Register listener
      const unregister = eventBus.registerClient((data: string) => {
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          // Stream closed
        }
      });

      // Heartbeat every 15s to keep connection alive
      const interval = setInterval(() => {
        try {
          const presenceMsg = `event: presence\ndata: ${JSON.stringify({ count: eventBus.getOnlineCount() })}\n\n`;
          controller.enqueue(encoder.encode(presenceMsg));
        } catch {
          clearInterval(interval);
        }
      }, 15000);

      req.signal.addEventListener("abort", () => {
        clearInterval(interval);
        unregister();
        try {
          controller.close();
        } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
