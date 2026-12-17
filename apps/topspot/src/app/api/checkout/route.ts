import { NextRequest, NextResponse } from "next/server";
import { normalizeUrl } from "@/lib/url-normalizer";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { validateHostForSsrf } from "@/lib/ssrf";
import { store } from "@/db/store";
import { DEFAULT_PRICING_CONFIG } from "@/lib/pricing";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      rawUrl,
      title,
      description,
      categoryId,
      email,
      amountCents,
      turnstileToken,
    } = body;

    // 1. Verify Turnstile Bot Protection
    const turnstileResult = await verifyTurnstileToken(turnstileToken);
    if (!turnstileResult.success) {
      return NextResponse.json(
        { success: false, error: turnstileResult.error || "Turnstile verification failed." },
        { status: 400 }
      );
    }

    // 2. Normalize URL
    const norm = normalizeUrl(rawUrl);
    if (!norm.isValid) {
      return NextResponse.json(
        { success: false, error: norm.error || "Invalid website URL." },
        { status: 400 }
      );
    }

    // 3. SSRF Safe Check
    const ssrf = await validateHostForSsrf(norm.hostname);
    if (!ssrf.isSafe) {
      return NextResponse.json(
        { success: false, error: ssrf.error || "Prohibited domain or host." },
        { status: 400 }
      );
    }

    // 4. Sanitize title and description
    const cleanTitle = (title || "").replace(/<[^>]*>?/gm, "").trim().slice(0, 60);
    const cleanDesc = (description || "").replace(/<[^>]*>?/gm, "").trim().slice(0, 140);
    if (!cleanTitle) {
      return NextResponse.json({ success: false, error: "Title is required." }, { status: 400 });
    }
    if (!cleanDesc) {
      return NextResponse.json({ success: false, error: "Description is required." }, { status: 400 });
    }

    // 5. Pricing checks
    const existing = store.getListingByUrl(norm.normalizedUrl);
    const isTopUp = !!existing && existing.totalPaidCents > 0;
    const minChargeCents = isTopUp
      ? DEFAULT_PRICING_CONFIG.minStepCents
      : DEFAULT_PRICING_CONFIG.minNewListingCents;

    const paymentAmount = Math.max(0, Math.floor(Number(amountCents) || 0));
    if (paymentAmount < minChargeCents) {
      return NextResponse.json(
        {
          success: false,
          error: `Minimum payment is $${(minChargeCents / 100).toFixed(2)}.`,
        },
        { status: 400 }
      );
    }

    // Resolve category
    const cats = store.getCategories();
    const resolvedCat = cats.find((c) => c.id === categoryId) || cats[0];

    // If Stripe Secret Key is a real production/test live key (not mock), create Stripe session
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (stripeKey && !stripeKey.startsWith("sk_test_mock")) {
      const { getPaymentProvider } = await import("@/lib/payment");
      const provider = getPaymentProvider();
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
      const paymentId = `pay_${Date.now()}`;

      const session = await provider.createCheckoutSession({
        paymentId,
        normalizedUrl: norm.normalizedUrl,
        displayUrl: norm.displayUrl,
        title: cleanTitle,
        amountCents: paymentAmount,
        currency: "usd",
        buyerEmail: email,
        successUrl: `${appUrl}/thanks?payment_id=${paymentId}&url=${encodeURIComponent(norm.normalizedUrl)}`,
        cancelUrl: `${appUrl}/claim?cancelled=true`,
      });

      return NextResponse.json({
        success: true,
        checkoutUrl: session.checkoutUrl,
      });
    }

    // In test/instant activation mode (like outbound.lol demo & local dev):
    // Process payment immediately into the store and redirect to /thanks!
    const eventId = `evt_instant_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const result = store.processPayment({
      eventId,
      normalizedUrl: norm.normalizedUrl,
      displayUrl: norm.displayUrl,
      title: cleanTitle,
      description: cleanDesc,
      categoryId: resolvedCat.id,
      amountCents: paymentAmount,
      buyerEmail: email,
    });

    const thanksUrl = `/thanks?payment_id=${eventId}&url=${encodeURIComponent(norm.normalizedUrl)}`;

    return NextResponse.json({
      success: true,
      paymentId: eventId,
      checkoutUrl: thanksUrl,
    });
  } catch (err: any) {
    console.error("Error creating checkout session:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create checkout session." },
      { status: 500 }
    );
  }
}
