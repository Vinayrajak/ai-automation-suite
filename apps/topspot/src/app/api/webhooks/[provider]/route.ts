import { NextRequest, NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payment";
import { processPaymentWebhook } from "@/lib/payment/process-webhook";
import { getDb } from "@/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider: providerName } = await params;
    const provider = getPaymentProvider(providerName);

    const rawBody = await req.text();
    const signature =
      req.headers.get("stripe-signature") ||
      req.headers.get("webhook-signature") ||
      "";
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";

    const event = await provider.verifyWebhook(rawBody, signature, webhookSecret);
    if (!event) {
      console.warn(`[Webhook] Signature verification failed for provider: ${providerName}`);
      return NextResponse.json(
        { error: "Invalid webhook signature or payload." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const result = await processPaymentWebhook(db, {
      eventId: event.eventId,
      paymentId: event.paymentId,
      normalizedUrl: event.normalizedUrl,
      amountCents: event.amountCents,
      currency: event.currency,
      buyerEmail: event.buyerEmail,
      provider: providerName,
      rawEventJson: event.rawJson,
    });

    if (!result.success) {
      console.error("[Webhook] Processing failed:", result.error);
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({
      received: true,
      duplicate: result.isDuplicate,
      listingId: result.listingId,
      newTotalPaidCents: result.newTotalPaidCents,
    });
  } catch (err: any) {
    console.error("[Webhook] Internal server error:", err);
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
}
