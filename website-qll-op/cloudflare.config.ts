import { bindings, defineConfig, defineWorker, exports as workerExports } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "vuihoc-ops-cf",
    entrypoint: "./cloudflare-worker.ts",
    compatibilityDate: "2026-11-26",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      SITE_MAINTENANCE: bindings.durableObject({ worker: "vuihoc-ops-cf", exportName: "SiteMaintenance" }),
    },
    exports: { SiteMaintenance: workerExports.durableObject({ storage: "sqlite" }) },
  }),
});
