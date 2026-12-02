"use client";

import { useEffect, useState } from "react";
import { parentNotifiedStorageKey, readParentNotifiedIds, useMyStudentAddRequests } from "./useMyStudentAddRequests";

export default function ParentScheduleReminder({ displayName, onOpenList }: {
  displayName: string;
  onOpenList: () => void;
}) {
  const { requests, errorMessage } = useMyStudentAddRequests(displayName, undefined, { realtime: false });
  const [notifiedIds, setNotifiedIds] = useState(() => readParentNotifiedIds(displayName));
  const [openedList, setOpenedList] = useState(false);
  const reminderKey = `qll_schedule_reminder_seen:${displayName.trim().toLowerCase()}`;
  const today = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  const [shownDay] = useState(() => {
    try {
      return localStorage.getItem(reminderKey);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === parentNotifiedStorageKey(displayName)) {
        setNotifiedIds(readParentNotifiedIds(displayName));
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [displayName]);

  const notified = new Set(notifiedIds);
  const remaining = requests.filter(
    (request) => request.is_done && !request.is_cancelled && !notified.has(String(request.id)),
  ).length;
  const visible = remaining > 0 && !errorMessage && shownDay !== today && !openedList;
  useEffect(() => {
    if (!visible) return;
    try {
      localStorage.setItem(reminderKey, today);
    } catch {
      // Keep the reminder available if the browser blocks local storage.
    }
  }, [visible, reminderKey, today]);

  if (!visible) return null;

  return (
    <aside
      aria-label="Nhắc báo lịch học"
      className="fixed top-20 left-1/2 z-50 flex w-max max-w-[calc(100%_-_2rem)] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-amber-400 bg-amber-100 px-4 py-3 text-amber-950 shadow-lg"
    >
      <p role="status" className="text-sm font-semibold">
        {remaining} yêu cầu đã xếp, chưa xác nhận báo lịch
      </p>
      <button
        type="button"
        onClick={() => {
          setOpenedList(true);
          onOpenList();
        }}
        className="cursor-pointer rounded-full bg-gradient-to-r from-blue-700 to-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
      >
        Xem danh sách →
      </button>
    </aside>
  );
}
