type SecurityHeaderEnvironment = Record<string, string | undefined>;

export function getSecurityHeaders(
  env: SecurityHeaderEnvironment = process.env,
): Record<string, string> {
  const connectSources = [
    "'self'",
    "https://api.paddle.com",
    "https://sandbox-api.paddle.com",
    "https://maps.googleapis.com",
  ];
  const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;

  if (supabaseUrl) {
    const supabaseOrigin = new URL(supabaseUrl).origin;
    const websocketOrigin = new URL(supabaseOrigin);
    websocketOrigin.protocol = websocketOrigin.protocol === "https:" ? "wss:" : "ws:";
    connectSources.push(supabaseOrigin, websocketOrigin.origin);
  }

  const headers: Record<string, string> = {
    "Content-Security-Policy": [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "script-src 'self' 'unsafe-inline' https://cdn.paddle.com https://maps.googleapis.com https://maps.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      `connect-src ${connectSources.join(" ")}`,
      "frame-src 'self' https://*.paddle.com",
      "media-src 'self' blob:",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      ...(env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(self), geolocation=(self), microphone=()",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "X-Permitted-Cross-Domain-Policies": "none",
  };

  if (env.NODE_ENV === "production") {
    headers["Strict-Transport-Security"] = "max-age=31536000";
  }

  return headers;
}

export function withSecurityHeaders(
  response: Response,
  env: SecurityHeaderEnvironment = process.env,
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(getSecurityHeaders(env))) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
