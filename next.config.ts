import path from "path"
import type { NextConfig } from "next"

if (process.env.VERCEL_ENV === "production") {
  console.info("[atelier-dispatch-config]", JSON.stringify({
    legacyEncryptionBinding: Boolean(process.env.SESSION_SECRET),
    correspondenceEncryptionBinding: Boolean(process.env.LOG_SECRET?.trim()),
    resendKeyConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    senderConfigured: Boolean((process.env.FRENCH_WARD_EMAIL_FROM || process.env.DSI_FROM_EMAIL || process.env.RESEND_FROM_EMAIL)?.trim()),
  }))
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,

  outputFileTracingIncludes: {
    "/orientation/komaas": [
      "./app/chambers/komaas/_consortiumOrientation/assets/**/*",
    ],
    "/admin/chambers/komaas/manifesto": [
      "./private-assets/ecn/edition-01.md",
    ],
    // Custody stages the pinned edition before building a protected artifact.
    "/french-ward/loe-intake/\\[reference\\]": [
      "./private-assets/ecn/edition-01.md",
    ],
    "/api/french-ward/home/actions/review-loe": [
      "./private-assets/ecn/edition-01.md",
    ],
    "/admin/instruments/french-ward-profile/preview/html": [
      "./package.json",
      "./src/components/french-ward/profile/FrenchWardInstitutionalProfileView.module.css",
      "./public/french-ward/fw-profile-open-passage.webp",
      "./node_modules/react/**/*",
      "./node_modules/.pnpm/react@*/node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/.pnpm/react-dom@*/node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/.pnpm/scheduler@*/node_modules/scheduler/**/*",
    ],
    "/api/representative/commercial-utility-packs/resources/*/profile": [
      "./package.json",
      "./src/components/french-ward/profile/FrenchWardInstitutionalProfileView.module.css",
      "./public/french-ward/fw-profile-open-passage.webp",
      "./node_modules/react/**/*",
      "./node_modules/.pnpm/react@*/node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/.pnpm/react-dom@*/node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/.pnpm/scheduler@*/node_modules/scheduler/**/*",
    ],
    "/representative/materials/*/reader": [
      "./node_modules/@axpt/source-authority-join/**/*",
    ],
    "/api/admin/representative-program/appointments/credential": [
      "./private-assets/arp/jamal-ward-signature.png",
      "./private-assets/arp/french-ward-seal.png",
    ],
  },

  /*
   * Local mobile visual-QA builds may proceed
   * while unrelated worktree TypeScript is in
   * flight. Normal production builds remain
   * strict because this requires an explicit
   * environment flag.
   */
  typescript: {
    ignoreBuildErrors:
      process.env.AXPT_MOBILE_QA === "1",
  },

  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },

  experimental: {
    optimizeCss: true,
  },

  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "**.axpt.io" },
      { protocol: "https", hostname: "axpt.io" },
    ],
  },

  webpack: (config, { isServer }) => {
    config.module.exprContextCritical = false

    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      "@": path.resolve(__dirname, "."),
      "@/lib": path.resolve(__dirname, "lib"),
      "@/auth": path.resolve(__dirname, "lib/auth"),
      "@/utils": path.resolve(__dirname, "lib/utils"),
      "@/components": path.resolve(__dirname, "app/src/components"),
      "@/styles": path.resolve(__dirname, "app/src/styles"),
      "@/shared/types": path.resolve(__dirname, "types"),
      "@/cli": path.resolve(__dirname, "cli"),
      "@/scripts": path.resolve(__dirname, "app/scripts"),
      "@/flows": path.resolve(__dirname, "app/scripts/partner-tokens/utils/flows"),
      "@/lotties": path.resolve(__dirname, "lib/lotties"),
    }

    config.resolve.fallback = {
      ...(config.resolve.fallback || {}),
      canvas: false,
    }

    if (!isServer) {
      config.output = {
        ...config.output,
        chunkFilename: "static/chunks/[name].[contenthash].js",
      }
    }

    return config
  },
}

export default nextConfig
