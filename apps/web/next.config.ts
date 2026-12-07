import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";
const apiUpstream = new URL(process.env.AGROCIC_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000/v1");
if (apiUpstream.hostname === "localhost") apiUpstream.hostname = "127.0.0.1";
const developmentHosts=Object.values(networkInterfaces()).flatMap(addresses=>
  (addresses??[]).filter(address=>address.family==="IPv4"&&!address.internal).map(address=>address.address));
const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  allowedDevOrigins: developmentHosts,
  experimental: { proxyClientMaxBodySize: "55mb", proxyTimeout: 120_000 },
  async rewrites() {
    return [{ source: "/agrocic-api/:path*", destination: `${apiUpstream.href.replace(/\/$/, "")}/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(self), microphone=()",
          },
        ],
      },
    ];
  },
};
export default config;
