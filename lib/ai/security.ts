import { NextResponse } from "next/server";

/**
 * Rejects cross-site browser requests when an Origin header is present
 * and does not match the current Host / X-Forwarded-Host header.
 */
export function verifySameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) {
    return null;
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = (forwardedHost || request.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (!host) {
    return null;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (originHost !== host) {
      return NextResponse.json(
        { error: "Cross-origin requests are not allowed." },
        { status: 403 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid Origin header." },
      { status: 403 }
    );
  }

  return null;
}

export async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function sanitizeApiError(
  error: unknown,
  fallbackMessage: string
): string {
  if (!(error instanceof Error)) {
    return fallbackMessage;
  }
  const msg = error.message;
  if (msg.includes("OPENAI_API_KEY is not configured")) {
    return "Server API key is not configured.";
  }
  if (/sk-[a-zA-Z0-9_-]{10,}/.test(msg)) {
    return fallbackMessage;
  }
  return msg.slice(0, 300);
}
