import { existsSync, readFileSync } from "fs";
import path from "path";

const loadEnvForRuntime = () => {
  const vercelEnv = process.env.VERCEL_ENV ?? process.env.NODE_ENV;
  const envFileMap = {
    production: ".env.production",
    preview: ".env.staging",
  };

  const envFilename = envFileMap[vercelEnv];

  if (!envFilename) return;

  const envPath = path.resolve(process.cwd(), "apps", "codebility", envFilename);

  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, "utf-8");
  content.split(/\r?\n/).forEach((line) => {
    if (!line || line.trim().startsWith("#")) return;

    const [key, ...rest] = line.split("=");
    if (!key || rest.length === 0) return;

    const value = rest.join("=").trim().replace(/^"|"$/g, "");
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
};

loadEnvForRuntime();

/**
 * @type {import('next').NextConfig}
 */
const config = {
  // 1. IDINAGDAG PARA SA NETWORK ACCESS (mobile testing)
  allowedDevOrigins: ['192.168.1.10'], // Palitan ng aktwal na IP address mo
  
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  // @codevs/ui is a private workspace package whose source is consumed
  // directly during local development and app builds.
  transpilePackages: ["@codevs/ui"],
  typescript: {
    ignoreBuildErrors: false,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "500mb",
    },
    // Client Router Cache window for dynamic routes. Without this Next.js
    // refetches on every revisit, so back/forward re-renders the skeleton even
    // though nothing changed. This is the Router Cache, not a client fetch.
    staleTimes: {
      dynamic: 30,
    },
  },
  images: {
    minimumCacheTTL: 2678400,
    remotePatterns: [
      { hostname: "kdkuljweiqtiveqvqirw.supabase.co" },
      { hostname: "nwpvsxbrftplvebseaas.supabase.co" },
      { hostname: "qqjfmtpmprefkqneerkg.supabase.co" },
      { hostname: "qwmazrujcjuhhdipnywa.supabase.co" },
      { hostname: "hibnlysaokybrsufrdwp.supabase.co" },
      { hostname: "mynmukpnttyyjimymgrk.supabase.co" },
      { hostname: "res.cloudinary.com" },
      { hostname: "lh3.googleusercontent.com" },
      { hostname: "images.unsplash.com" },
      { hostname: "codebility-cdn.pages.dev" },
      { hostname: "example.com" },
      {
        protocol: "https",
        hostname:
          (process.env.NEXT_PUBLIC_SUPABASE_URL &&
            process.env.NEXT_PUBLIC_SUPABASE_URL.split("https://")[1]) ??
          "https://nwpvsxbrftplvebseaas.supabase.co",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
};

export default config;