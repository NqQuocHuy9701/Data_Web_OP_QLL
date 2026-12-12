"use client";

import { useEffect, useRef, useState } from "react";
import { MAINTENANCE_GUIDANCE, MAINTENANCE_NOTICE, SITE_MAINTENANCE_API, SITE_MAINTENANCE_CHANGE, SITE_MAINTENANCE_OWNER } from "./siteMaintenance";
import styles from "./MaintenanceControl.module.css";

type MaintenanceStatus = { enabled: boolean; canManage: boolean };

async function readStatus(signal?: AbortSignal): Promise<MaintenanceStatus> {
  const response = await fetch(SITE_MAINTENANCE_API, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not load maintenance status");
  return response.json();
}

function notifyTabs() {
  try {
    localStorage.setItem(SITE_MAINTENANCE_CHANGE, crypto.randomUUID());
  } catch {
    // Other tabs also check the server periodically.
  }
}

export default function MaintenanceControl({
  theme,
}: {
  theme: "light" | "dark";
}) {
  const [status, setStatus] = useState<MaintenanceStatus>();
  const [error, setError] = useState("");
  const [target, setTarget] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [outcome, setOutcome] = useState<boolean | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (target === null && outcome === null) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
  }, [target, outcome]);

  useEffect(() => {
    const controller = new AbortController();
    void readStatus(controller.signal).then((result) => {
      if (!controller.signal.aborted) setStatus(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Không đọc được trạng thái bảo trì. Hãy tải lại trang.");
    });
    return () => controller.abort();
  }, []);

  async function update(enabled: boolean) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(SITE_MAINTENANCE_API, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, pin }),
      });
      const result = await response.json();
      if (!response.ok && ([400, 403].includes(response.status) || result.code === "PIN_UNCONFIGURED")) {
        setPinError(result.error || "Chưa xác nhận được yêu cầu đóng web.");
        return;
      }
      if (!response.ok) throw new Error();
      notifyTabs();
      setStatus((previous) => previous && { ...previous, enabled: result.enabled });
      closeConfirmation();
      setOutcome(result.enabled);
    } catch {
      const current = await readStatus().catch(() => null);
      if (current) setStatus(current);
      if (current?.enabled !== enabled) {
        setError("Chưa xác nhận được thay đổi. Hãy tải lại để kiểm tra trạng thái web.");
      } else {
        notifyTabs();
        setOutcome(enabled);
      }
      closeConfirmation();
    } finally {
      setPending(false);
    }
  }

  function closeConfirmation() {
    setTarget(null);
    setPin("");
    setPinError("");
    setShowPin(false);
  }

  function dismissPopup() {
    if (pending) return;
    closeConfirmation();
    setOutcome(null);
  }

  const enabled = status?.enabled ?? false;

  return (
    <section className={`${styles.panel} ops-qll-card`} data-theme={theme} aria-labelledby="maintenance-title">
      <header className={styles.panelHeader}>
        <span className={styles.panelIcon} aria-hidden="true">🛠</span>
        <div>
          <h2 id="maintenance-title">Quản lý bảo trì website</h2>
          <p>Kiểm soát trạng thái hoạt động của hệ thống</p>
        </div>
      </header>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!status && !error && <p className={styles.hint} role="status">Đang kiểm tra trạng thái web…</p>}
      {status && (
        <div className={styles.statusRow}>
          <span className={styles.statusIcon} aria-hidden="true">🌐</span>
          <div>
            <strong>Trạng thái website</strong>
            <p>{enabled ? "Website đang tạm dừng để bảo trì." : "Website hiện đang hoạt động bình thường."}</p>
          </div>
          <span role="status" className={`${styles.badge} ${enabled ? styles.badgePaused : ""}`}>
            {enabled ? "Đang bảo trì" : "Đang hoạt động"}
          </span>
        </div>
      )}
      {status?.canManage && (
        <div className={styles.panelActions}>
            <button
              type="button"
              disabled={pending}
              onClick={() => setTarget(!enabled)}
              className={styles.primary}
            >
              <span aria-hidden="true">{enabled ? "🔓" : "🔒"}</span>
              {enabled ? "Mở lại website" : "Kích hoạt bảo trì website"}
            </button>
            <p className={styles.hint}>Yêu cầu xác thực mã PIN Admin.</p>
        </div>
      )}
      {status && !status.canManage && (
        <p className={styles.hint}>Đăng nhập lại bằng tài khoản {SITE_MAINTENANCE_OWNER} để thay đổi trạng thái.</p>
      )}
      <dialog
        ref={dialogRef}
        className={`${styles.dialog} ${styles.popupSkin}`}
        aria-labelledby="maintenance-dialog-title"
        onCancel={(event) => { event.preventDefault(); dismissPopup(); }}
      >
        <button className={styles.close} type="button" aria-label="Đóng hộp thoại" onClick={dismissPopup} disabled={pending}>×</button>
        {outcome !== null ? (
          <div className={styles.success}>
            <span className={styles.successIcon} aria-hidden="true">✓</span>
            <h2 id="maintenance-dialog-title">{outcome ? "Đã kích hoạt chế độ bảo trì!" : "Website đã mở lại!"}</h2>
            <p>{outcome ? `Chỉ tài khoản ${SITE_MAINTENANCE_OWNER} có thể truy cập website.` : "Người dùng có thể truy cập website bình thường."}</p>
            {outcome && (
              <div className={styles.notice}>
                <span aria-hidden="true">📣</span>
                <div><strong>Thông báo hiển thị cho người dùng</strong><p>{MAINTENANCE_NOTICE}. {MAINTENANCE_GUIDANCE}</p></div>
              </div>
            )}
            <button className={styles.primary} type="button" onClick={dismissPopup} data-initial-focus>Đóng</button>
          </div>
        ) : target !== null && (
          <>
            <h2 id="maintenance-dialog-title" className={styles.dialogTitle}><span aria-hidden="true">🛡</span> Xác thực quản trị viên</h2>
            <div className={styles.authIntro}>
              <span className={styles.lockIcon} aria-hidden="true">{target ? "🔒" : "🔓"}</span>
              <strong>{target ? "Kích hoạt chế độ bảo trì website" : "Mở lại website"}</strong>
              <p>Nhập mã PIN quản trị viên để tiếp tục.</p>
            </div>
            {target && (
              <div className={styles.warning}>
                <span aria-hidden="true">▲</span>
                <div><strong>Giới hạn truy cập</strong><p>Trong thời gian bảo trì, chỉ tài khoản {SITE_MAINTENANCE_OWNER} có thể truy cập website.</p></div>
              </div>
            )}
            <form onSubmit={(event) => { event.preventDefault(); if (pin && !pending) void update(target); }}>
              <label htmlFor="maintenance-pin" className={styles.pinLabel}>Mã PIN bảo mật Admin</label>
              <div className={styles.pinWrap}>
                <input
                  id="maintenance-pin"
                  className={styles.input}
                  type={showPin ? "text" : "password"}
                  autoComplete="off"
                  maxLength={72}
                  placeholder="Nhập mã PIN"
                  value={pin}
                  disabled={pending}
                  aria-invalid={Boolean(pinError)}
                  aria-describedby={pinError ? "maintenance-pin-error" : undefined}
                  data-initial-focus
                  onChange={(event) => { setPin(event.target.value); setPinError(""); }}
                />
                <button type="button" className={styles.pinToggle} onClick={() => setShowPin(!showPin)} aria-pressed={showPin} aria-label={showPin ? "Ẩn mã PIN" : "Hiện mã PIN"}>{showPin ? "Ẩn" : "Hiện"}</button>
              </div>
              {pinError && <p id="maintenance-pin-error" role="alert" className={styles.error}>{pinError}</p>}
              <div className={styles.dialogActions}>
                <button type="button" className={styles.secondary} onClick={dismissPopup} disabled={pending}>Hủy bỏ</button>
                <button type="submit" className={styles.primary} disabled={!pin || pending} aria-busy={pending}>
                  {pending ? "Đang xác thực…" : target ? "Xác nhận bảo trì" : "Xác nhận mở lại"}
                </button>
              </div>
            </form>
          </>
        )}
      </dialog>
    </section>
  );
}
