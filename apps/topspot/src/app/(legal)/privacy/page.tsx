import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-3xl flex-1 px-4 sm:px-6 py-10">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>

        <h1 className="text-3xl font-black tracking-tight text-foreground">
          Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">GDPR & CCPA Compliant</p>

        <div className="mt-6 space-y-6 text-sm text-muted-foreground leading-relaxed">
          <p>
            We collect the absolute minimum data required to operate a pay-to-rank leaderboard:
          </p>

          <h2 className="text-base font-bold text-foreground">1. IP Hashing & Click Protection</h2>
          <p>
            We never store raw visitor IP addresses. When a visitor clicks an outbound link, their IP address is hashed together with a daily rotating cryptographic salt. We retain only the one-way cryptographic hash to prevent click spam, and discard the hash periodically.
          </p>

          <h2 className="text-base font-bold text-foreground">2. Payment & Email Records</h2>
          <p>
            Payment transactions are processed securely through our payment provider (Stripe). We only store your receipt email and payment event identifier to send payment confirmation receipts and protect against double-charging.
          </p>

          <h2 className="text-base font-bold text-foreground">3. Contact for Deletion</h2>
          <p>
            To request removal of your listing or data, contact us at <code>privacy@topspot.live</code>.
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
