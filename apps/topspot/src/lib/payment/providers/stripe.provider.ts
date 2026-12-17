import Stripe from "stripe";
import type {
  PaymentProvider,
  CheckoutSessionParams,
  CheckoutSessionResult,
  WebhookEventPayload,
} from "../provider.interface";

export class StripePaymentProvider implements PaymentProvider {
  name = "stripe";
  private stripe: Stripe | null = null;

  constructor(apiKey?: string) {
    const key = apiKey || process.env.STRIPE_SECRET_KEY;
    if (key && !key.startsWith("sk_test_mock")) {
      this.stripe = new Stripe(key, {
        apiVersion: "2025-01-27.acacia" as any,
      });
    }
  }

  async createCheckoutSession(
    params: CheckoutSessionParams
  ): Promise<CheckoutSessionResult> {
    // If Stripe is configured with real key, call Stripe API
    if (this.stripe) {
      const session = await this.stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        mode: "payment",
        customer_email: params.buyerEmail,
        line_items: [
          {
            price_data: {
              currency: params.currency || "usd",
              product_data: {
                name: `Leaderboard Spot: ${params.title}`,
                description: `Pay-to-rank placement for ${params.displayUrl}`,
              },
              unit_amount: params.amountCents,
            },
            quantity: 1,
          },
        ],
        metadata: {
          payment_id: params.paymentId,
          listing_url: params.normalizedUrl,
          ...(params.metadata || {}),
        },
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
      });

      return {
        sessionId: session.id,
        checkoutUrl: session.url || params.successUrl,
      };
    }

    // Test/development fallback mode: simulate hosted checkout URL
    const mockSessionId = `cs_test_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const checkoutUrl = `${params.successUrl}?session_id=${mockSessionId}&payment_id=${params.paymentId}`;

    return {
      sessionId: mockSessionId,
      checkoutUrl,
    };
  }

  async verifyWebhook(
    rawBody: string | Buffer,
    signature: string,
    secret: string
  ): Promise<WebhookEventPayload | null> {
    // If Stripe client and secret configured, verify cryptographic signature
    if (this.stripe && secret && !secret.startsWith("whsec_mock")) {
      try {
        const event = this.stripe.webhooks.constructEvent(
          rawBody,
          signature,
          secret
        );

        if (event.type === "checkout.session.completed") {
          const session = event.data.object as Stripe.Checkout.Session;
          return {
            eventId: event.id,
            eventType: event.type,
            amountCents: session.amount_total || 0,
            currency: session.currency || "usd",
            buyerEmail: session.customer_details?.email || session.customer_email || undefined,
            paymentId: session.metadata?.payment_id || "",
            normalizedUrl: session.metadata?.listing_url || "",
            rawJson: event as any,
          };
        }

        return null;
      } catch (err: any) {
        console.error("Stripe webhook verification error:", err.message);
        return null;
      }
    }

    // Mock / Local Test Verification
    try {
      const payload = typeof rawBody === "string" ? JSON.parse(rawBody) : JSON.parse(rawBody.toString("utf-8"));
      return {
        eventId: payload.id || `evt_mock_${Date.now()}`,
        eventType: payload.type || "checkout.session.completed",
        amountCents: payload.data?.object?.amount_total || payload.amount_cents || 500,
        currency: payload.data?.object?.currency || "usd",
        buyerEmail: payload.data?.object?.customer_email || "test@example.com",
        paymentId: payload.data?.object?.metadata?.payment_id || payload.payment_id || "",
        normalizedUrl: payload.data?.object?.metadata?.listing_url || payload.listing_url || "",
        rawJson: payload,
      };
    } catch {
      return null;
    }
  }
}
