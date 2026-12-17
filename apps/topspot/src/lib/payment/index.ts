import type { PaymentProvider } from "./provider.interface";
import { StripePaymentProvider } from "./providers/stripe.provider";

export function getPaymentProvider(name?: string): PaymentProvider {
  const providerName = name || process.env.PAYMENT_PROVIDER || "stripe";

  switch (providerName.toLowerCase()) {
    case "stripe":
      return new StripePaymentProvider();
    default:
      return new StripePaymentProvider();
  }
}
