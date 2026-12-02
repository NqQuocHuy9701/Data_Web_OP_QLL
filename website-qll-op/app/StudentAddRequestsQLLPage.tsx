"use client";

import React, { useMemo } from "react";
import { formatTimestamp, useMyStudentAddRequests } from "./useMyStudentAddRequests";

interface StudentAddRequestsQLLPageProps {
  theme: "light" | "dark";
  displayName: string;
  classRows: readonly { "Mã lớp"?: string; "Lịch học"?: string }[];
  loadingClassRows: boolean;
  onRefreshClasses: () => void;
}

export default function StudentAddRequestsQLLPage({
  theme,
  displayName,
  classRows,
  loadingClassRows,
  onRefreshClasses,
}: StudentAddRequestsQLLPageProps) {
  const { requests, loading, refreshing, setRefreshing, errorMessage, loadRequests } = useMyStudentAddRequests(displayName);

  const scheduleByClassCode = useMemo(() => {
    const schedules = new Map<string, string>();
    for (const row of classRows) {
      const code = row["Mã lớp"]?.trim().toUpperCase();
      const schedule = row["Lịch học"]?.trim();
      if (code && schedule && !schedules.has(code)) schedules.set(code, schedule);
    }
    return schedules;
  }, [classRows]);

  const pendingCount = useMemo(
    () =>
      requests.filter(
        (request) => !request.is_done && !request.is_cancelled,
      ).length,
    [requests],
  );

  const panel =
    theme === "dark"
      ? "bg-[#151b2b] border-white/5"
      : "bg-white border-slate-100";
  const heading = theme === "dark" ? "text-white" : "text-slate-800";
  const muted = theme === "dark" ? "text-slate-400" : "text-slate-500";
  const reminder = theme === "dark" ? "text-amber-300" : "text-amber-800";
  const isRefreshing = refreshing || loadingClassRows;

  return (
    <div className="flex-1 px-8 pt-5 pb-6 min-h-0 flex flex-col gap-4 animate-fade-slide-up">
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className={`text-xl font-extrabold ${heading}`}>
            Học sinh add lớp
          </h1>
          <p className={`text-sm mt-1 ${muted}`}>
            Theo dõi trạng thái các yêu cầu Add lớp bạn đã gửi.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3.5 py-2 rounded-xl border bg-amber-50 text-amber-700 border-amber-200 font-bold text-xs">
            Đang chờ: {pendingCount}
          </span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => {
              setRefreshing(true);
              void loadRequests();
              onRefreshClasses();
            }}
            className={`ops-action px-3.5 py-2 rounded-full text-xs font-bold border disabled:opacity-50 ${
              theme === "dark"
                ? "border-white/10 text-slate-300 hover:bg-white/5"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {isRefreshing ? "Đang tải..." : "Làm mới"}
          </button>
        </div>
      </div>

      <section
        className={`rounded-3xl border flex flex-col min-h-0 flex-1 overflow-hidden ${panel}`}
      >
        {errorMessage && (
          <div
            role="alert"
            className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex-1 overflow-auto custom-scrollbar">
          <table className="w-full min-w-[1100px] text-sm text-left whitespace-nowrap">
            <thead
              className={`sticky top-0 z-10 border-b text-[11px] uppercase tracking-wider ${
                theme === "dark"
                  ? "bg-[#1a2235] border-white/5 text-slate-400"
                  : "bg-slate-50 border-slate-100 text-slate-500"
              }`}
            >
              <tr>
                <th className="px-5 py-4">Thời gian gửi</th>
                <th className="px-5 py-4">Mã lớp</th>
                <th className="px-5 py-4">Môn học</th>
                <th className="px-5 py-4">SID/CID</th>
                <th className="px-5 py-4">Trạng thái vận hành</th>
                <th className="px-5 py-4">Lịch học</th>
                <th className="px-5 py-4">Lưu ý</th>
                <th className="px-5 py-4">Note</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y ${
                theme === "dark" ? "divide-white/5" : "divide-slate-50"
              }`}
            >
              {loading ? (
                <tr>
                  <td colSpan={8} className={`px-5 py-16 text-center ${muted}`}>
                    Đang tải danh sách...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={8} className={`px-5 py-16 text-center ${muted}`}>
                    Bạn chưa gửi yêu cầu Add lớp nào.
                  </td>
                </tr>
              ) : (
                requests.map((request) => (
                  <tr
                    key={request.id}
                    className={`transition-colors ${
                      theme === "dark"
                        ? "hover:bg-[#1e293b]"
                        : "hover:bg-sky-50/40"
                    }`}
                  >
                    <td className={`px-5 py-4 text-xs ${muted}`}>
                      {formatTimestamp(request.timestamp)}
                    </td>
                    <td className="px-5 py-4 font-bold text-sky-500">
                      {request.ma_lop || "-"}
                    </td>
                    <td className={`px-5 py-4 ${heading}`}>
                      {request.mon_hoc || "-"}
                    </td>
                    <td className="px-5 py-4 font-semibold text-orange-500">
                      {request.sid_cid || "-"}
                    </td>
                    <td className="px-5 py-4">
                      {request.is_cancelled ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-xs border ${
                            theme === "dark"
                              ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                              : "bg-rose-50 text-rose-600 border-rose-200"
                          }`}
                        >
                          ⛔ Đã hủy
                        </span>
                      ) : request.is_done ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-xs border ${
                            theme === "dark"
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          ✅ Đã xếp
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-xs border ${
                            theme === "dark"
                              ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          ⏳ Đang chờ vận hành xử lý
                        </span>
                      )}
                    </td>
                    <td className={`min-w-36 max-w-64 px-5 py-4 text-xs whitespace-pre-wrap wrap-anywhere ${heading}`}>
                      {request.is_done && !request.is_cancelled
                        ? scheduleByClassCode.get(request.ma_lop?.trim().toUpperCase() ?? "") ??
                          (loadingClassRows ? "Đang tải lịch học…" : "Chưa có lịch học")
                        : "—"}
                    </td>
                    <td className={`min-w-40 max-w-52 px-5 py-4 text-xs whitespace-normal ${muted}`}>
                      {request.is_done && !request.is_cancelled ? (
                        <span className={`font-semibold ${reminder}`}>QLL báo lịch cho PH bạn nhé!</span>
                      ) : "—"}
                    </td>
                    <td className={`max-w-[360px] px-5 py-4 text-xs whitespace-pre-wrap wrap-anywhere ${muted}`}>
                      {request.is_cancelled && request.cancel_reason ? request.cancel_reason : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
