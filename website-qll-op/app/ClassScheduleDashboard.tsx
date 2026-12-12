"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardDatePicker from "./DashboardDatePicker";
import { firstDailyReportDay, firstMonthlyReportDay } from "./classScheduleReportRange";

interface DailyStats {
  day: string;
  requests: number;
  added: number;
  cancelled: number;
}

type ReportSnapshot = {
  data: DailyStats[];
  last_synced_at: string | null;
  coverage_start: string | null;
  shifts: string[];
  teams: string[];
  employees: string[];
  monthly?: ReportSnapshot;
};

export function createClassScheduleReportLoader() {
  const cache = new Map<string, { expiresAt: number; request: Promise<ReportSnapshot | null> }>();
  let refreshAfter = 0;
  const load = (query: string) => {
    const now = Date.now();
    const previous = cache.get(query);
    if (previous && previous.expiresAt > now) return previous.request;
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(key);
    }
    const request = (async () => {
      const response = await fetch(`/api/class-schedule/stats?${query}`);
      if (response.status === 401) return null;
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.data)) throw new Error(body.error || "Chưa tải được thống kê.");
      return body as ReportSnapshot;
    })();
    cache.set(query, { expiresAt: now + 5 * 60_000, request });
    void request.then(
      (data) => { if (data === null && cache.get(query)?.request === request) cache.delete(query); },
      () => { if (cache.get(query)?.request === request) cache.delete(query); },
    );
    return request;
  };
  return Object.assign(load, {
    refreshDeadline: () => refreshAfter,
    invalidate: (query: string) => {
      if (Date.now() < refreshAfter) return false;
      refreshAfter = Date.now() + 15_000;
      cache.delete(query);
      return true;
    },
  });
}

const series = [
  { key: "requests", label: "Yêu cầu mới", total: "Tổng yêu cầu", light: "#0284c7", dark: "#38bdf8" },
  { key: "added", label: "Đã Add lớp", total: "Đã Add lớp", light: "#047857", dark: "#34d399" },
  { key: "cancelled", label: "Đã hủy", total: "Đã hủy", light: "#e11d48", dark: "#fb7185" },
] as const;
const pendingTone = { light: "#92400e", dark: "#fcd34d" };
const zeroTone = { light: "#64748b", dark: "#94a3b8" };

const number = new Intl.NumberFormat("vi-VN");
const percentage = new Intl.NumberFormat("vi-VN", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const vietnamDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" });
const vietnamDateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "short",
});
const dayMs = 86_400_000;
const maxDailyDays = 31;
const offsetDay = (day: string, offset: number) => new Date(Date.parse(day + "T00:00:00Z") + offset * dayMs).toISOString().slice(0, 10);
const reportStart = (day: string) => day < firstDailyReportDay ? firstDailyReportDay : day;
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const displayDate = (day: string) => `${shortDate(day)}/${day.slice(0, 4)}`;
const rate = (part: number, whole: number) => whole ? part / whole : 0;

function recentWeek() {
  const end = vietnamDate.format(new Date());
  const start = new Date(Date.parse(end + "T00:00:00Z") - 6 * dayMs).toISOString().slice(0, 10);
  return { start: reportStart(start), end };
}

function downloadCsv(rows: DailyStats[], start: string, end: string) {
  const lines = [
    "Ngày,Yêu cầu mới,Đã Add lớp,Đã hủy,Tỷ lệ Add lớp",
    ...rows.map(({ day, requests, added, cancelled }) =>
      [displayDate(day), requests, added, cancelled, (rate(added, requests) * 100).toFixed(1) + "%"].join(",")
    ),
  ];
  const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `yeu-cau-add-lop_${start}_${end}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export default function ClassScheduleDashboard({ theme, onSessionExpired, loadReport }: {
  theme: "light" | "dark";
  onSessionExpired: () => void;
  loadReport: ReturnType<typeof createClassScheduleReportLoader>;
}) {
  const [{ start, end }, setRange] = useState(recentWeek);
  const [result, setResult] = useState<ReportSnapshot & { key: string; start: string; end: string }>();
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  const [revision, setRevision] = useState(0);
  const today = vietnamDate.format(new Date());
  const yearNow = Number(today.slice(0, 4));
  const [year, setYear] = useState(yearNow);
  const [filters, setFilters] = useState({ shift: "", team: "", employee: "" });
  const [refreshDeadline, setRefreshDeadline] = useState(loadReport.refreshDeadline);
  useEffect(() => {
    if (!refreshDeadline) return;
    const timer = window.setTimeout(() => setRefreshDeadline(0), Math.max(0, refreshDeadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [refreshDeadline]);
  const filterQuery = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const dailyQuery = `start=${start}&end=${end}&year=${year}${filterQuery ? `&${filterQuery}` : ""}`;
  const refreshReport = (query: string, update: () => void) => {
    if (!loadReport.invalidate(query)) return;
    setRefreshDeadline(loadReport.refreshDeadline());
    update();
  };
  const latestEnd = offsetDay(start, maxDailyDays - 1);
  const days = (Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / dayMs + 1;
  const valid = days >= 1 && days <= maxDailyDays && start >= firstDailyReportDay && end <= today;
  const requestKey = `${dailyQuery}/${revision}`;
  const loaded = result?.key === requestKey ? result : undefined;
  const rows = loaded?.data ?? [];
  const error = failure?.key === requestKey ? failure.message : undefined;
  const loading = valid && !loaded && !error;

  useEffect(() => {
    if (!valid) return;
    let active = true;
    async function load() {
      try {
        const snapshot = await loadReport(dailyQuery);
        if (!active) return;
        if (snapshot === null) {
          onSessionExpired();
          return;
        }
        setResult({ ...snapshot, key: requestKey, start, end });
      } catch (problem) {
        if (active) setFailure({
          key: requestKey,
          message: problem instanceof Error ? problem.message : "Chưa tải được thống kê.",
        });
      }
    }
    void load();
    return () => { active = false; };
  }, [start, end, valid, requestKey, dailyQuery, onSessionExpired, loadReport]);

  const totals = rows.reduce((acc, row) => ({
    requests: acc.requests + row.requests,
    added: acc.added + row.added,
    cancelled: acc.cancelled + row.cancelled,
  }), { requests: 0, added: 0, cancelled: 0 });
  const addedRate = rate(totals.added, totals.requests);
  const cancelledRate = rate(totals.cancelled, totals.requests);
  const processed = totals.added + totals.cancelled;
  const processedRate = rate(processed, totals.requests);
  const pending = totals.requests - totals.added - totals.cancelled;
  const dark = theme === "dark";
  const metrics = series.map((item) => ({ ...item, color: item[theme] }));
  const statuses = [
    { ...metrics[1], count: totals.added },
    { ...metrics[2], count: totals.cancelled },
    { key: "pending", label: "Chờ xử lý", color: pendingTone[theme], count: pending },
  ];
  const surface = dark ? "bg-[#151b2b] border-white/10" : "bg-white border-slate-200";
  const panel = `ops-qll-card min-w-0 rounded-2xl border p-4 ${surface}`;
  const control = `h-[38px] rounded-xl border px-3 text-sm ${surface}`;
  const muted = dark ? "text-slate-300" : "text-slate-600";
  const errorText = dark ? "text-rose-300" : "text-rose-700";
  const chartBackground = dark ? "#151b2b" : "#fff";
  const grid = dark ? "#334155" : "#e2e8f0";
  const axis = dark ? "#cbd5e1" : "#475569";
  const chartText = dark ? "#f1f5f9" : "#0f172a";

  return (
    <div className={`min-h-0 min-w-0 flex-1 overflow-auto px-4 py-5 [scrollbar-gutter:stable] sm:px-6 2xl:px-8 ${dark ? "text-slate-100" : "text-slate-900"}`}
      style={{ colorScheme: theme }}>
      <div className="w-full min-w-0">
        <p className={`text-sm ${muted}`}>Thống kê theo ngày tạo yêu cầu (giờ Việt Nam)</p>
        <p className={`mt-1 text-sm ${muted}`}>
          Số liệu cập nhật định kỳ lúc 08:30 | 10:00 | 12:00 | 14:00 | 17:00 | 22:00. Khóa sổ lúc 00:10.
          {loaded?.last_synced_at && ` Cập nhật gần nhất lúc ${vietnamDateTime.format(new Date(loaded.last_synced_at))}.`}
        </p>

        <div className={`my-4 flex flex-wrap items-end gap-2.5 text-sm ${muted}`}>
          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto">
            <DashboardDatePicker label="Từ ngày" theme={theme} value={start} min={reportStart(offsetDay(end, 1 - maxDailyDays))} max={end}
              onChange={(date) => setRange({ start: date, end })} />
            <DashboardDatePicker label="Đến ngày" theme={theme} value={end} min={start} max={latestEnd < today ? latestEnd : today}
              onChange={(date) => setRange({ start, end: date })} alignEnd />
          </div>
          <button type="button" className={control} onClick={() => setRange(recentWeek())}>7 ngày gần nhất</button>
          {([["shift", "Ca", result?.shifts, result?.monthly?.shifts], ["team", "Team", result?.teams, result?.monthly?.teams], ["employee", "Nhân sự", result?.employees, result?.monthly?.employees]] as const)
            .map(([key, label, dailyOptions, monthlyOptions]) => (
              <select key={key} aria-label={label} className={control} value={filters[key]}
                onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
                <option value="">{label} · Tất cả</option>
                {[...new Set([...(dailyOptions ?? []), ...(monthlyOptions ?? []), filters[key]].filter(Boolean))].map((option) =>
                  <option key={option} value={option}>{option}</option>)}
              </select>
            ))}
          <button type="button" className={control} onClick={() => refreshReport(dailyQuery, () => setRevision((value) => value + 1))}
            disabled={!valid || loading || Boolean(refreshDeadline)}>Tải lại dữ liệu</button>
          {valid && <span className="ml-auto flex h-[38px] items-center tabular-nums">{number.format(days)} ngày</span>}
        </div>

        <div className="mb-2 flex h-10 flex-col justify-center overflow-hidden text-xs sm:h-8">
          {!valid ? <p role="alert" className={errorText}>Chọn tối đa {maxDailyDays} ngày từ {displayDate(firstDailyReportDay)} đến hôm nay.</p>
            : error ? <p role="alert" className={errorText}>{error}</p>
            : loading ? <p role="status" className={muted}>Đang tải thống kê…</p> : null}
          {loaded && !loaded.coverage_start && <p className={muted}>Chưa có ngày nào được khóa sổ.</p>}
          {loaded?.coverage_start && loaded.coverage_start > start && (
            <p className={muted}>Dữ liệu đã chốt có từ {displayDate(loaded.coverage_start)}.</p>
          )}
        </div>
        <div aria-busy={loading}>
            <dl className="mb-4 grid gap-3 sm:grid-cols-3">
              {metrics.map((item) => (
                <div key={item.key} className={`${panel} ops-qll-lift`}>
                  <dt className={`text-sm font-semibold ${muted}`}>{item.total}</dt>
                  <dd className="mt-1 text-3xl font-semibold tabular-nums" style={{ color: item.color }}>{loaded?.data.length ? number.format(totals[item.key]) : "—"}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="daily-chart" className={`${panel} mb-4`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 id="daily-chart" className="font-bold">Xu hướng theo ngày</h2>
                <ul className={`flex flex-wrap gap-3 text-xs ${muted}`}>
                  {metrics.map((item) => <li key={item.key} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: item.color }} />{item.label}
                  </li>)}
                </ul>
              </div>
              <div className="h-60 overflow-x-auto overflow-y-hidden">
                <div className="h-56" style={{ minWidth: Math.max(380, rows.length * (rows.length <= 14 ? 62 : 34)) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rows} margin={{ top: 19, right: 4, left: 0, bottom: 0 }} barGap={4}>
                      <CartesianGrid vertical={false} stroke={grid} />
                      <XAxis dataKey="day" tickFormatter={shortDate} tick={{ fill: axis, fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={31} tick={{ fill: axis, fontSize: 11 }} tickLine={false} axisLine={false}
                        domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.15))]} />
                      <Tooltip labelFormatter={(day) => displayDate(String(day))}
                        position={{ y: 8 }} isAnimationActive={false} wrapperStyle={{ pointerEvents: "none" }}
                        contentStyle={{ background: chartBackground, borderColor: grid, borderRadius: 10 }}
                        labelStyle={{ color: chartText }} itemStyle={{ color: axis }} cursor={{ fill: grid, opacity: .45 }} />
                      {metrics.map((item) => <Bar key={item.key} dataKey={item.key} name={item.label} fill={item.color}
                        radius={[5, 5, 0, 0]} maxBarSize={30} isAnimationActive={false}>
                        {rows.length <= 14 && <LabelList dataKey={item.key} position="top" fill={chartText} fontSize={11} />}
                      </Bar>)}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(255px,1fr)_minmax(0,2fr)]">
              <section aria-labelledby="processing-rates" className={`${panel} self-start`}>
                <h2 id="processing-rates" className="mb-4 font-bold">Tỷ lệ xử lý yêu cầu</h2>
                <div className="flex flex-wrap items-center gap-4">
                  <div aria-hidden="true" className="grid size-32 shrink-0 place-items-center rounded-full" style={{
                    background: `conic-gradient(${statuses[0].color} ${addedRate * 100}%, ${statuses[1].color} ${addedRate * 100}% ${(addedRate + cancelledRate) * 100}%, ${statuses[2].color} ${(addedRate + cancelledRate) * 100}%)`,
                  }}>
                    <div className="grid size-[100px] place-content-center rounded-full text-center" style={{ background: chartBackground }}>
                      <strong className="text-xl tabular-nums" style={{ color: totals.added ? metrics[1].color : zeroTone[theme] }}>
                        {totals.requests ? percentage.format(addedRate) : "—"}
                      </strong>
                      <span className={`text-xs ${muted}`}>Đã Add lớp</span>
                    </div>
                  </div>
                  <dl className="space-y-2 text-xs">
                    {statuses.map((item) => <div key={item.key}>
                      <dt className="flex items-center gap-1.5 font-semibold" style={{ color: item.color }}>
                        <span className="size-2 rounded-full" style={{ background: item.color }} />{item.label}
                      </dt>
                      <dd className="ml-3.5 mt-0.5 font-semibold tabular-nums" style={{ color: item.count ? item.color : zeroTone[theme] }}>
                        {percentage.format(rate(item.count, totals.requests))} · {number.format(item.count)}
                      </dd>
                    </div>)}
                  </dl>
                </div>
                {totals.requests > 0 && (
                  <p className={`mt-4 text-xs ${muted}`}>
                    Đã xử lý {number.format(processed)} / {number.format(totals.requests)} yêu cầu ({percentage.format(processedRate)}), gồm Add lớp và hủy.
                  </p>
                )}
              </section>

              <section aria-labelledby="daily-table" className={`${panel} ops-qll-table`}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="daily-table" className="font-bold">Chi tiết theo ngày</h2>
                  <button type="button" className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${surface} ${dark ? "text-sky-300 hover:bg-white/10" : "text-sky-700 hover:bg-sky-50"}`}
                    disabled={!valid || !loaded?.data.length || Boolean(error)}
                    onClick={() => downloadCsv(rows, start, end)}>Tải CSV</button>
                </div>
                <div className="h-60 overflow-auto [scrollbar-gutter:stable] sm:h-64">
                  <table className="w-full whitespace-nowrap text-xs">
                    <thead className={`sticky top-0 ${dark ? "bg-[#202b40]" : "bg-slate-100"}`}>
                      <tr>
                        <th scope="col" className="px-2 py-2 text-left">Ngày</th>
                        {metrics.map((item) => <th key={item.key} scope="col" className="px-2 py-2 text-right" style={{ color: item.color }}>{item.label}</th>)}
                        <th scope="col" className="px-2 py-2 text-right" style={{ color: metrics[1].color }}>Tỷ lệ Add lớp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => <tr key={row.day} className={`border-b ${dark ? "border-white/10 even:bg-white/5" : "border-slate-100 even:bg-slate-50"}`}>
                        <th scope="row" className="px-2 py-2 text-left font-medium"><time dateTime={row.day}>{displayDate(row.day)}</time></th>
                        {metrics.map((item) => (
                          <td key={item.key} className="px-2 py-2 text-right font-semibold tabular-nums"
                            style={{ color: row[item.key] ? item.color : zeroTone[theme] }}>{number.format(row[item.key])}</td>
                        ))}
                        <td className="px-2 py-2 text-right tabular-nums">
                          <span className={`inline-block min-w-14 rounded-md px-1.5 py-0.5 text-center font-semibold ${row.added ? dark ? "bg-emerald-400/10" : "bg-emerald-50" : ""}`}
                            style={{ color: row.added ? metrics[1].color : zeroTone[theme] }}>
                            {percentage.format(rate(row.added, row.requests))}
                          </span>
                        </td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
        </div>
        <MonthlyClassSchedule yearNow={yearNow} year={year} setYear={setYear} snapshot={loaded?.monthly}
          loading={loading} error={error} panel={panel} control={control} muted={muted} errorText={errorText} dark={dark} />
      </div>
    </div>
  );
}

function MonthlyClassSchedule({ yearNow, year, setYear, snapshot, loading, error, panel, control, muted, errorText, dark }: {
  yearNow: number;
  year: number;
  setYear: (year: number) => void;
  snapshot?: ReportSnapshot;
  loading: boolean;
  error?: string;
  panel: string;
  control: string;
  muted: string;
  errorText: string;
  dark: boolean;
}) {
  const rows = snapshot?.data.filter((row) => row.day !== firstMonthlyReportDay || row.requests > 0) ?? [];
  const heading = dark ? "bg-[#202b40]" : "bg-slate-100";
  const rowStyle = dark ? "border-white/10 even:bg-white/5" : "border-slate-100 even:bg-slate-50";
  const theme = dark ? "dark" : "light";

  return (
    <section aria-labelledby="monthly-table" className={`${panel} ops-qll-table mt-4`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="monthly-table" className="font-bold">Tổng hợp theo tháng</h2>
        <label className={`flex items-center gap-2 text-xs font-semibold ${muted}`}>
          Năm
          <select className={control} value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {Array.from({ length: yearNow - 2026 + 1 }, (_, i) => yearNow - i).map((option) =>
              <option key={option} value={option}>{option}</option>
            )}
          </select>
        </label>
      </div>
      {loading ? <p className={`text-sm ${muted}`} role="status">Đang tải theo tháng…</p> :
        error ? <p className={`text-sm ${errorText}`} role="alert">{error}</p> : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
            <div className="min-w-0 overflow-x-auto">
              <table className="w-full whitespace-nowrap text-xs">
                <thead className={heading}>
                  <tr>
                    <th scope="col" className="px-2 py-2 text-left">Tháng</th>
                    {series.map((item) => <th key={item.key} scope="col" className="px-2 py-2 text-right" style={{ color: item[theme] }}>{item.label}</th>)}
                    <th scope="col" className="px-2 py-2 text-right" style={{ color: pendingTone[theme] }}>Chờ xử lý</th>
                    <th scope="col" className="px-2 py-2 text-right" style={{ color: series[1][theme] }}>Tỷ lệ Add lớp</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => <tr key={row.day} className={`border-b ${rowStyle}`}>
                    <th scope="row" className="px-2 py-2 text-left font-medium">{row.day.slice(5, 7)}/{row.day.slice(0, 4)}</th>
                    {series.map((item) => <td key={item.key} className="px-2 py-2 text-right font-semibold tabular-nums"
                      style={{ color: row[item.key] ? item[theme] : zeroTone[theme] }}>{number.format(row[item.key])}</td>)}
                    <td className="px-2 py-2 text-right font-semibold tabular-nums"
                      style={{ color: row.requests > row.added + row.cancelled ? pendingTone[theme] : zeroTone[theme] }}>
                      {number.format(row.requests - row.added - row.cancelled)}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums"
                      style={{ color: row.added ? series[1][theme] : zeroTone[theme] }}>
                      {percentage.format(rate(row.added, row.requests))}
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <MonthlyCompletionChart rows={rows} theme={theme} />
          </div>
        )}
    </section>
  );
}

const monthlyChartStatuses = [
  { label: series[1].label, fill: "#21e6a2", light: "#047857", dark: "#53f3bb" },
  { label: series[2].label, fill: "#ff526f", light: "#be123c", dark: "#ff8095" },
  { label: "Chờ xử lý", fill: "#ffd43b", ...pendingTone },
];

function MonthlyCompletionChart({ rows, theme }: { rows: DailyStats[]; theme: "light" | "dark" }) {
  const [added, cancelled] = monthlyChartStatuses;
  const surface = theme === "dark" ? "border-white/10 bg-white/[0.03]" : "border-slate-200 bg-slate-50";
  const track = theme === "dark" ? "bg-white/10" : "bg-slate-200";
  const separator = theme === "dark" ? "divide-[#1c2333]" : "divide-white";
  const grid = "grid grid-cols-[3.5rem_minmax(0,1fr)_3.25rem_3.25rem] items-center gap-x-2";

  return (
    <figure className={`min-w-0 rounded-xl border p-3 ${surface}`}>
      <figcaption className="mb-2 text-sm font-semibold">Tỷ lệ theo tháng</figcaption>
      <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {monthlyChartStatuses.map((status) => (
          <li key={status.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: status.fill }} />
            {status.label}
          </li>
        ))}
      </ul>
      <div className={`${grid} mb-1 text-[11px] font-semibold`} aria-hidden="true">
        <span className="col-span-2">Tháng</span>
        <span className="text-right" style={{ color: added[theme] }}>Đã Add</span>
        <span className="text-right" style={{ color: cancelled[theme] }}>Đã hủy</span>
      </div>
      <ul className="space-y-2 text-xs tabular-nums">
        {rows.map((row) => {
          const shares = [row.added, row.cancelled, row.requests - row.added - row.cancelled]
            .map((count) => rate(count, row.requests));
          const month = `${row.day.slice(5, 7)}/${row.day.slice(0, 4)}`;
          const summary = row.requests
            ? monthlyChartStatuses.map((status, index) => `${status.label} ${percentage.format(shares[index])}`).join(" · ")
            : "Không có yêu cầu";
          return (
            <li key={row.day} className={grid}>
              <span>{month}</span>
              <div role="img" aria-label={summary} title={summary} className={`flex h-5 divide-x-2 overflow-hidden rounded-full ${track} ${separator}`}>
                {monthlyChartStatuses.map((status, index) => shares[index] > 0 && (
                  <span key={status.label} style={{ width: `${shares[index] * 100}%`, backgroundColor: status.fill }} />
                ))}
              </div>
              <span aria-hidden="true" className="text-right font-semibold" style={{ color: row.added ? added[theme] : zeroTone[theme] }}>
                {percentage.format(shares[0])}
              </span>
              <span aria-hidden="true" className="text-right font-semibold" style={{ color: row.cancelled ? cancelled[theme] : zeroTone[theme] }}>
                {percentage.format(shares[1])}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
