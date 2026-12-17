import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function RefundPolicyPage() {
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
          Refund Policy
        </h1>

        <div className="mt-6 space-y-6 text-sm text-muted-foreground leading-relaxed">
          <p>
            Because TopSpot is a real-time, public, pay-to-rank competitive board, <strong>all payments are strictly non-refundable</strong>.
          </p>

          <h2 className="text-base font-bold text-foreground">Why Payments are Non-Refundable</h2>
          <p>
            The moment your payment clears, your listing immediately enters the public leaderboard at the rank calculated by your bid, displacing any competitors below you and receiving immediate visibility. Allowing refunds would distort the economic integrity of the board.
          </p>

          <h2 className="text-base font-bold text-foreground">Exceptions</h2>
          <p>
            Refunds are only granted if required by local statutory consumer protection laws or in the event of an unresolvable technical outage where the platform fails to list your confirmed payment.
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
