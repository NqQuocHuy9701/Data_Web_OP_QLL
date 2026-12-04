import { NextResponse } from "next/server";
import { hasAdminSession } from "../../_lib/admin-session";
import { firstDailyReportDay, firstMonthlyReportDay } from "../../../classScheduleReportRange";

const dayMs = 86_400_000;
const vietnamDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Phiên Admin đã hết hiệu lực." }, { status: 401, headers });
  }

  const params = new URL(request.url).searchParams;
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  const startTime = parseDay(start);
  const endTime = parseDay(end);
  const year = params.get("year");
  const today = vietnamDate.format(new Date());
  const monthlyOnly = year !== null && !params.has("start") && !params.has("end");
  const validDays = startTime !== null && endTime !== null && endTime >= startTime
    && endTime - startTime < 31 * dayMs && start >= firstDailyReportDay && end <= today;
  const valid = (monthlyOnly || validDays) &&
    (year === null || (/^\d{4}$/.test(year) && year >= firstMonthlyReportDay.slice(0, 4) && year <= today.slice(0, 4)));
  if (!valid) {
    return NextResponse.json({ error: "Khoảng thời gian không hợp lệ." }, { status: 400, headers });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "Máy chủ chưa cấu hình Supabase." }, { status: 503, headers });
  }

  const filters = ["shift", "team", "employee"] as const;
  if (filters.some((filter) => (params.get(filter)?.length ?? 0) > 200)) {
    return NextResponse.json({ error: "Bộ lọc không hợp lệ." }, { status: 400, headers });
  }
  const monthFirst = year === null ? null : `${year}-01-01` < firstMonthlyReportDay ? firstMonthlyReportDay : `${year}-01-01`;
  const monthLast = year === null ? null : `${year}-12-31` < today ? `${year}-12-31` : today;
  try {
    const response = await fetch(new URL("/rest/v1/rpc/read_class_schedule_dashboard", url), {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: request.signal,
      body: JSON.stringify({
        first_day: monthlyOnly ? monthFirst : start, last_day: monthlyOnly ? monthLast : end, monthly: monthlyOnly,
        month_first: monthlyOnly ? null : monthFirst, month_last: monthlyOnly ? null : monthLast,
        filter_shift: params.get("shift"), filter_team: params.get("team"), filter_employee: params.get("employee"),
      }),
    });
    if (response.ok) {
      const snapshot = await response.json();
      if (Array.isArray(snapshot?.data)) return NextResponse.json(snapshot, { headers });
    }
  } catch {
    // Keep report failures confined to the snapshot layer.
  }
  return NextResponse.json({ error: "Chưa tải được số liệu đã chốt. Vui lòng thử lại." }, { status: 502, headers });
}

function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time;
}
