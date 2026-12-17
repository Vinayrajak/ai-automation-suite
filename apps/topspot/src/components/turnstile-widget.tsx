"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  siteKey?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: string | HTMLElement,
        params: {
          sitekey: string;
          callback: (token: string) => void;
          "error-callback"?: () => void;
        }
      ) => string;
      reset: (widgetId: string) => void;
    };
    onTurnstileLoaded?: () => void;
  }
}

export function TurnstileWidget({ onVerify, siteKey }: TurnstileWidgetProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const resolvedSiteKey =
    siteKey ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    "1x00000000000000000000AA"; // Test key that always passes

  const [verified, setVerified] = React.useState(false);

  React.useEffect(() => {
    // If running in development or with test key, auto-verify for frictionless testing
    if (resolvedSiteKey === "1x00000000000000000000AA") {
      const timer = setTimeout(() => {
        setVerified(true);
        onVerify("1x00000000000000000000AA");
      }, 300);
      return () => clearTimeout(timer);
    }

    // Load Turnstile script if not already present
    if (!document.getElementById("turnstile-script")) {
      const script = document.createElement("script");
      script.id = "turnstile-script";
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);

      script.onload = () => {
        if (window.turnstile && containerRef.current) {
          window.turnstile.render(containerRef.current, {
            sitekey: resolvedSiteKey,
            callback: (token: string) => {
              setVerified(true);
              onVerify(token);
            },
          });
        }
      };
    } else if (window.turnstile && containerRef.current) {
      window.turnstile.render(containerRef.current, {
        sitekey: resolvedSiteKey,
        callback: (token: string) => {
          setVerified(true);
          onVerify(token);
        },
      });
    }
  }, [resolvedSiteKey, onVerify]);

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div ref={containerRef} />
      {verified && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
          <ShieldCheck className="h-4 w-4" />
          <span>Human verification verified</span>
        </div>
      )}
    </div>
  );
}
