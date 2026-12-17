export interface TurnstileVerifyResponse {
  success: boolean;
  "error-codes"?: string[];
  challenge_ts?: string;
  hostname?: string;
}

export async function verifyTurnstileToken(
  token: string,
  ip?: string
): Promise<{ success: boolean; error?: string }> {
  const secretKey =
    process.env.TURNSTILE_SECRET_KEY || "1x0000000000000000000000000000000AA";

  // Test mode bypass for Cloudflare standard test tokens
  if (
    token === "1x00000000000000000000AA" ||
    token === "XXXX.DUMMY.TOKEN.XXXX" ||
    process.env.NODE_ENV === "test"
  ) {
    return { success: true };
  }

  if (!token) {
    return { success: false, error: "Bot verification (Turnstile) token is required." };
  }

  try {
    const formData = new URLSearchParams();
    formData.append("secret", secretKey);
    formData.append("response", token);
    if (ip) {
      formData.append("remoteip", ip);
    }

    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
    });

    const data: TurnstileVerifyResponse = await res.json();
    if (!data.success) {
      return {
        success: false,
        error: `Bot verification failed: ${(data["error-codes"] || []).join(", ") || "Invalid response"}`,
      };
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: `Could not verify Turnstile token: ${err.message}`,
    };
  }
}
