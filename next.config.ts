import type { NextConfig } from "next";

const noStore = "no-store, no-cache, must-revalidate, max-age=0";
/** Public profile and post pages. Vercel keeps them for two hours, then fetches Supabase again. */
const twoHours = "public, max-age=7200, s-maxage=7200, stale-while-revalidate=7200";
const marketing = "public, s-maxage=300, stale-while-revalidate=3600";
const staticDay = "public, max-age=86400, stale-while-revalidate=604800";
/** Hashed JS/CSS must stay cacheable — CDN no-store on chunks breaks mid-session navigations (e.g. opening Servers). */
const immutable = "public, max-age=31536000, immutable";

const cdn = (value: string) => [
  { key: "Cache-Control", value },
  { key: "CDN-Cache-Control", value },
  { key: "Vercel-CDN-Cache-Control", value },
];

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
  images: {
    // Chat, Gram, and Wump paint user photos with <img>, so they never hit the optimizer.
    // If a screen does use next/image, keep optimized copies for a month.
    minimumCacheTTL: 60 * 60 * 24 * 31,
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "**.supabase.in" },
    ],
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
        headers: cdn(immutable),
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
        ],
      },
      {
        source: "/((?!api/).*)",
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
      // Listed after the catch-all so these public pages keep a CDN cache.
      { source: "/u/:path*", headers: cdn(twoHours) },
      { source: "/n/:path*", headers: cdn(twoHours) },
      { source: "/g/:path*", headers: cdn(twoHours) },
      { source: "/about", headers: cdn(marketing) },
      { source: "/features", headers: cdn(marketing) },
      { source: "/download", headers: cdn(marketing) },
      { source: "/privacy", headers: cdn(marketing) },
      { source: "/:path*.png", headers: cdn(staticDay) },
      { source: "/:path*.jpg", headers: cdn(staticDay) },
      { source: "/:path*.jpeg", headers: cdn(staticDay) },
      { source: "/:path*.webp", headers: cdn(staticDay) },
      { source: "/:path*.svg", headers: cdn(staticDay) },
      { source: "/:path*.ico", headers: cdn(staticDay) },
      { source: "/:path*.woff2", headers: cdn(staticDay) },
      { source: "/:path*.webmanifest", headers: cdn(staticDay) },
      { source: "/api/profile/:path*", headers: cdn(twoHours) },
      // the studio and the camera: other sites can't put them in a frame of theirs and pass them off as their own
      ...["/daw/:path*", "/snap/:path*"].map((source) => ({
        source,
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      })),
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
