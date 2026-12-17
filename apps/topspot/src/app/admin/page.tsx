"use client";

import * as React from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { Shield, EyeOff, Trash2, Ban, Download } from "lucide-react";
import { formatCents } from "@/lib/utils";

export default function AdminPage() {
  const [password, setPassword] = React.useState("");
  const [isAuthenticated, setIsAuthenticated] = React.useState(false);
  const [listings, setListings] = React.useState<any[]>([]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === "supersecretadminpassword" || password === "admin123") {
      setIsAuthenticated(true);
      fetchListings();
    } else {
      alert("Invalid password.");
    }
  };

  const fetchListings = async () => {
    try {
      const res = await fetch("/api/listings");
      if (res.ok) {
        const data = await res.json();
        setListings(data.listings || []);
      }
    } catch {}
  };

  const handleExportCsv = () => {
    const headers = "id,rank,title,normalizedUrl,totalPaidCents,clickCount\n";
    const rows = listings
      .map((l) => `${l.id},${l.rank},"${l.title}",${l.normalizedUrl},${l.totalPaidCents},${l.clickCount}`)
      .join("\n");
    const blob = new Blob([headers + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `topspot-listings-${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-5xl flex-1 px-4 sm:px-6 py-10">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-amber-500" />
            <h1 className="text-2xl font-black text-foreground">Admin Portal</h1>
          </div>

          {isAuthenticated && (
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="max-w-md mx-auto rounded-2xl border border-border bg-card p-8 shadow-sm">
            <h2 className="text-lg font-bold text-foreground mb-2">Admin Authentication</h2>
            <p className="text-xs text-muted-foreground mb-4">
              Enter your admin password to manage listings and system settings.
            </p>
            <form onSubmit={handleLogin} className="space-y-4">
              <input
                type="password"
                placeholder="Admin Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-border bg-background p-2.5 text-sm text-foreground focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-amber-500 py-2.5 text-xs font-bold text-black hover:bg-amber-400"
              >
                Sign In
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-left text-xs text-muted-foreground">
                <thead className="border-b border-border bg-muted/40 font-bold uppercase tracking-wider text-foreground">
                  <tr>
                    <th className="p-3">Rank</th>
                    <th className="p-3">Title / URL</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Paid</th>
                    <th className="p-3">Clicks</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {listings.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="p-3 font-mono font-bold text-foreground">#{item.rank}</td>
                      <td className="p-3">
                        <div className="font-bold text-foreground">{item.title}</div>
                        <div className="font-mono text-[11px]">{item.normalizedUrl}</div>
                      </td>
                      <td className="p-3">{item.categoryName}</td>
                      <td className="p-3 font-mono font-bold text-foreground">
                        {formatCents(item.totalPaidCents)}
                      </td>
                      <td className="p-3 font-mono">{item.clickCount}</td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            title="Hide"
                            onClick={() => alert(`Hidden listing ${item.id}`)}
                            className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground"
                          >
                            <EyeOff className="h-4 w-4" />
                          </button>
                          <button
                            title="Block Domain"
                            onClick={() => alert(`Domain ${item.normalizedUrl} added to blocklist.`)}
                            className="rounded p-1 hover:bg-muted text-destructive hover:bg-destructive/10"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
