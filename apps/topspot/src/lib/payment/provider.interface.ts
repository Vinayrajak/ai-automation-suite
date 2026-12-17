export interface CheckoutSessionParams {
  paymentId: string;
  normalizedUrl: string;
  displayUrl: string;
  title: string;
  amountCents: number;
  currency?: string;
  buyerEmail: string;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}

export interface CheckoutSessionResult {
  sessionId: string;
  checkoutUrl: string;
}

export interface WebhookEventPayload {
  eventId: string;
  eventType: string; // e.g. "payment_succeeded"
  amountCents: number;
  currency: string;
  buyerEmail?: string;
  paymentId: string;
  normalizedUrl: string;
  rawJson: Record<string, any>;
}

export interface PaymentProvider {
  name: string;
  createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult>;
  verifyWebhook(
    rawBody: string | Buffer,
    signature: string,
    secret: string
  ): Promise<WebhookEventPayload | null>;
}
