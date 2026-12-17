"use client";

import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";
import { Flame, Plus } from "lucide-react";

interface HeaderProps {
  onlineCount?: number;
  onClaimClick?: () => void;
}

export function Header({ onlineCount = 1, onClaimClick }: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-background/95 backdrop-blur">
      <div className="container mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2 group">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white font-black shadow-xs">
            <Flame className="h-5 w-5 fill-white" />
          </div>
          <span className="text-lg font-black tracking-tight text-foreground">
            topspot<span className="text-primary">.live</span>
          </span>
        </Link>

        {/* Right Navigation & Action */}
        <div className="flex items-center gap-4 text-xs font-semibold">
          <nav className="hidden sm:flex items-center gap-5 text-muted-foreground">
            <Link href="/rules" className="hover:text-foreground transition-colors">
              Pricing & Rules
            </Link>
            <Link href="/about" className="hover:text-foreground transition-colors">
              About
            </Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
          </nav>

          <ThemeToggle />

          {onClaimClick ? (
            <button
              onClick={onClaimClick}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-primary/90 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Submit</span>
            </button>
          ) : (
            <Link
              href="/claim"
              className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-primary/90 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Submit</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
