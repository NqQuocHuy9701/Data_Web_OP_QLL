"use client";

import { useEffect, useState } from "react";
import { CLASS_SCHEDULE_CHANGED, CLASS_SCHEDULE_TOPIC } from "./classScheduleEvents";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
    "https://sehvatktrqtgsnmvebmm.supabase.co",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNlaHZhdGt0cnF0Z3NubXZlYm1tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA5MzE5NzEsImV4cCI6MjEwNjUwNzk3MX0.hmQpRDUxsfP_LSWVE96nFEH85Qqw-z9LG3AQU1VXe0E",
);

export function useClassScheduleRealtime(
  refresh: () => Promise<void>,
  { poll = true, topic = CLASS_SCHEDULE_TOPIC } = {},
) {
  const [connection, setConnection] = useState<"connecting" | "connected" | "reconnecting">("connecting");

  useEffect(() => {
    let active = true;
    let connected = false;
    let running = false;
    let refreshQueued = false;
    let timer: number | undefined;
    let lastRefreshAt = 0;
    const isVisible = () => document.visibilityState === "visible";

    const sync = async () => {
      if (!active || running || !isVisible()) return;
      running = true;
      try {
        do {
          refreshQueued = false;
          lastRefreshAt = Date.now();
          await refresh();
        } while (active && refreshQueued && isVisible());
      } finally {
        running = false;
      }
    };

    const queueRefresh = () => {
      if (!active || !isVisible()) return;
      refreshQueued = true;
      if (!running && timer === undefined) {
        timer = window.setTimeout(() => {
          timer = undefined;
          void sync();
        }, 100);
      }
    };

    const channel = supabase
      .channel(topic)
      .on("broadcast", { event: CLASS_SCHEDULE_CHANGED }, queueRefresh)
      .subscribe((status) => {
        if (!active) return;
        connected = status === "SUBSCRIBED";
        if (connected) {
          setConnection("connected");
          queueRefresh();
        } else {
          setConnection("reconnecting");
        }
      });

    queueRefresh();
    const fallback = poll ? window.setInterval(() => {
      // Reconcile occasionally in case an update was saved but its broadcast failed.
      const interval = connected ? 120_000 : 30_000;
      if (!running && Date.now() - lastRefreshAt >= interval) queueRefresh();
    }, 30_000) : undefined;
    document.addEventListener("visibilitychange", queueRefresh);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(fallback);
      document.removeEventListener("visibilitychange", queueRefresh);
      void supabase.removeChannel(channel);
    };
  }, [refresh, poll, topic]);

  return connection;
}
