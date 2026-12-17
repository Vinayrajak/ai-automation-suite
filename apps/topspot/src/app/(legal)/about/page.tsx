import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AboutPage() {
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
          About TopSpot
        </h1>

        <div className="mt-6 space-y-6 text-sm text-muted-foreground leading-relaxed">
          <p>
            TopSpot was born out of frustration with opaque directory listings, secret algorithm updates, and pay-to-play review platforms masquerading as &quot;organic&quot; discovery engines.
          </p>

          <h2 className="text-lg font-bold text-foreground mt-6">
            100% Honest & Public Proof-of-Stake
          </h2>
          <p>
            On TopSpot, every spot is transparent. There is no editorial bias, no secret boosting, and no paid banner ads. The only metric determining your rank is the total cumulative dollars contributed to that listing.
          </p>

          <h2 className="text-lg font-bold text-foreground mt-6">
            Transparent Click Counting
          </h2>
          <p>
            The click counts displayed beside each listing are tracked directly by TopSpot&apos;s own redirect engine at <code>/out/[id]</code>. We deduplicate clicks by IP (hashed with a daily-rotating salt) within any 1-hour window and discard automated web crawler traffic using <code>isbot</code>.
          </p>

          <h2 className="text-lg font-bold text-foreground mt-6">
            No SEO Manipulation
          </h2>
          <p>
            Every outbound link carries strict <code>rel=&quot;sponsored noopener noreferrer&quot;</code> tags. TopSpot is designed to drive direct real human traffic, curiosity, and visibility—not to game Google search algorithms.
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
