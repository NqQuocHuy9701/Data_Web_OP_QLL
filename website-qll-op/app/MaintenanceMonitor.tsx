"use client";

import { useEffect } from "react";
import { isRememberedMaintenanceOwner } from "./browserSession";
import { SITE_MAINTENANCE_API, SITE_MAINTENANCE_CHANGE, SITE_MAINTENANCE_NOTICE } from "./siteMaintenance";

export function useMaintenanceMonitor(ownerIsLoggedInHere: boolean | null) {
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    let checkQueued = false;

    async function check() {
      if (checking) {
        checkQueued = true;
        return;
      }
      checking = true;
      try {
        const response = await fetch(SITE_MAINTENANCE_API, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok) {
          const { enabled, canManage } = await response.json();
          if (!enabled || controller.signal.aborted) return;
          const isAdminTab = canManage && (ownerIsLoggedInHere ?? isRememberedMaintenanceOwner());
          if (!isAdminTab) {
            window.location.replace(SITE_MAINTENANCE_NOTICE);
          }
        }
      } catch {
        // Retry on the next check.
      } finally {
        checking = false;
        if (checkQueued && !controller.signal.aborted) {
          checkQueued = false;
          void check();
        }
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === SITE_MAINTENANCE_CHANGE) void check();
    }
    const interval = window.setInterval(check, 5_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("storage", onStorage);
    void check();
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", onStorage);
    };
  }, [ownerIsLoggedInHere]);
}
