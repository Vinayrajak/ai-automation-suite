import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "TopSpot — The Pay-to-Rank Live Leaderboard",
  description:
    "A 100% transparent public leaderboard of websites and products. Rank is determined purely by total dollars paid in real time.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://topspot.live"),
  openGraph: {
    title: "TopSpot — The Pay-to-Rank Live Leaderboard",
    description: "Rank is determined only by total dollars paid. Highest = #1.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased selection:bg-amber-500 selection:text-black">
        <ThemeProvider defaultTheme="system">
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
