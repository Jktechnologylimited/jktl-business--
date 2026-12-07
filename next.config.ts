import type { NextConfig } from "next";

const localFrames = (process.env.GAME_LOCAL_FRAME_ORIGINS || "")
  .split(",")
  .filter((v) =>
    /^http:\/\/(?:[a-z-]+\.)?(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(v),
  );
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      {source:"/chatbots/c/:slug",headers:[{key:"Content-Security-Policy",value:"frame-ancestors 'none'"},{key:"X-Frame-Options",value:"DENY"},{key:"Referrer-Policy",value:"no-referrer"}]},
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      ...[
        "/business/:path*",
        "/admin/:path*",
        "/affiliates/:path*",
        "/partners/:path*",
        "/login",
        "/signup",
        "/forgot-password",
        "/reset-password",
      ].map((source) => ({
        source,
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
      {
        source: "/onboarding/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      ...["/website-preview/:path*", "/website-invitation", "/sales-preview/:path*", "/sales-checkout/:path*"].map(source => ({ source, headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
      ] })),
      {
        source: "/pay/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/play/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' https://jktl.com.ng https://www.jktl.com.ng https://games.jktl.com.ng ${localFrames.join(" ")}`,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
