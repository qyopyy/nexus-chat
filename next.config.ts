import type { NextConfig } from "next";

const noStore = "no-store, no-cache, must-revalidate, max-age=0";
/** Public profile and post pages. Vercel keeps them for two hours, then fetches Supabase again. */
const twoHours = "public, max-age=7200, s-maxage=7200, stale-while-revalidate=7200";
/** Hashed JS/CSS must stay cacheable — CDN no-store on chunks breaks mid-session navigations (e.g. opening Servers). */
const immutable = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  // Dedicated config so a stray tsconfig.json at the repo root (e.g. from another project's upload) can't break the build.
  typescript: { tsconfigPath: "tsconfig.nexus.json" },
  // `next dev --hostname 0.0.0.0` treats a browser on 127.0.0.1 as cross-origin and blocks HMR,
  // which leaves the page on the loading spinner. localhost already works.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  reactStrictMode: false, // WebRTC + realtime subscriptions don't like double-mounting in dev
  experimental: {
    // lucide-react is imported from hundreds of screens; tree-shake to the icons each chunk actually uses.
    optimizePackageImports: ["lucide-react"],
  },
  async rewrites() {
    // Clean pre-save endings: nexusproject.cc/p/your-release opens the pre-save page (index.html reads the slug from the path).
    return [
      { source: "/p/:slug", destination: "/presave/index.html" },
      { source: "/.well-known/appspecific/com.tesla.3p.public-key.pem", destination: "/api/tesla/public-key" },
      // Next.js redirects /southpark/ to /southpark, which does not map to public/southpark/index.html.
      { source: "/southpark", destination: "/southpark/index.html" },
      { source: "/southpark/", destination: "/southpark/index.html" },
    ];
  },
  async headers() {
    // Next matches the first source — put static chunks before the catch-all.
    return [
      {
        source: "/_next/static/:path*",
        headers: [
          { key: "Cache-Control", value: immutable },
          { key: "CDN-Cache-Control", value: immutable },
          { key: "Vercel-CDN-Cache-Control", value: immutable },
        ],
      },
      {
        source: "/_next/image/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "CDN-Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "Vercel-CDN-Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        source: "/project",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        source: "/project/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      // Cap/WebView HTML + API stay fresh after deploys
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: noStore },
          { key: "CDN-Cache-Control", value: noStore },
          { key: "Vercel-CDN-Cache-Control", value: noStore },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Cache-Control", value: noStore },
          { key: "CDN-Cache-Control", value: noStore },
          { key: "Vercel-CDN-Cache-Control", value: noStore },
          // Allow geolocation for Nexus Bump (iPhone Safari / Capacitor WebView)
          { key: "Permissions-Policy", value: "geolocation=(self), microphone=(self), camera=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      // Listed after the catch-all so these public pages keep the two-hour cache.
      {
        source: "/u/:path*",
        headers: [
          { key: "Cache-Control", value: twoHours },
          { key: "CDN-Cache-Control", value: twoHours },
          { key: "Vercel-CDN-Cache-Control", value: twoHours },
        ],
      },
      {
        source: "/n/:path*",
        headers: [
          { key: "Cache-Control", value: twoHours },
          { key: "CDN-Cache-Control", value: twoHours },
          { key: "Vercel-CDN-Cache-Control", value: twoHours },
        ],
      },
      {
        source: "/g/:path*",
        headers: [
          { key: "Cache-Control", value: twoHours },
          { key: "CDN-Cache-Control", value: twoHours },
          { key: "Vercel-CDN-Cache-Control", value: twoHours },
        ],
      },
      {
        source: "/api/profile/:path*",
        headers: [
          { key: "Cache-Control", value: twoHours },
          { key: "CDN-Cache-Control", value: twoHours },
          { key: "Vercel-CDN-Cache-Control", value: twoHours },
        ],
      },
      // admin / distribution workspace: never framed by other sites (clickjacking)
      {
        source: "/distro/app/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        source: "/distro/app",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
