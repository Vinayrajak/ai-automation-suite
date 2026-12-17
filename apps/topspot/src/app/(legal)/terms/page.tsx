import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function TermsPage() {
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
          Terms of Service
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">Last updated: November 2026</p>

        <div className="mt-6 space-y-6 text-sm text-muted-foreground leading-relaxed">
          <h2 className="text-base font-bold text-foreground">1. Acceptance of Terms</h2>
          <p>
            By submitting a URL and making a payment on TopSpot, you agree to be bound by these Terms of Service. If you disagree with any part of the terms, you may not submit a listing.
          </p>

          <h2 className="text-base font-bold text-foreground">2. Ranking Mechanism & Finality</h2>
          <p>
            You acknowledge that rankings are calculated strictly based on total cumulative USD paid. Because any other user may pay to outrank your listing at any moment, rank positions are dynamic and are never guaranteed for any fixed duration of time.
          </p>

          <h2 className="text-base font-bold text-foreground">3. No Refunds Policy</h2>
          <p>
            All payments made on TopSpot are final, non-refundable, and non-reversible, except where explicitly required by applicable law or in the unlikely event the service fails entirely to display your verified listing.
          </p>

          <h2 className="text-base font-bold text-foreground">4. Prohibited Content</h2>
          <p>
            We strictly prohibit websites containing malware, phishing, scams, illegal goods or services, hate speech, pornography, or intellectual property infringement. Listings violating these standards are subject to immediate removal without refund.
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
