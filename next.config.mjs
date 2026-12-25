const isDevelopment = process.env.NODE_ENV === "development";

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

// Origins the browser must be allowed to talk to: this app (API + Socket.IO
// signaling) and the Gemini Live API used for voice translation. Derived from
// the same env vars the client uses, so they stay correct on any deploy.
// Same-origin calls (the /api proxy rewrite below) are covered by 'self'.
const apiOrigin =
  originOf(process.env.NEXT_PUBLIC_API_URL) ||
  originOf(process.env.API_PROXY_URL) ||
  "http://localhost:5000";
const socketOrigin = originOf(process.env.NEXT_PUBLIC_SOCKET_URL) || apiOrigin;
const socketWsOrigin = socketOrigin
  .replace(/^https:/, "wss:")
  .replace(/^http:/, "ws:");
const connectSrc = [
  "'self'",
  apiOrigin,
  socketOrigin,
  socketWsOrigin,
  "https://generativelanguage.googleapis.com",
  "wss://generativelanguage.googleapis.com",
  ...(isDevelopment ? ["http://localhost:*", "ws://localhost:*"] : []),
];

// Next.js (App Router streaming/inline flight data) requires 'unsafe-inline'
// for scripts without a nonce-based setup. Camera/mic/screen capture are
// granted to this origin only via Permissions-Policy below.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src ${[...new Set(connectSrc)].join(" ")}`,
  "media-src 'self' blob: mediastream:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()",
  },
];

/** @type {import('next').NextConfig} */
const configuredApi = new URL(
  process.env.API_PROXY_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:5000/api"
);
const apiPath = configuredApi.pathname.replace(/\/+$/, "");
const apiBase = `${configuredApi.origin}${apiPath.endsWith("/api") ? apiPath : `${apiPath}/api`}`;

const nextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiBase}/:path*`,
      },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
