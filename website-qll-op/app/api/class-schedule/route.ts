import { NextResponse } from "next/server";
import { getAdminSessionUsername, hasAdminSession } from "../_lib/admin-session";
import { parseStudentName } from "../../studentName";
import { CLASS_SCHEDULE_CANCELLED_TOPIC, CLASS_SCHEDULE_CHANGED, CLASS_SCHEDULE_TOPIC } from "../../classScheduleEvents";

export const dynamic = "force-dynamic";

const SUPABASE_ENDPOINT =
  "https://sehvatktrqtgsnmvebmm.supabase.co/rest/v1/class_schedule_requests";
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhbGciOiJIUzI1NiIsInJlZiI6InNlaHZhdGt0cnF0Z3NubXZlYm1tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA5MzE5NzEsImV4cCI6MjEwNjUwNzk3MX0.hmQpRDU1sfP_LSWVE96nFEH85Qqw-z9LG3AQU1VXe0E";

async function broadcastClassScheduleChange(cancelled = false) {
  try {
    const topics = cancelled
      ? [CLASS_SCHEDULE_TOPIC, CLASS_SCHEDULE_CANCELLED_TOPIC]
      : [CLASS_SCHEDULE_TOPIC];
    const response = await fetch(
      new URL("/realtime/v1/api/broadcast", SUPABASE_ENDPOINT),
      {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: topics.map((topic) => ({ topic, event: CLASS_SCHEDULE_CHANGED, payload: {} })),
        }),
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!response.ok) console.warn("Add lop broadcast failed:", response.status);
  } catch (error) {
    console.warn("Add lop broadcast failed:", error);
  }
}

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const view = searchParams.get("view");
  const isListView = view === "list";
  const isQllListView = view === "my-list";
  if (isListView && !hasAdminSession(request)) {
    return NextResponse.json(
      {
        success: false,
        error: "Phiên Admin không hợp lệ. Vui lòng đăng xuất và đăng nhập lại.",
      },
      { status: 401 },
    );
  }

  const namecode = searchParams.get("namecode")?.trim();
  if (isQllListView && !namecode) {
    return NextResponse.json(
      { success: false, error: "Thiếu Namecode để tải danh sách Add lớp." },
      { status: 400 },
    );
  }

  const cancelledSince = isQllListView ? searchParams.get("cancelledSince") : null;
  const cancelledAfter = cancelledSince === null ? null : new Date(cancelledSince);
  if (cancelledAfter && Number.isNaN(cancelledAfter.getTime())) {
    return NextResponse.json({ success: false, error: "Thời điểm thông báo không hợp lệ." }, { status: 400 });
  }

  const isDetailedList = isListView || isQllListView;
  const requestedLimit = searchParams.get("limit");
  const previewLimit = cancelledAfter ? 10 : isQllListView && requestedLimit && /^(?:[1-9]|10)$/.test(requestedLimit)
    ? Number(requestedLimit)
    : null;
  const supabaseKey = isDetailedList
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : SUPABASE_ANON_KEY;
  if (!supabaseKey) {
    return NextResponse.json(
      { success: false, error: "Server chưa cấu hình khóa Supabase phù hợp." },
      { status: 503 },
    );
  }

  const counts: Record<string, number> = Object.create(null);
  const requests: unknown[] = [];
  const pageSize = previewLimit ?? 1000;
  const deadline = AbortSignal.timeout(15_000);

  try {
    if (!isDetailedList) {
      const response = await fetch(
        new URL("rpc/count_pending_class_schedule_requests", SUPABASE_ENDPOINT),
        {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
          },
          cache: "no-store",
          signal: deadline,
        },
      );

      if (response.ok) {
        return NextResponse.json({ success: true, data: await response.json() });
      }

      const error = await response.json();
      // Keep counts available while the database migration is being rolled out.
      if (response.status !== 404 || error.code !== "PGRST202") {
        throw new Error(`Supabase count request failed (${response.status}).`);
      }
    }

    for (let offset = 0; ; offset += pageSize) {
      const selectedColumns = isListView
        ? "id,ma_lop,mon_hoc,nguoi_tao,team,sid_cid,student_name,timestamp,is_done,is_cancelled,created_at,processed_by,processed_at,cancel_reason"
        : isQllListView
          ? "id,ma_lop,mon_hoc,sid_cid,timestamp,is_done,is_cancelled,cancel_reason"
          : "ma_lop";
      const activeFilters = isListView
        ? ""
        : isQllListView
          ? `&nguoi_tao=eq.${encodeURIComponent(namecode!)}`
          : "&is_done=eq.false&is_cancelled=eq.false";
      const order = isListView
        ? "timestamp.desc,id.desc"
        : cancelledAfter
          ? "processed_at.desc,id.desc"
          : isQllListView
          ? "id.desc"
          : "id.asc";
      const cancellationFilters = cancelledAfter
        ? `&is_cancelled=eq.true&cancel_reason=not.is.null&processed_at=gte.${encodeURIComponent(cancelledAfter.toISOString())}`
        : "";
      const response = await fetch(
        `${SUPABASE_ENDPOINT}?select=${selectedColumns}${activeFilters}${cancellationFilters}&order=${order}`,
        {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            Range: `${offset}-${offset + pageSize - 1}`,
            "Range-Unit": "items",
          },
          cache: "no-store",
          signal: deadline,
        },
      );

      if (!response.ok) {
        const error = await response.text();
        console.error("Supabase rejected Add lớp count request:", error);
        return NextResponse.json(
          { success: false, error: "Không thể tải số lớp đã Add." },
          { status: 502 },
        );
      }

      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) {
        throw new Error("Supabase returned an invalid Add lớp count response.");
      }

      if (isDetailedList) {
        requests.push(...rows);
      } else {
        for (const row of rows) {
          if (
            typeof row === "object" &&
            row !== null &&
            "ma_lop" in row &&
            typeof row.ma_lop === "string"
          ) {
            counts[row.ma_lop] = (counts[row.ma_lop] || 0) + 1;
          }
        }
      }

      const contentRange = response.headers.get("content-range");
      const total = Number(contentRange?.split("/")[1]);
      if (
        previewLimit !== null ||
        rows.length < pageSize ||
        (Number.isFinite(total) && offset + rows.length >= total)
      ) {
        break;
      }
    }

    return NextResponse.json({
      success: true,
      data: isDetailedList ? requests : counts,
    });
  } catch (error) {
    if (deadline.aborted) {
      console.warn("Class schedule read timed out:", view ?? "counts");
      return NextResponse.json(
        { success: false, error: "Tải dữ liệu Add lớp quá thời gian. Vui lòng thử lại." },
        { status: 504 },
      );
    }
    console.error("Failed to load Add lớp counts:", error);
    return NextResponse.json(
      { success: false, error: "Không thể kết nối tới Supabase." },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  let parsedBody: unknown;

  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Nội dung yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return NextResponse.json(
      { success: false, error: "Nội dung yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  const body = parsedBody as Record<string, unknown>;
  const { ma_lop, mon_hoc, nguoi_tao, team, sid_cid, timestamp } = body;
  const studentName = parseStudentName(body.student_name);
  if (!studentName) {
    return NextResponse.json({ success: false, error: "Vui lòng nhập tên học sinh cần Add lớp." }, { status: 400 });
  }
  if (
    typeof ma_lop !== "string" ||
    !ma_lop.trim() ||
    typeof nguoi_tao !== "string" ||
    !nguoi_tao.trim() ||
    typeof sid_cid !== "string" ||
    !/^\d{1,8}$/.test(sid_cid) ||
    typeof timestamp !== "number" ||
    !Number.isFinite(timestamp)
  ) {
    return NextResponse.json(
      { success: false, error: "Thiếu hoặc sai thông tin yêu cầu Add lớp." },
      { status: 400 },
    );
  }

  const payload = {
    ma_lop: ma_lop.trim(),
    mon_hoc: typeof mon_hoc === "string" ? mon_hoc : "",
    nguoi_tao: nguoi_tao.trim(),
    team: typeof team === "string" ? team : "",
    sid_cid,
    student_name: studentName,
    timestamp,
  };

  const duplicateResponse = () => NextResponse.json(
    { success: false, error: "SID này đã được báo thêm vào lớp này." },
    { status: 409 },
  );

  try {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceRoleKey) {
      return NextResponse.json(
        { success: false, error: "Server chưa cấu hình kết nối để kiểm tra SID trùng." },
        { status: 503 },
      );
    }
    const lookup = new URL(SUPABASE_ENDPOINT);
    lookup.search = new URLSearchParams({
      select: "id",
      ma_lop: `eq.${payload.ma_lop}`,
      sid_cid: `eq.${sid_cid}`,
      limit: "1",
    }).toString();
    const existing = await fetch(lookup, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      cache: "no-store",
    });
    if (!existing.ok) throw new Error(`Supabase duplicate lookup failed (${existing.status}).`);
    const matches: { id: number }[] = await existing.json();
    if (matches.length) return duplicateResponse();

    const response = await fetch(SUPABASE_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    if (!response.ok) {
      if (response.status === 409) {
        const error = await response.json();
        if (error.code === "PT409" && error.message === "add_class_duplicate") {
          return duplicateResponse();
        }
        throw new Error("Supabase rejected the Add lớp request.");
      }
      const error = await response.text();
      console.error("Supabase rejected Add lớp request:", error);
      return NextResponse.json(
        { success: false, error: "Không thể lưu yêu cầu Add lớp vào Supabase." },
        { status: 502 },
      );
    }

    await broadcastClassScheduleChange();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to save Add lớp request:", error);
    return NextResponse.json(
      { success: false, error: "Không thể kết nối tới Supabase." },
      { status: 502 },
    );
  }
}

export async function PATCH(request: Request) {
  const adminUsername = getAdminSessionUsername(request);
  if (!adminUsername) {
    return NextResponse.json(
      {
        success: false,
        error: "Phiên Admin không hợp lệ. Vui lòng đăng xuất và đăng nhập lại.",
      },
      { status: 401 },
    );
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      { success: false, error: "Server chưa cấu hình khóa Supabase an toàn." },
      { status: 503 },
    );
  }

  let parsedBody: unknown;

  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Nội dung yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return NextResponse.json(
      { success: false, error: "Nội dung yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  const body = parsedBody as Record<string, unknown>;
  const id = String(body.id || "");
  const action = body.action;
  if (!/^\d+$/.test(id) || (action !== "done" && action !== "cancel")) {
    return NextResponse.json(
      { success: false, error: "ID hoặc thao tác cập nhật không hợp lệ." },
      { status: 400 },
    );
  }

  const cancelReason = typeof body.cancelReason === "string" ? body.cancelReason.trim() : "";
  if (action === "cancel" && (!cancelReason || cancelReason.length > 500)) {
    return NextResponse.json(
      { success: false, error: "Vui lòng nhập lý do hủy từ 1 đến 500 ký tự." },
      { status: 400 },
    );
  }

  const payload = {
    is_done: action === "done",
    is_cancelled: action === "cancel",
    processed_by: adminUsername,
    processed_at: new Date().toISOString(),
    ...(action === "cancel" ? { cancel_reason: cancelReason } : {}),
  };
  const recordFields =
    "id,ma_lop,mon_hoc,nguoi_tao,team,sid_cid,timestamp,created_at,is_done,is_cancelled" +
    (action === "cancel" ? ",cancel_reason" : "");

  try {
    const response = await fetch(
      `${SUPABASE_ENDPOINT}?id=eq.${encodeURIComponent(id)}&is_done=eq.false&is_cancelled=eq.false&select=${recordFields}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          Prefer: "return=representation",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      const error = await response.text();
      console.error("Supabase rejected Add lớp status update:", error);
      return NextResponse.json(
        { success: false, error: "Không thể cập nhật trạng thái yêu cầu." },
        { status: 502 },
      );
    }

    const updated: unknown = await response.json();
    if (!Array.isArray(updated)) {
      throw new Error("Unexpected Add lớp update response.");
    }
    if (updated.length === 0) {
      return NextResponse.json(
        { success: false, error: "Đơn này đã được xử lý hoặc không còn trong danh sách." },
        { status: 409 },
      );
    }

    await broadcastClassScheduleChange(action === "cancel");

    const record = updated[0];
    try {
      const notificationResponse = await fetch(
        new URL("/functions/v1/class-schedule-telegram", SUPABASE_ENDPOINT),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            ...(action === "cancel" ? { "x-class-schedule-service-key": serviceRoleKey } : {}),
          },
          body: JSON.stringify({
            type: "UPDATE",
            schema: "public",
            table: "class_schedule_requests",
            record,
            old_record: { ...record, is_done: false, is_cancelled: false },
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        },
      );
      const notification = await notificationResponse.json();
      if (!notificationResponse.ok || notification?.success !== true || notification.ignored) {
        throw new Error(`Telegram notification failed (HTTP ${notificationResponse.status}).`);
      }
    } catch (error) {
      console.error("Failed to notify QLL about Add lớp status:", error);
      return NextResponse.json({
        success: true,
        notificationWarning: "Đã lưu trạng thái nhưng chưa gửi được thông báo Telegram cho nhóm QLL.",
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update Add lớp status:", error);
    return NextResponse.json(
      { success: false, error: "Không thể kết nối tới Supabase." },
      { status: 502 },
    );
  }
}
