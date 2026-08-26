/** @type {import('next').NextConfig} */
const nextConfig = {
  // ── Performance ──────────────────────────────────────────────────────────
  reactStrictMode: true,
  
  // Compress output (gzip) — reduces Hostinger bandwidth usage
  compress: true,

  // Power Cache (ISR-friendly)
  experimental: {
    // Optimise package imports — reduces JS bundle for lucide-react etc
    optimizePackageImports: ["framer-motion", "@radix-ui/react-accordion"],
  },
  typescript: {
    ignoreBuildErrors: false,
  },

  // ── Image Optimization ───────────────────────────────────────────────────
  images: {
    minimumCacheTTL: 31536000, // Cache optimized images locally for 1 year
    formats: ['image/webp'],          // WebP only — AVIF uses 70% more server RAM
    deviceSizes: [640, 750, 1080, 1200, 1920],    // Mobile, tablet, desktop breakpoints
    imageSizes: [80, 250, 600],       // Thumbnails (80px), cards (250px), product (600px)
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
    ],
  },

  // ── Bundle Optimization ──────────────────────────────────────────────────
  // Ensure ESM-heavy packages are correctly transpiled
  transpilePackages: [
    "lucide-react",
    "@tanstack/react-query",
    "@tanstack/query-core",
    "@trpc/client",
    "@trpc/react-query"
  ],

  // ── HTTP Headers ─────────────────────────────────────────────────────────
  async headers() {
    return [
      {
        // Security + performance headers for all routes
        source: "/(.*)",
        headers: [
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=*" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline' https://checkout.razorpay.com https://cdn.razorpay.com https://www.googletagmanager.com https://www.google-analytics.com https://www.youtube.com https://s.ytimg.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https://res.cloudinary.com https://cdn.razorpay.com https://www.googletagmanager.com https://img.youtube.com https://*.ytimg.com https://www.transparenttextures.com; font-src 'self' data: https://fonts.gstatic.com https://frontend-cdn.perplexity.ai; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com https://staging-express.delhivery.com https://track.delhivery.com https://www.google-analytics.com https://www.googletagmanager.com https://api.postalpincode.in https://cloudflareinsights.com https://static.cloudflareinsights.com; frame-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://www.youtube.com;",
          },
        ],
      },

      {
        // Image assets — long cache
        source: "/(.*\\.(?:png|jpg|jpeg|webp|avif|gif|svg|ico|woff|woff2))",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },

  // ── URL Rewrites (category routes → shop with filter) ────────────────────
  async rewrites() {
    return [
      {
        source: "/hair-rituals",
        destination: "/shop?category=hair-rituals",
      },
      {
        source: "/hair-care",
        destination: "/shop?category=hair-rituals",
      },
      {
        source: "/face-rituals",
        destination: "/shop?category=face-rituals",
      },
      {
        source: "/face-care",
        destination: "/shop?category=face-rituals",
      },
      {
        source: "/wellness-rituals",
        destination: "/shop?category=wellness-rituals",
      },
      {
        source: "/baby-rituals",
        destination: "/shop?category=baby-rituals",
      },
    ];
  },

  // ── 301 Redirects ────────────────────────────────────────────────────────
  async redirects() {
    return [
      {
        source: "/naturals",
        destination: "/hair-rituals",
        permanent: true,
      },
      {
        source: "/foods",
        destination: "/wellness-rituals",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
