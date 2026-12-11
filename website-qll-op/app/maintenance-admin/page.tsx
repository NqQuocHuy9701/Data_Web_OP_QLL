"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isMaintenanceOwnerTab, saveBrowserUser } from "../browserSession";
import { SITE_MAINTENANCE_ADMIN, SITE_MAINTENANCE_OWNER } from "../siteMaintenance";
import { SESSION_VERSION } from "../sessionVersion";
import styles from "../MaintenanceControl.module.css";

export default function MaintenanceAdminPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function checkSession() {
      try {
        if (isMaintenanceOwnerTab()) {
          const response = await fetch("/api/login", { cache: "no-store", signal: controller.signal });
          if (response.ok && (await response.json()).username === SITE_MAINTENANCE_OWNER && !controller.signal.aborted) {
            router.replace(SITE_MAINTENANCE_ADMIN);
            return;
          }
        }
      } catch {
        // Let the administrator sign in if the saved session cannot be verified.
      }
      if (!controller.signal.aborted) setChecking(false);
    }
    const frame = window.requestAnimationFrame(() => void checkSession());
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [router]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: SITE_MAINTENANCE_OWNER, password: form.get("password") }),
      });
      if (!response.ok || (await response.json()).username !== SITE_MAINTENANCE_OWNER) {
        setError("Không đăng nhập được. Hãy kiểm tra mật khẩu và thử lại.");
        return;
      }
      saveBrowserUser({
        sessionVersion: SESSION_VERSION,
        namecode: SITE_MAINTENANCE_OWNER,
        teamLead: "Admin hệ thống",
        role: "Admin",
      });
      router.replace(SITE_MAINTENANCE_ADMIN);
    } catch {
      setError("Không kết nối được. Vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  if (checking) return null;

  return (
    <main className={styles.loginBackdrop}>
      <section className={`${styles.panel} ${styles.popupSkin} ${styles.loginPanel}`} aria-labelledby="maintenance-login-title">
        <header className={styles.panelHeader}>
          <span className={styles.panelIcon} aria-hidden="true">🛠</span>
          <div>
            <h2 id="maintenance-login-title">Đăng nhập quản trị</h2>
          </div>
        </header>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <form className={styles.recoveryForm} onSubmit={signIn}>
          <label>
            Mật khẩu Admin
            <input name="password" type="password" autoComplete="current-password" required className={styles.input} />
          </label>
          <button className={styles.primary} disabled={pending} type="submit">{pending ? "Đang đăng nhập…" : "Vào Quản trị Admin"}</button>
        </form>
      </section>
    </main>
  );
}
