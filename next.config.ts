import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfjs loads its worker file at runtime: keep it out of the bundle and ship the worker with the upload route
  serverExternalPackages: ['pdfjs-dist'],
  outputFileTracingIncludes: { '/api/runs': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'] },
  // shortcut: only scripts/next-local.mjs builds with webpack (wasm SWC on this PC); run the same Tailwind loader there
  webpack(config) {
    // append to every css chain Next builds (last in `use` = runs first on the source)
    const visit = (rules: unknown[]) => {
      for (const r of rules as { oneOf?: unknown[]; use?: unknown }[]) {
        if (r?.oneOf) visit(r.oneOf);
        if (Array.isArray(r?.use) && JSON.stringify(r.use).includes('css-loader')) r.use.push('@tailwindcss/turbopack');
      }
    };
    visit(config.module.rules);
    return config;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
