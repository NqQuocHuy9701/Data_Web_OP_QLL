"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from "react";
import Image from "next/image";
import Papa from "papaparse";
import LoginScreen from "./LoginScreen";
import { clearBrowserUser, readBrowserUser, saveBrowserUser } from "./browserSession";
import { useMaintenanceMonitor } from "./MaintenanceMonitor";
import { SITE_MAINTENANCE_OWNER } from "./siteMaintenance";
import { SESSION_VERSION } from "./sessionVersion";
import BituWelcome from "./BituWelcome";
import ClassScheduleCancellationNotice from "./ClassScheduleCancellationNotice";
import TelegramUsernameNotice from "./TelegramUsernameNotice";
import Sidebar, { navLabels, type NavKey } from "./Sidebar";
import Header from "./Header";
import AdminStats from "./AdminStats";
import TrafficCharts from "./TrafficCharts";
import FilterDropdown from "./FilterDropdown";
import OnlineUsersTable from "./OnlineUsersTable";
import { QllNoticeComposer, QllNoticeInbox } from "./QllNoticePanel";
import CountdownTimer from "./CountdownTimer";
import SlotHeldTable from "./SlotHeldTable";
import AdminManagement from "./AdminManagement";
import HistoryTable from "./HistoryTable";
import SlotModal, { type SlotModalHandle } from "./SlotModal";
import StudentAddRequestsPage from "./StudentAddRequestsPage";
import StudentAddRequestsQLLPage from "./StudentAddRequestsQLLPage";
import ErrorPopup from "./ErrorPopup";
import MainDataTable from "./MainDataTable";
import Dashboard from "./Dashboard";
import ClassScheduleDashboard, { createClassScheduleReportLoader } from "./ClassScheduleDashboard";
import MyDashboard from "./MyDashboard";
import ConfirmDialog from "./ConfirmDialog";
import AuditLog from "./AuditLog";
import { createClient } from "@supabase/supabase-js";

import { buildMinuteTrafficPoints, buildOnlinePeakPoints, readOnlineUsers, selectTrafficWriter, waitForFreshPresence, type OnlinePeakPoint } from "./trafficMetrics";

const NGU_VAN_CAPACITY = new Map([
  ["1:4", 4],
  ["1:6", 6],
]);
const QLL_NOTICES_ENABLED = process.env.NEXT_PUBLIC_QLL_NOTICES_ENABLED === "true";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://sehvatktrqtgsnmvebmm.supabase.co";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNlaHZhdGt0cnF0Z3NubXZlYm1tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA5MzE5NzEsImV4cCI6MjEwNjUwNzk3MX0.hmQpRDUxsfP_LSWVE96nFEH85Qqw-z9LG3AQU1VXe0E";

const supabase = createClient(supabaseUrl, supabaseAnonKey);
let trafficPresenceClient: typeof supabase | undefined;

async function readFreshOnlineUsers() {
  trafficPresenceClient ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const channel = trafficPresenceClient.channel("qll-room", {
    config: { presence: { enabled: true } },
  });
  try {
    const presence = await waitForFreshPresence(channel);
    return presence === null ? null : { users: readOnlineUsers(presence), capturedAt: performance.now() };
  } finally {
    await trafficPresenceClient.removeChannel(channel);
  }
}

async function readTrafficClock() {
  const startedAt = performance.now();
  const response = await fetch("/api/traffic-clock", {
    cache: "no-store",
    signal: AbortSignal.timeout(4_000),
  });
  const arrivedAt = performance.now();
  if (!response.ok) throw new Error("Traffic clock unavailable.");
  const { now } = await response.json();
  if (typeof now !== "number" || !Number.isFinite(now)) throw new Error("Invalid traffic clock.");
  return now - (startedAt + arrivedAt) / 2;
}

// Lấy ngày (DD/MM/YYYY) + phút (HH:MM) theo giờ Việt Nam, độc lập múi giờ máy.
function getVNDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return {
    dateStr: `${get("day")}/${get("month")}/${get("year")}`,
    timeSlot: `${get("hour")}:${get("minute")}`,
  };
}

// Danh sách date_str (DD/MM/YYYY) của N ngày gần nhất theo giờ VN (gồm hôm nay).
function getRecentVNDates(days: number, now = new Date()): string[] {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const result: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const parts = fmt.formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
    result.push(`${get("day")}/${get("month")}/${get("year")}`);
  }
  return result;
}

export default function Home() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const loadClassScheduleReport = useMemo(() => isLoggedIn ? createClassScheduleReportLoader() : undefined, [isLoggedIn]);
  const [loginRole, setLoginRole] = useState<"QLL" | "Admin">("QLL");
  const [filterHistoryStatus, setFilterHistoryStatus] = useState("Tất cả");
  const [namecode, setNamecode] = useState("");
  const [teamLead, setTeamLead] = useState("Lead LienDT");
  // State quản lý popup lỗi khi load Sheet
  const [showErrorPopup, setShowErrorPopup] = useState(false);

  const [adminUsername, setAdminUsername] = useState("");
  useMaintenanceMonitor(isLoggedIn ? loginRole === "Admin" && adminUsername === SITE_MAINTENANCE_OWNER : null);
  const [adminPassword, setAdminPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [showUsernameNotice, setShowUsernameNotice] = useState(false);
  const [noticeRecipient, setNoticeRecipient] = useState<string | null>(null);
  const [showBituWelcome, setShowBituWelcome] = useState(false);
  const finishBituWelcome = useCallback(() => setShowBituWelcome(false), []);

  const showBituWelcomeOnce = useCallback(() => {
    try {
      const key = "qll_bitu_welcome_shown";
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    setShowBituWelcome(true);
  }, []);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [filterTeam, setFilterTeam] = useState("Tất cả");
  const [filterTrinhDo, setFilterTrinhDo] = useState("Tất cả");

  useEffect(() => {
    const savedTheme = localStorage.getItem("qll_theme") as "light" | "dark";
    if (savedTheme) setTheme(savedTheme);
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    localStorage.setItem("qll_theme", newTheme);
  };

  const [adminList, setAdminList] = useState<{ username: string }[]>([]);
  const [newAdminUser, setNewAdminUser] = useState("");
  const [newAdminPass, setNewAdminPass] = useState("");
  const [adminAddSuccess, setAdminAddSuccess] = useState("");
  const [adminAddError, setAdminAddError] = useState("");

  const fetchAdminList = async () => {
    try {
      const response = await fetch("/api/admin", { cache: "no-store" });
      if (response.ok) setAdminList(await response.json());
    } catch (err) {
      console.error("Lỗi tải danh sách admin:", err);
    }
  };

  // Hàm tính toán thời gian online tự động nhảy số
  const formatOnlineDuration = (timestamp: number) => {
    const now = Date.now();
    const diffMinutes = Math.floor((now - timestamp) / 60000);

    if (diffMinutes < 1) return "Vừa xong";
    if (diffMinutes < 60) return `${diffMinutes} phút`;

    // Nếu online quá 60 phút thì hiển thị theo giờ và phút
    const hours = Math.floor(diffMinutes / 60);
    const minutes = diffMinutes % 60;
    return `${hours} giờ ${minutes} phút`;
  };

  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const [activeNav, setActiveNav] = useState<NavKey>("Giữ Slot");
  useEffect(() => {
    if (isLoggedIn && loginRole === "Admin" && activeNav === "QuanTriAdmin") void fetchAdminList();
  }, [isLoggedIn, loginRole, activeNav]);
  const isClassTable = activeNav === "Đang học" || activeNav === "Khai giảng" || activeNav === "Giữ Slot";
  const navigationFadeRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const fade = navigationFadeRef.current;
    if (!fade || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animation = fade.animate(
      [{ opacity: 0.14 }, { opacity: 0 }],
      { duration: 220, easing: "ease-out" },
    );

    return () => animation.cancel();
  }, [activeNav]);
  const [onlineUsers, setOnlineUsers] = useState<
    { namecode: string; teamLead: string; onlineAt: number }[]
  >([]);

  // [MOBILE] Mở/đóng sidebar dạng drawer trên màn hình nhỏ (desktop luôn hiện).
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Slot đang chờ xác nhận thu hồi (mở popup ConfirmDialog). null = đóng.
  const [recallTarget, setRecallTarget] = useState<any>(null);

  // Ref giữ channel realtime để nút "Làm mới" có thể đọc lại presence thủ công.
  const presenceChannelRef = useRef<any>(null);

  // Ref ghi nhớ slot đã cảnh báo "sắp hết hạn" để không báo trùng nhiều lần.
  const notifiedSoonRef = useRef<Set<string>>(new Set());

  // Đọc lại danh sách online hiện tại từ channel (không đụng luồng subscribe/track).
  const presenceWriterRef = useRef(false);
  const recordingTrafficRef = useRef(false);
  const recordedTrafficMinuteRef = useRef("");
  const trafficClockOffsetRef = useRef<number | null>(null);
  const onlineCount = onlineUsers.length;

  const refreshOnlineUsers = useCallback(() => {
    const channel = presenceChannelRef.current;
    if (!channel) return;
    const state = channel.presenceState();
    setOnlineUsers(readOnlineUsers(state));
  }, []);

  // [TỐI ƯU V3] State Debounce để xử lý chống lag khi gõ tìm kiếm
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");

  // Capture the first online count recorded for each Vietnamese clock minute.
  useEffect(() => {
    if (!isLoggedIn) return;

    const syncRealtimePresence = async () => {
      if (!presenceWriterRef.current || onlineCount === 0 || recordingTrafficRef.current) return;
      const offset = trafficClockOffsetRef.current;
      if (offset !== null) {
        const expected = getVNDateTime(new Date(offset + performance.now()));
        if (recordedTrafficMinuteRef.current === `${expected.dateStr} ${expected.timeSlot}`) return;
      }

      recordingTrafficRef.current = true;
      try {
        const [fresh, clockOffset] = await Promise.all([readFreshOnlineUsers(), readTrafficClock()]);
        trafficClockOffsetRef.current = clockOffset;
        if (!presenceWriterRef.current || !fresh || fresh.users.length === 0) return;
        setOnlineUsers(fresh.users);
        const observedAt = clockOffset + fresh.capturedAt;
        const { dateStr, timeSlot } = getVNDateTime(new Date(observedAt));
        const minuteKey = `${dateStr} ${timeSlot}`;
        if (recordedTrafficMinuteRef.current === minuteKey) return;

        const minuteStart = Math.floor(observedAt / 60_000) * 60_000;
        const sample = {
          sample_minute: new Date(minuteStart).toISOString(),
          online_count: fresh.users.length,
        };
        let { error } = await supabase.from("online_presence_samples").insert(sample);

        // At the minute boundary, Postgres can still see this minute as being in the future.
        if (error?.code === "42501" && observedAt - minuteStart < 5_000) {
          await new Promise<void>((resolve) => setTimeout(resolve, 2_000));
          if (!presenceWriterRef.current) return;
          ({ error } = await supabase.from("online_presence_samples").insert(sample));
        }

        if (error?.code === "PGRST205" || error?.code === "42P01") {
          const fallback = await supabase.from("system_traffic_logs").upsert(
            { date_str: dateStr, time_slot: timeSlot, request_count: fresh.users.length },
            { onConflict: "date_str,time_slot", ignoreDuplicates: true },
          );
          if (fallback.error) throw fallback.error;
        } else if (error && error.code !== "23505") {
          throw error;
        }
        recordedTrafficMinuteRef.current = minuteKey;
      } catch (error) {
        const message = typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : String(error);
        console.warn("Lỗi đồng bộ CCU lên Supabase:", message);
      } finally {
        recordingTrafficRef.current = false;
      }
    };

    void syncRealtimePresence();
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextMinute = () => {
      timer = setTimeout(() => {
        void syncRealtimePresence();
        scheduleNextMinute();
      }, 60_000 - ((trafficClockOffsetRef.current === null
        ? Date.now()
        : trafficClockOffsetRef.current + performance.now()) % 60_000));
    };
    scheduleNextMinute();

    // Yêu cầu quyền thông báo (nếu có)
    if (typeof window !== "undefined" && "Notification" in window) {
      if (
        Notification.permission !== "granted" &&
        Notification.permission !== "denied"
      ) {
        Notification.requestPermission();
      }
    }

    return () => clearTimeout(timer);
  }, [isLoggedIn, onlineCount]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 250); // Delay 250ms
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Mảng câu chữ chạy luân phiên (câu đầu tiên là câu chào dài cá nhân hóa)
  const words = useMemo(
    () => ["Dữ liệu đã sẵn sàng !", "Xin Chào", "Hello !"],
    [],
  );
  const [currentWordIndex, setCurrentWordIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentWordIndex((prev) => (prev + 1) % (words.length + 1));
    }, 4000);

    return () => clearInterval(timer);
  }, [words]);

  const [slotHistoryData, setSlotHistoryData] = useState<any[]>([]);
  const hasLoadedSlotHistoryRef = useRef(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [completedSlots, setCompletedSlots] = useState<Record<string, boolean>>(
    {},
  );

  const [filterMonHoc, setFilterMonHoc] = useState("Tất cả");
  // DÒNG BỊ THIẾU Ở ĐÂY NÀY BẠN: Khai báo State cho Phân môn KHTN
  const [filterPhanMonKHTN, setFilterPhanMonKHTN] = useState("Tất cả");

  // Tự động reset Phân môn nếu QLL chọn môn khác (không phải KHTN)
  useEffect(() => {
    if (filterMonHoc !== "KHTN") {
      setFilterPhanMonKHTN("Tất cả");
    }
  }, [filterMonHoc]);

  const [filterKhoi, setFilterKhoi] = useState("Tất cả");
  const [filterLoaiLop, setFilterLoaiLop] = useState("Tất cả");
  const [filterLichHoc, setFilterLichHoc] = useState("Tất cả");
  const [filterToday, setFilterToday] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  // HÀM MỚI: Xóa tất cả bộ lọc
  const handleClearFilters = () => {
    setFilterMonHoc("Tất cả");
    setFilterPhanMonKHTN("Tất cả");
    setFilterKhoi("Tất cả");
    setFilterLoaiLop("Tất cả");
    setFilterLichHoc("Tất cả");
    setFilterTrinhDo("Tất cả"); // <--- THÊM DÒNG NÀY ĐỂ RESET TRÌNH ĐỘ
    setFilterToday(false);
    setSearchTerm(""); // Nếu bạn muốn xóa cả thanh tìm kiếm thì để dòng này
    setCurrentPage(1);
  };

  // Xác định xem có bộ lọc nào đang được kích hoạt không
  const isFiltering =
    filterMonHoc !== "Tất cả" ||
    filterPhanMonKHTN !== "Tất cả" ||
    filterKhoi !== "Tất cả" ||
    filterLoaiLop !== "Tất cả" ||
    filterLichHoc !== "Tất cả" ||
    filterTrinhDo !== "Tất cả" || // <--- THÊM ĐIỀU KIỆN NÀY ĐỂ HIỆN NÚT XÓA LỌC
    filterToday !== false;

  // [TỐI ƯU V3] State khóa nút chống click liên tục trong form xác nhận
  const [isSubmitting, setIsSubmitting] = useState(false);

  // =====================================================================
  // =====================================================================
  // TẢI VÀ VẼ LƯU VẾT TRUY CẬP (TRAFFIC ANALYTICS) TỪ SUPABASE
  // =====================================================================
  const [todayChartData, setTodayChartData] = useState<OnlinePeakPoint[]>([]);
  const [trafficLoaded, setTrafficLoaded] = useState(false);
  const [usingMinuteSamples, setUsingMinuteSamples] = useState(false);
  const [historicalChartData, setHistoricalChartData] = useState<{ date: string; total: number | null }[]>([]);

  useEffect(() => {
    if (!isLoggedIn || loginRole !== "Admin" || activeNav !== "ThongKeAdmin") return;

    let active = true;
    let loadingTraffic = false;
    let cachedDate = "";
    let pastPeaks: { date: string; total: number | null }[] = [];

    const readPeak = async (date: string) => {
      const { data, error } = await supabase.from("system_traffic_logs")
        .select("request_count")
        .eq("date_str", date)
        .order("request_count", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return { date: date.slice(0, 5), total: data?.request_count ?? null };
    };

    const refresh = async () => {
      if (loadingTraffic) return;
      loadingTraffic = true;
      try {
        const now = new Date();
        const { dateStr } = getVNDateTime(now);
        const dates = getRecentVNDates(7, now);
        const [sealed, todayPeak, history] = await Promise.all([
          supabase.from("online_three_minute_peaks")
            .select("bucket_end, peak_online")
            .order("bucket_end", { ascending: false })
            .limit(40),
          readPeak(dateStr),
          cachedDate === dateStr ? pastPeaks : Promise.all(dates.slice(1).reverse().map(readPeak)),
        ]);
        if (!active) return;
        cachedDate = dateStr;
        pastPeaks = history;
        if ((!sealed.error && !sealed.data?.length) ||
          sealed.error?.code === "PGRST205" || sealed.error?.code === "42P01") {
          const { data: samples, error } = await supabase.from("system_traffic_logs")
            .select("time_slot, request_count")
            .eq("date_str", dateStr)
            .order("time_slot", { ascending: false })
            .limit(120);
          if (error) throw error;
          if (active) {
            setUsingMinuteSamples(true);
            setTodayChartData(buildMinuteTrafficPoints(samples ?? [], now.getTime()));
          }
        } else if (sealed.error) {
          console.error("Sealed online peaks failed:", sealed.error.message);
        } else {
          setUsingMinuteSamples(false);
          setTodayChartData(buildOnlinePeakPoints(sealed.data ?? [], now.getTime()));
        }
        setHistoricalChartData([...history, todayPeak]);
      } catch (error) {
        console.error("Traffic chart refresh failed:", error);
      } finally {
        loadingTraffic = false;
        if (active) setTrafficLoaded(true);
      }
    };

    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isLoggedIn, loginRole, activeNav]);

  const [heldSlots, setHeldSlots] = useState<
    Record<string, { timestamp: number }[]>
  >({});
  const [classScheduleCounts, setClassScheduleCounts] = useState<
    Record<string, number>
  >({});
  const classScheduleCountVersion = useRef(0);
  const [isHoldingSlot, setIsHoldingSlot] = useState<string | null>(null);
  const [isAddingClass, setIsAddingClass] = useState<string | null>(null);

  const slotModalRef = useRef<SlotModalHandle>(null);
  const [slotSuccess, setSlotSuccess] = useState<{ text: string; sequence: number } | null>(null);

  useEffect(() => {
    if (!slotSuccess) return;
    const timer = window.setTimeout(() => setSlotSuccess(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [slotSuccess]);

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  const SHEET_CSV_URL = "/api/sheet";

  useEffect(() => {
    const savedCompleted = localStorage.getItem("qll_completed_slots");
    if (savedCompleted) {
      try {
        setCompletedSlots(JSON.parse(savedCompleted));
      } catch (e) {
        console.error(e);
      }
    }

    const savedHeld = localStorage.getItem("qll_held_slots_data");
    if (savedHeld) {
      try {
        const parsed = JSON.parse(savedHeld);
        const now = Date.now();
        const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
        const cleaned: Record<string, { timestamp: number }[]> = {};

        Object.keys(parsed).forEach((maLop) => {
          const validHolds = parsed[maLop].filter(
            (item: { timestamp: number }) =>
              now - item.timestamp < TWENTY_FOUR_HOURS,
          );
          if (validHolds.length > 0) {
            cleaned[maLop] = validHolds;
          }
        });
        setHeldSlots(cleaned);
      } catch (e) {
        console.error("Lỗi đọc held slots", e);
      }
    }

    const savedUser = readBrowserUser();
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (!parsed) return;
        if (parsed.sessionVersion !== SESSION_VERSION) {
          clearBrowserUser();
          return;
        }
        if (parsed.role === "Admin") {
          setLoginRole("Admin");
          setAdminUsername(parsed.namecode || "");
          void fetch("/api/login", {
            cache: "no-store",
            credentials: "same-origin",
          })
            .then(async (response) => {
              const result = await response.json();
              if (!response.ok || !result.success || !result.username) {
                clearBrowserUser();
                setLoginError("Phiên Admin đã hết hạn. Vui lòng đăng nhập lại.");
                return;
              }

              const adminUser = {
                sessionVersion: SESSION_VERSION,
                namecode: result.username,
                teamLead: "Admin hệ thống",
                role: "Admin",
              };
              saveBrowserUser(adminUser, false);
              setAdminUsername(result.username);
              setTeamLead("Admin hệ thống");
              if (result.username === SITE_MAINTENANCE_OWNER && new URLSearchParams(window.location.search).get("view") === "maintenance") {
                setActiveNav("QuanTriAdmin");
              }
              showBituWelcomeOnce();
              setIsLoggedIn(true);
            })
            .catch((error) => {
              console.error("Không thể khôi phục phiên Admin:", error);
              setLoginError("Không thể xác minh phiên Admin. Vui lòng đăng nhập lại.");
            });
        } else if (parsed.namecode) {
          saveBrowserUser(parsed, false);
          setNamecode(parsed.namecode);
          setTeamLead(parsed.teamLead || "Lead LienDT");
          setLoginRole("QLL");
          setActiveNav("TrangCuaToi"); // QLL vào thẳng Trang của tôi
          setShowUsernameNotice(true);
          showBituWelcomeOnce();
          setIsLoggedIn(true);
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, [showBituWelcomeOnce]);

  const checkIsExpired = (timeString: string) => {
    try {
      const parts = timeString.split(" ");
      if (parts.length < 2) return false;
      const dateParts = parts[0].split("/");
      const timeParts = parts[1].split(":");

      const logDate = new Date(
        parseInt(dateParts[2]),
        parseInt(dateParts[1]) - 1,
        parseInt(dateParts[0]),
        parseInt(timeParts[0]),
        parseInt(timeParts[1]),
        parseInt(timeParts[2] || "0"),
      );

      const targetTime = logDate.getTime() + 24 * 60 * 60 * 1000;
      return Date.now() >= targetTime;
    } catch (e) {
      return false;
    }
  };

  const holdTimestampsByClass = useMemo(() => {
    const byClass = new Map<string, number[]>();
    for (const item of slotHistoryData) {
      if (item.is_done !== false || item.is_cancelled === true) continue;
      const timestamp = Number(item.timestamp);
      const classCodes = new Set([item.ma_lop, item["Mã lớp giữ"], item["Mã lớp"]]);
      for (const code of classCodes) {
        if (typeof code !== "string") continue;
        const timestamps = byClass.get(code);
        if (timestamps) timestamps.push(timestamp);
        else byClass.set(code, [timestamp]);
      }
    }
    return byClass;
  }, [slotHistoryData]);

  const getActiveHeldCount = (maLop: string) => {
    const cutoff = Date.now() - 86_400_000;
    const activeHolds = holdTimestampsByClass.get(maLop)?.filter((timestamp) => timestamp > cutoff).length ?? 0;
    return activeHolds + (classScheduleCounts[maLop] || 0);
  };

  // Ghi nhật ký thao tác (audit). Chạy nền, không chặn luồng chính.
  const writeAuditLog = (
    action: "hold" | "recall" | "done",
    slotId: string | null,
    maLop: string,
  ) => {
    supabase
      .from("audit_logs")
      .insert([
        {
          action,
          slot_id: slotId,
          ma_lop: maLop,
          actor: isUserAdmin ? adminUsername : namecode,
          role: isUserAdmin ? "Admin" : "QLL",
        },
      ])
      .then(({ error }) => {
        if (error) console.error("Lỗi ghi audit log:", error.message);
      });
  };

  const handleMarkAsDone = async (dbId: string) => {
    if (!dbId) {
      alert("Lỗi: Không tìm thấy ID bản ghi trong cơ sở dữ liệu!");
      return;
    }

    // 1. Đổi giao diện màn hình của chính mình (Tài khoản A) ngay lập tức
    setSlotHistoryData((prevData) =>
      prevData.map((item) =>
        item.id === dbId ? { ...item, is_done: true } : item,
      ),
    );

    try {
      // ========================================================
      // 2. TÍNH NĂNG MỚI: Bắn tín hiệu "Broadcast" thẳng sang màn hình Tài khoản B
      // Giúp màn B ẩn nút ngay lập tức mà không cần đợi Database hay API
      // ========================================================
      await supabase.channel("qll-room").send({
        type: "broadcast",
        event: "slot_done",
        payload: { id: dbId },
      });

      // 3. Vẫn update vào Database bình thường để lưu lại lịch sử
      const { error } = await supabase
        .from("slot_holds")
        .update({ is_done: true })
        .eq("id", dbId);

      if (error) {
        console.error("Lỗi update Supabase:", error);
        alert("Lỗi Update DB: " + error.message);
        loadSlotHistory(true);
      }

      // Ghi nhật ký: chốt done
      const doneRow = slotHistoryData.find((it) => it.id === dbId);
      writeAuditLog(
        "done",
        dbId,
        doneRow?.ma_lop || doneRow?.["Mã lớp giữ"] || doneRow?.["Mã lớp"] || "",
      );
    } catch (error) {
      console.error("Lỗi mạng khi update trạng thái:", error);
    }
  };

  // THU HỒI SLOT: QLL thu hồi slot CÒN HẠN (chưa done, chưa quá hạn).
  // Đánh dấu is_cancelled = true (không xóa, giữ lịch sử). Slot được nhả lại
  // vì getActiveHeldCount sẽ bỏ qua bản ghi đã hủy. Realtime tới mọi máy.
  const handleRecallSlot = async (dbId: string) => {
    if (!dbId) {
      alert("Lỗi: Không tìm thấy ID bản ghi trong cơ sở dữ liệu!");
      return;
    }

    // 1. Cập nhật UI của chính mình ngay lập tức (optimistic).
    setSlotHistoryData((prevData) =>
      prevData.map((item) =>
        item.id === dbId ? { ...item, is_cancelled: true } : item,
      ),
    );

    try {
      // 2. Bắn tín hiệu realtime sang mọi máy khác (Admin + QLL khác).
      await supabase.channel("qll-room").send({
        type: "broadcast",
        event: "slot_cancelled",
        payload: { id: dbId },
      });

      // 3. Lưu vào Database.
      const { error } = await supabase
        .from("slot_holds")
        .update({ is_cancelled: true })
        .eq("id", dbId);

      if (error) {
        console.error("Lỗi thu hồi slot:", error);
        alert("Lỗi thu hồi slot: " + error.message);
        loadSlotHistory(true);
      }

      // Ghi nhật ký: thu hồi
      const recallRow = slotHistoryData.find((it) => it.id === dbId);
      writeAuditLog(
        "recall",
        dbId,
        recallRow?.ma_lop ||
          recallRow?.["Mã lớp giữ"] ||
          recallRow?.["Mã lớp"] ||
          "",
      );
    } catch (error) {
      console.error("Lỗi mạng khi thu hồi slot:", error);
    }
  };

  const isUserAdmin = loginRole === "Admin";
  const displayName = isUserAdmin ? adminUsername : namecode;
  const displayTeamOrRole = isUserAdmin ? "Admin hệ thống" : teamLead;

  useEffect(() => {
    if (isLoggedIn) {
      const currentLoginTime = Date.now();
      const trafficSessionId = crypto.randomUUID();
      const channel = supabase.channel("qll-room", {
        config: {
          presence: { key: displayName },
          broadcast: { self: false }, // QUAN TRỌNG: Mở cổng để nhận "tin nhắn ngầm" từ máy khác
        },
      });
      presenceChannelRef.current = channel;

      channel.on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        presenceWriterRef.current = selectTrafficWriter(state) === trafficSessionId;
        setOnlineUsers(readOnlineUsers(state));
      });

      // ========================================================
      // TÍNH NĂNG MỚI: Lắng nghe nếu có ai đó (Tài khoản A) vừa bấm Done
      // Màn hình của mình (Tài khoản B) sẽ lập tức chuyển sang "Đã xếp xong"
      // ========================================================
      channel.on("broadcast", { event: "slot_done" }, (payload) => {
        const doneId = payload.payload.id;
        console.log(
          "🔥 Tín hiệu Realtime: Mã slot ID",
          doneId,
          "vừa được xếp xong!",
        );

        // Ép dữ liệu bảng ở máy mình đổi sang is_done = true
        setSlotHistoryData((prevData) =>
          prevData.map((item) =>
            item.id === doneId ? { ...item, is_done: true } : item,
          ),
        );
      });

      // Lắng nghe khi có QLL thu hồi slot → cập nhật mọi máy ngay (nhả slot).
      channel.on("broadcast", { event: "slot_cancelled" }, (payload) => {
        const cancelledId = payload.payload.id;
        setSlotHistoryData((prevData) =>
          prevData.map((item) =>
            item.id === cancelledId ? { ...item, is_cancelled: true } : item,
          ),
        );
      });

      channel.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            traffic_session_id: trafficSessionId,
            traffic_sampling_version: 2,
            user_name: displayName,
            team_lead: displayTeamOrRole,
            online_at: currentLoginTime,
          });
        } else {
          presenceWriterRef.current = false;
          setOnlineUsers([]);
        }
      });

      return () => {
        presenceWriterRef.current = false;
        presenceChannelRef.current = null;
        supabase.removeChannel(channel);
      };
    }
  }, [isLoggedIn, displayName, displayTeamOrRole]);

  // [PUSH] Cảnh báo QLL khi slot CỦA HỌ sắp hết hạn (< 15 phút). Thông báo local
  // trên máy đang mở web. Quét mỗi phút, dùng notifiedSoonRef để không báo trùng.
  useEffect(() => {
    if (!isLoggedIn || loginRole !== "QLL") return;
    if (typeof window === "undefined" || !("Notification" in window)) return;

    const FIFTEEN_MIN = 15 * 60 * 1000;

    const checkSoonExpire = () => {
      if (Notification.permission !== "granted") return;

      slotHistoryData.forEach((row) => {
        const owner = row.nguoi_giu || row["Người giữ"];
        if (owner !== displayName) return;
        if (row.is_done || row.is_cancelled) return;

        const ts = Number(row.timestamp);
        if (!ts || isNaN(ts)) return;
        const msLeft = ts + 24 * 60 * 60 * 1000 - Date.now();

        const id = String(row.id || "");
        if (msLeft > 0 && msLeft <= FIFTEEN_MIN) {
          if (!notifiedSoonRef.current.has(id)) {
            notifiedSoonRef.current.add(id);
            const maLop =
              row.ma_lop || row["Mã lớp giữ"] || row["Mã lớp"] || "";
            const mins = Math.max(1, Math.floor(msLeft / 60000));
            try {
              new Notification("⏰ SLOT SẮP HẾT HẠN!", {
                body: `Slot lớp ${maLop} của bạn còn khoảng ${mins} phút. Vào xử lý hoặc thu hồi nếu không dùng nhé!`,
                icon: "https://vuihoc.vn/favicon.ico",
              });
            } catch {
              // Bỏ qua nếu trình duyệt chặn.
            }
          }
        } else if (msLeft <= 0) {
          // Hết hạn rồi thì dọn khỏi set (cho lần giữ sau nếu trùng id — hiếm).
          notifiedSoonRef.current.delete(id);
        }
      });
    };

    checkSoonExpire();
    const interval = setInterval(checkSoonExpire, 60000);
    return () => clearInterval(interval);
  }, [isLoggedIn, loginRole, displayName, slotHistoryData]);

  const qllStats = useMemo(() => {
    if (!slotHistoryData || slotHistoryData.length === 0) return [];
    const map: Record<
      string,
      {
        name: string;
        team: string;
        total: number;
        done: number;
        pending: number;
        expired: number;
      }
    > = {};

    slotHistoryData.forEach((row, index) => {
      const nguoiGiu = row.nguoi_giu || row["Người giữ"] || "Không rõ";
      const team = row.team || row["Team"] || "-";

      let timeStr = "";
      if (row.timestamp) {
        const d = new Date(Number(row.timestamp));
        const pad = (n: number) => n.toString().padStart(2, "0");
        timeStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      } else {
        timeStr = row["Thời gian"] || "";
      }

      const maLop = row.ma_lop || row["Mã lớp giữ"] || row["Mã lớp"] || "";
      const rowKey = `${timeStr}-${maLop}-${index}`;

      const isDone = completedSlots[rowKey] || row.is_done;
      const isExpired = checkIsExpired(timeStr);

      if (!map[nguoiGiu]) {
        map[nguoiGiu] = {
          name: nguoiGiu,
          team: team,
          total: 0,
          done: 0,
          pending: 0,
          expired: 0,
        };
      }

      map[nguoiGiu].total += 1;
      if (isDone) map[nguoiGiu].done += 1;
      else if (isExpired) map[nguoiGiu].expired += 1;
      else map[nguoiGiu].pending += 1;
    });

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [slotHistoryData, completedSlots]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");

    if (loginRole === "QLL") {
      if (!namecode.trim()) {
        setLoginError("Vui lòng nhập Namecode của bạn!");
        return;
      }
      if (!teamLead.trim()) {
        setLoginError("Vui lòng chọn hoặc nhập Team Lead!");
        return;
      }
      setAdminUsername("");
      const userData = {
        sessionVersion: SESSION_VERSION,
        namecode: namecode.trim(),
        teamLead: teamLead.trim(),
        role: "QLL",
      };
      saveBrowserUser(userData);
      setActiveNav("TrangCuaToi"); // QLL vào thẳng Trang của tôi
      setShowUsernameNotice(true);
      showBituWelcomeOnce();
      setIsLoggedIn(true);
    } else {
      if (!adminUsername.trim() || !adminPassword.trim()) {
        setLoginError("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu Admin!");
        return;
      }

      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: adminUsername.trim(),
            password: adminPassword.trim(),
          }),
        });

        const result = await res.json();

        if (!result.success) {
          setLoginError(
            result.error || "Tên đăng nhập hoặc mật khẩu Admin không chính xác!",
          );
          return;
        }

        setNamecode("");
        const userData = {
          sessionVersion: SESSION_VERSION,
          namecode: result.username,
          teamLead: "Admin hệ thống",
          role: "Admin",
        };
        saveBrowserUser(userData);
        setTeamLead("Admin hệ thống");
        showBituWelcomeOnce();
        setIsLoggedIn(true);
      } catch (err) {
        setLoginError("Lỗi kết nối khi xác thực Admin!");
      }
    }
  };

  const handleLogout = async () => {
    try {
      if (loginRole === "Admin") {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) console.error("Không thể kết thúc phiên Admin trên máy chủ.");
      }
    } catch (error) {
      console.error("Lỗi kết thúc phiên Admin:", error);
    }

    clearBrowserUser();
    setShowBituWelcome(false);
    setSlotSuccess(null);
    setNoticeRecipient(null);
    setIsLoggedIn(false);
    setNamecode("");
    setAdminUsername("");
    setAdminPassword("");
    setLoginRole("QLL");
    setTeamLead("Lead LienDT");
    setActiveNav("Giữ Slot");
  };

  const handleAdminSessionExpired = useCallback(() => {
    clearBrowserUser();
    setLoginRole("Admin");
    setAdminPassword("");
    setLoginError("Phiên Admin đã hết hạn. Vui lòng đăng nhập lại.");
    setShowBituWelcome(false);
    setIsLoggedIn(false);
  }, []);

  const handleAddAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAddError("");
    setAdminAddSuccess("");

    const cleanUser = newAdminUser.trim();
    const cleanPass = newAdminPass.trim();

    if (!cleanUser || !cleanPass) {
      setAdminAddError("Tên đăng nhập và mật khẩu không được để trống!");
      return;
    }

    if (adminList.some((acc) => acc.username === cleanUser)) {
      setAdminAddError("Tên đăng nhập Admin này đã tồn tại!");
      return;
    }

    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanUser, password: cleanPass }),
      });

      const result = await res.json();

      if (!result.success) {
        setAdminAddError(result.error || "Lỗi lưu vào Supabase!");
        return;
      }

      await fetchAdminList();
      setNewAdminUser("");
      setNewAdminPass("");
      setAdminAddSuccess("Đã thêm tài khoản Admin vào Database thành công!");
      setTimeout(() => setAdminAddSuccess(""), 4000);
    } catch (err) {
      setAdminAddError("Lỗi kết nối khi thêm Admin!");
    }
  };
  // =========================================================

const loadData = (forceFresh = false) => {
    setLoading(true);
    setErrorMessage(""); 

    // forceFresh=true (bấm nút Update): ép tải bản mới, bỏ qua cache CDN.
    // forceFresh=false (auto-load/interval): dùng bản cache 120s -> tiết kiệm băng thông.
    const parseUrl = forceFresh
      ? `${SHEET_CSV_URL}?fresh=${Date.now()}`
      : SHEET_CSV_URL;

    Papa.parse(parseUrl, {
      download: true,
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (results) => {
        const isHtmlError = results.meta?.fields?.some(field => 
          field.toLowerCase().includes("html") || field.toLowerCase().includes("!doctype")
        );

        if (isHtmlError) {
          // 👉 ĐỔI LỜI NHẮN LỖI MẠNG / LINK TRẢ VỀ HTML
          setErrorMessage("Hệ thống đang có sự cố ! Liên hệ huynq5 Vận hành !");
        } 
        else if (results.data && results.data.length > 0) {
          setData(results.data);
          setErrorMessage(""); // Dữ liệu ok thì ẩn popup
        } 
        else {
          // 👉 ĐỔI LỜI NHẮN KHI DATA TRỐNG (Hoặc bạn có thể giữ nguyên câu cũ tuỳ ý)
          setErrorMessage("Hệ thống đang có sự cố ! Liên hệ HuyNQ5 - Vận hành !");
        }

        setLoading(false);
        const now = new Date();
        const timeStr = now.toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        const dateStr = now.toLocaleDateString("vi-VN");
        setLastUpdated(`${timeStr}\n${dateStr}`);
      },
      error: (err) => {
        console.error("Lỗi:", err);
        setLoading(false);
        // 👉 ĐỔI LỜI NHẮN LỖI KẾT NỐI (Mất mạng, CORS...)
        setErrorMessage("Hệ thống đang có sự cố ! Liên hệ HuyNQ5 - Vận hành !");
      },
    });
  };

  const loadClassScheduleCounts = useCallback(async () => {
    const version = ++classScheduleCountVersion.current;
    try {
      const response = await fetch("/api/class-schedule", {
        cache: "no-store",
      });
      const result: {
        success: boolean;
        data?: Record<string, number>;
        error?: string;
      } = await response.json();

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error || "Không thể tải số lớp đã Add.");
      }

      if (version !== classScheduleCountVersion.current) return;
      const counts = result.data;
      setClassScheduleCounts((previous) => {
        const keys = Object.keys(counts);
        return keys.length === Object.keys(previous).length && keys.every((key) => counts[key] === previous[key])
          ? previous
          : counts;
      });
    } catch (error) {
      if (version === classScheduleCountVersion.current) {
        console.warn("Chưa cập nhật được số lớp đã Add:", error);
      }
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !isClassTable) return;

    const countRefreshMs = 60_000;
    let lastCountRefresh = 0;
    const refreshCounts = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCountRefresh < countRefreshMs) return;
      lastCountRefresh = Date.now();
      void loadClassScheduleCounts();
    };

    refreshCounts();
    const timer = window.setInterval(refreshCounts, countRefreshMs);
    document.addEventListener("visibilitychange", refreshCounts);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshCounts);
    };
  }, [isLoggedIn, isClassTable, loadClassScheduleCounts]);

  const loadSlotHistory = async (isSilent = false) => {
    if (!isSilent) {
      setLoadingHistory(true);
    }

    try {
      const response = await fetch("/api/slot-hold", {
        cache: "no-cache",
      });
      const result = await response.json();

      if (result.success && result.data) {
        hasLoadedSlotHistoryRef.current = true;
        setSlotHistoryData((prevData) => {
          const doneIds = new Set(
            prevData.filter((item) => item.is_done).map((item) => item.id),
          );

          const mergedData = result.data.map((newItem: any) => {
            if (doneIds.has(newItem.id)) {
              return { ...newItem, is_done: true };
            }
            return newItem;
          });

          return mergedData;
        });
      }
    } catch (err) {
      console.error("Lỗi fetch lịch sử giữ slot:", err);
    } finally {
      if (!isSilent) {
        setLoadingHistory(false);
      }
    }
  };

  useEffect(() => {
    if (isLoggedIn) {
      loadData();
      loadSlotHistory();

      const sheetRefreshMs = 30 * 60 * 1000;
      let lastSheetRefresh = Date.now();

      const refreshVisibleData = () => {
        if (document.visibilityState !== "visible") return;
        const now = Date.now();
        if (now - lastSheetRefresh >= sheetRefreshMs) {
          lastSheetRefresh = now;
          void loadData();
        }
      };

      const refreshTimer = window.setInterval(refreshVisibleData, 60_000);
      document.addEventListener("visibilitychange", refreshVisibleData);

      // LẮNG NGHE REALTIME TỪ SUPABASE
      const slotHistorySubscription = supabase
        .channel("realtime-slot-holds")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "slot_holds",
          },
          (payload) => {
            console.log("⚡ Supabase Realtime báo có thay đổi:", payload);

            // 1. Nếu là hành động UPDATE (Có người vừa bấm Done)
            if (payload.eventType === "UPDATE") {
              // Ép UI tài khoản đổi sang xanh ngay lập tức
              setSlotHistoryData((prev) =>
                prev.map((item) =>
                  item.id === payload.new.id
                    ? { ...item, is_done: payload.new.is_done }
                    : item,
                ),
              );
            }

            // 2. TÍNH NĂNG MỚI: Nếu là hành động INSERT (Có người vừa tạo Giữ Slot mới)
            if (payload.eventType === "INSERT") {
              // [TỐI ƯU V3] Bổ sung Optimistic Update cho INSERT
              // Đẩy thẳng bản ghi mới vào danh sách giúp trừ slot ngay lập tức không cần đợi Server
              setSlotHistoryData((prev) => {
                // Đảm bảo không bị thêm trùng nếu máy mình vừa bấm gọi API xong
                if (prev.some((item) => item.id === payload.new.id))
                  return prev;
                return [payload.new, ...prev];
              });

              // Bắn thông báo Web Push góc màn hình cho Admin
              if (
                loginRole === "Admin" &&
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                const notif = new Notification("🚨 CÓ YÊU CẦU GIỮ SLOT MỚI!", {
                  body: `QLL ${payload.new.nguoi_giu} vừa xin giữ mã lớp: ${payload.new.ma_lop}. Click để xử lý ngay!`,
                  icon: "https://vuihoc.vn/favicon.ico",
                  requireInteraction: true,
                });

                notif.onclick = () => {
                  window.focus();
                  notif.close();
                };
              }
            }

            // [TỐI ƯU V3] Đã loại bỏ loadSlotHistory(true) khỏi luồng sự kiện INSERT
            // để tránh bão Request (Spike) từ 50 máy trút lên API cùng 1 lúc.
            // Dữ liệu đã được Optimistic Update bên trên!
          },
        )
        .subscribe();

      return () => {
        window.clearInterval(refreshTimer);
        document.removeEventListener("visibilitychange", refreshVisibleData);
        supabase.removeChannel(slotHistorySubscription);
      };
    }
  }, [isLoggedIn, isUserAdmin]);

  // [TỐI ƯU V3] Cập nhật mảng phụ thuộc cho Pagination
  useEffect(() => {
    setCurrentPage(1);
  }, [
    debouncedSearchTerm,
    activeNav,
    filterLoaiLop,
    filterKhoi,
    filterMonHoc,
    filterPhanMonKHTN,
    filterLichHoc,
    filterToday,
  ]);

  // TỐI ƯU V3: Danh sách thả xuống Lịch học phụ thuộc vào Môn học
  const dropdownOptions = useMemo(() => {
    const loaiLopSet = new Set<string>();
    const khoiSet = new Set<string>();
    const monHocSet = new Set<string>();
    const daysOnlySet = new Set<string>();
    const trinhDoSet = new Set<string>(); // <--- THÊM DÒNG NÀY VÀO ĐÂY

    data.forEach((item) => {
      // 2. Quét Môn học (Áp dụng thuật toán ảo hóa TCLC)
      const rawSub = (item["Môn học"] || "").trim();
      let isToanTCLC = false;
      let isToanThuong = false;
      let isKHTN = false;

      if (
        rawSub.toLowerCase().includes("toán") ||
        rawSub.toLowerCase().includes("toan")
      ) {
        const maLop = (item["Mã lớp"] || "").trim().toUpperCase();
        if (maLop.startsWith("TCLC")) {
          monHocSet.add("Toán TCLC");
          isToanTCLC = true;
        } else {
          monHocSet.add("Toán");
          isToanThuong = true;
        }
      } else {
        if (rawSub) {
          monHocSet.add(rawSub);
          if (
            rawSub.toLowerCase().includes("khtn") ||
            rawSub.toLowerCase().includes("khoa học")
          ) {
            isKHTN = true;
          }
        }
      }

      // 3. TỐI ƯU UX: Quét Lịch học dựa trên Ngữ cảnh Môn
      // Chỉ add Lịch học vào danh sách xổ xuống NẾU dòng đó thỏa mãn bộ lọc Môn hiện tại
      let shouldAddLich = true;

      if (filterMonHoc !== "Tất cả") {
        if (filterMonHoc === "Toán TCLC" && !isToanTCLC) shouldAddLich = false;
        else if (filterMonHoc === "Toán" && !isToanThuong)
          shouldAddLich = false;
        else if (filterMonHoc === "KHTN" && !isKHTN) shouldAddLich = false;
        else if (
          filterMonHoc !== "Toán" &&
          filterMonHoc !== "Toán TCLC" &&
          filterMonHoc !== "KHTN"
        ) {
          if (rawSub !== filterMonHoc) shouldAddLich = false;
        }
      }

      if (shouldAddLich) {
        // 1. Quét Loại Lớp và Khối của những môn thỏa mãn
        if (item["Loại lớp"]) {
          loaiLopSet.add(item["Loại lớp"].trim());
        }
        if (item["Khối"]) {
          khoiSet.add(item["Khối"].trim());
        }

        // 2. Chỉ thêm lịch học nếu có
        if (item["Lịch học"]) {
          const fullLich = item["Lịch học"].trim();
          const daysPart = fullLich.split(" ")[0]; // Lấy phần "T2,T5"
          if (daysPart) daysOnlySet.add(daysPart);
        }

        // 3. CHỈ thêm Trình độ của những môn thoả mãn (tức là nằm TRONG khối shouldAddLich)
        if (item["Trình độ"]) {
          trinhDoSet.add(item["Trình độ"].trim());
        }
      } // <-- Đây là dấu đóng của if(shouldAddLich)
    }); // <-- Dấu đóng của vòng lặp data.forEach

    const sortedKhoi = Array.from(khoiSet).sort((a, b) => {
      const numA = parseInt(a.replace(/[^0-9]/g, "")) || 0;
      const numB = parseInt(b.replace(/[^0-9]/g, "")) || 0;
      return numA - numB;
    });

    return {
      loaiLop: Array.from(loaiLopSet).sort(),
      khoi: sortedKhoi,
      monHoc: Array.from(monHocSet).sort(),
      lichHoc: Array.from(daysOnlySet).sort(), // Lúc này danh sách Lịch đã được lọc đúng
      trinhDo: Array.from(trinhDoSet).sort(), // <--- THÊM DÒNG NÀY
    };
  }, [data, filterMonHoc]); // Rất quan trọng: Thêm filterMonHoc vào để nó tự động tính lại khi đổi môn

  const stats = useMemo(() => {
    const currentTabBase = data.filter((item) => {
      const status = (item["Phân loại lớp"] || "").toLowerCase().trim();
      if (
        activeNav === "Giữ Slot" ||
        activeNav === "DanhSachHSAddLop" ||
        activeNav === "QuanTriAdmin" ||
        activeNav === "LichSuSlotAdmin" ||
        activeNav === "ThongKeAdmin"
      )
        return true;
      return activeNav === "Đang học"
        ? status.includes("đang học")
        : status.includes("khai giảng");
    });

    return {
      total: data.length,
      studying: data.filter((d) =>
        (d["Phân loại lớp"] || "").toLowerCase().includes("đang học"),
      ).length,
      pending: data.filter((d) =>
        (d["Phân loại lớp"] || "").toLowerCase().includes("khai giảng"),
      ).length,
      tabTotal: currentTabBase.length,
    };
  }, [data, activeNav]);

  const calculateAvailableSlots = (row: any, heldCount: number) => {
    const monHoc = (row["Môn học"] || "").toString().toLowerCase().trim();
    const loaiLopRaw = (row["Loại lớp"] || "").toString().trim();
    const loaiLop = loaiLopRaw.replace(/^Lớp\s+/i, "").trim();
    const dangHoc = Number(row["Đang học"]) || 0;

    let maxAllowed = 0;

    if (monHoc.includes("toán") || monHoc.includes("toan")) {
      if (loaiLop === "1:6") maxAllowed = 6;
      else if (loaiLop === "1:8") maxAllowed = 10;
      else if (loaiLop === "1:10") maxAllowed = 10;
      else if (loaiLop === "1:15") maxAllowed = 20;
    } else if (
      monHoc.includes("tiếng anh") ||
      monHoc.includes("tieng anh") ||
      monHoc.includes("moet")
    ) {
      if (loaiLop === "1:4") maxAllowed = 3;
    } else if (monHoc.includes("khtn")) {
      if (loaiLop === "1:10") maxAllowed = 10;
    } else if (
      monHoc.includes("ngữ văn") ||
      monHoc.includes("ngu van") ||
      monHoc.includes("văn")
    ) {
      maxAllowed = NGU_VAN_CAPACITY.get(loaiLop) ?? 0;
    }

    const remaining = maxAllowed - dangHoc - heldCount;
    return remaining > 0 ? remaining : 0;
  };

  const checkAttendanceStatus = (row: any) => {
    const monHoc = (row["Môn học"] || "").toString().toLowerCase().trim();
    const loaiLopRaw = (row["Loại lớp"] || "").toString().trim();
    const loaiLop = loaiLopRaw.replace(/^Lớp\s+/i, "").trim();
    const dangHoc = Number(row["Đang học"]) || 0;

    let threshold = 999;

    if (monHoc.includes("toán") || monHoc.includes("toan")) {
      if (loaiLop === "1:6") threshold = 3;
      else if (loaiLop === "1:8") threshold = 7;
      else if (loaiLop === "1:10") threshold = 6;
    } else if (
      monHoc.includes("tiếng anh") ||
      monHoc.includes("tieng anh") ||
      monHoc.includes("moet")
    ) {
      if (loaiLop === "1:4") threshold = 1;
    } else if (monHoc.includes("khtn")) {
      if (loaiLop === "1:10") threshold = 10;
    } else if (
      monHoc.includes("ngữ văn") ||
      monHoc.includes("ngu van") ||
      monHoc.includes("văn")
    ) {
      if (NGU_VAN_CAPACITY.has(loaiLop)) threshold = 1;
    }

    if (dangHoc <= threshold) {
      return { isLow: true, text: "🥲 Lớp còn hơi vắng..." };
    }
    return { isLow: false, text: "" };
  };

  const filteredData = useMemo(() => {
    const today = new Date().getDay();
    const todayStr = today === 0 ? "CN" : `T${today + 1}`;

    return data.filter((item) => {
      const monHocRule = (item["Môn học"] || "")
        .toString()
        .toLowerCase()
        .trim();
      const loaiLopRawRule = (item["Loại lớp"] || "").toString().trim();
      const loaiLopRule = loaiLopRawRule.replace(/^Lớp\s+/i, "").trim();
      const dangHocRule = Number(item["Đang học"]) || 0;

      let isPassRule = false;

      if (monHocRule.includes("toán") || monHocRule.includes("toan")) {
        if (loaiLopRule === "1:6") isPassRule = dangHocRule <= 5;
        else if (loaiLopRule === "1:8") isPassRule = dangHocRule <= 8;
        else if (loaiLopRule === "1:10") isPassRule = dangHocRule <= 9;
        else if (loaiLopRule === "1:15") isPassRule = dangHocRule <= 19;
      } else if (
        monHocRule.includes("tiếng anh") ||
        monHocRule.includes("tieng anh") ||
        monHocRule.includes("moet")
      ) {
        if (loaiLopRule === "1:4") isPassRule = dangHocRule <= 2;
      } else if (monHocRule.includes("khtn")) {
        if (loaiLopRule === "1:10") isPassRule = dangHocRule <= 9;
      } else if (
        monHocRule.includes("ngữ văn") ||
        monHocRule.includes("ngu van") ||
        monHocRule.includes("văn")
      ) {
        const maxAllowed = NGU_VAN_CAPACITY.get(loaiLopRule);
        if (maxAllowed !== undefined) isPassRule = dangHocRule < maxAllowed;
      }

      if (!isPassRule) return false;

      if (
        activeNav !== "Giữ Slot" &&
        activeNav !== "DanhSachHSAddLop" &&
        activeNav !== "QuanTriAdmin" &&
        activeNav !== "LichSuSlotAdmin" &&
        activeNav !== "ThongKeAdmin"
      ) {
        const status = (item["Phân loại lớp"] || "").toLowerCase().trim();
        const matchNav =
          activeNav === "Đang học"
            ? status.includes("đang học")
            : status.includes("khai giảng");
        if (!matchNav) return false;
      }

      if (
        filterLoaiLop !== "Tất cả" &&
        (item["Loại lớp"] || "").trim() !== filterLoaiLop
      )
        return false;
      if (filterKhoi !== "Tất cả" && (item["Khối"] || "").trim() !== filterKhoi)
        return false;

      // TỐI ƯU LỌC V3: Rẽ nhánh riêng biệt cho Toán và KHTN
      if (filterMonHoc !== "Tất cả") {
        if (filterMonHoc === "Toán" || filterMonHoc === "Toán TCLC") {
          const rawSub = (item["Môn học"] || "").toLowerCase().trim();
          if (!rawSub.includes("toán") && !rawSub.includes("toan"))
            return false;

          const isTCLC = (item["Mã lớp"] || "")
            .toUpperCase()
            .startsWith("TCLC");
          if (filterMonHoc === "Toán TCLC" && !isTCLC) return false;
          if (filterMonHoc === "Toán" && isTCLC) return false;
        } else if (filterMonHoc === "KHTN") {
          // XỬ LÝ KHTN & PHÂN MÔN TỪ KHUNG CHƯƠNG TRÌNH
          const rawSub = (item["Môn học"] || "").toLowerCase().trim();
          if (!rawSub.includes("khtn") && !rawSub.includes("khoa học"))
            return false;

          if (filterPhanMonKHTN !== "Tất cả") {
            const khungCT = (
              item["M: Khung chương trình"] ||
              item["Khung chương trình"] ||
              ""
            ).toLowerCase();
            // Lọc theo từ khóa của từng phân môn
            if (
              filterPhanMonKHTN === "Vật lí" &&
              !khungCT.includes("vật lí") &&
              !khungCT.includes("vật lý")
            )
              return false;
            if (filterPhanMonKHTN === "Hóa học" && !khungCT.includes("hóa học"))
              return false;
            if (
              filterPhanMonKHTN === "Sinh học" &&
              !khungCT.includes("sinh học")
            )
              return false;
          }
        } else {
          // Các môn khác (Anh...): So sánh chuỗi tĩnh bình thường, tốc độ chớp mắt
          if ((item["Môn học"] || "").trim() !== filterMonHoc) return false;
        }
      }

      const itemLich = (item["Lịch học"] || "").trim();

      if (filterLichHoc !== "Tất cả") {
        if (!itemLich.startsWith(filterLichHoc)) return false;
      }
      if (filterToday) {
        if (!itemLich.includes(todayStr)) return false;
      }
      if (
        filterTrinhDo !== "Tất cả" &&
        (item["Trình độ"] || "").trim() !== filterTrinhDo
      ) {
        return false;
      }

      // [TỐI ƯU V3] Đã đổi thành debouncedSearchTerm để thanh tìm kiếm mượt mà
      if (debouncedSearchTerm) {
        const searchStr = debouncedSearchTerm.toLowerCase().trim();
        const matchSearch =
          (item["Mã lớp"] || "").toLowerCase().includes(searchStr) ||
          (item["Môn học"] || "").toLowerCase().includes(searchStr);
        if (!matchSearch) return false;
      }

      return true;
    });
  }, [
    data,
    activeNav,
    debouncedSearchTerm,
    filterLoaiLop,
    filterKhoi,
    filterMonHoc,
    filterPhanMonKHTN,
    filterLichHoc,
    filterTrinhDo, // <--- THÊM VÀO ĐÂY NHÉ
    filterToday,
  ]);

  const totalPages = Math.ceil(filteredData.length / itemsPerPage);

  const currentTableData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredData, currentPage]);

  // BASE: lọc theo tìm kiếm + team (KHÔNG lọc trạng thái).
  // Dùng cho 4 thẻ KPI (AdminStats) để luôn đếm đúng TỔNG theo team đang chọn.
  const historyBaseData = useMemo(() => {
    const lowerSearch = debouncedSearchTerm
      ? debouncedSearchTerm.toLowerCase().trim()
      : "";

    return slotHistoryData.filter((item) => {
      const teamVal = item.team || item["Team"] || "";
      if (filterTeam !== "Tất cả" && teamVal !== filterTeam) return false;

      if (lowerSearch) {
        const maLop = (
          item.ma_lop ||
          item["Mã lớp giữ"] ||
          item["Mã lớp"] ||
          ""
        ).toLowerCase();
        const monHoc = (item.mon_hoc || item["Môn học"] || "").toLowerCase();
        const nguoiGiu = (
          item.nguoi_giu ||
          item["Người giữ"] ||
          ""
        ).toLowerCase();
        const note = (
          item.note ||
          item["lưu ý ( mục note của QLL )"] ||
          item["lưu ý"] ||
          ""
        ).toLowerCase();
        const matchSearch =
          maLop.includes(lowerSearch) ||
          monHoc.includes(lowerSearch) ||
          nguoiGiu.includes(lowerSearch) ||
          note.includes(lowerSearch);
        if (!matchSearch) return false;
      }
      return true;
    });
  }, [slotHistoryData, debouncedSearchTerm, filterTeam]);

  // BẢNG + PHÂN TRANG: thêm lọc theo trạng thái lên historyBaseData.
  // Lọc ĐỦ trước khi phân trang -> mỗi trang luôn đủ 50 dòng, historyTotalPages đúng.
  const filteredHistoryData = useMemo(() => {
    if (filterHistoryStatus === "Tất cả") return historyBaseData;

    return historyBaseData.filter((item) => {
      let timeStr = "";
      if (item.timestamp) {
        const d = new Date(Number(item.timestamp));
        const pad = (n: number) => n.toString().padStart(2, "0");
        timeStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      } else {
        timeStr = item["Thời gian"] || "";
      }
      const isDone =
        item.is_done ||
        item["Trạng thái"] === "Done" ||
        item["Status"] === "Đã xếp xong";
      const isExpired = checkIsExpired(timeStr);

      if (filterHistoryStatus === "Đã xử lý") return isDone;
      if (filterHistoryStatus === "Quá hạn") return !isDone && isExpired;
      if (filterHistoryStatus === "Chưa xử lý") return !isDone && !isExpired;
      return true;
    });
  }, [historyBaseData, filterHistoryStatus, checkIsExpired]);

  // 2. CẬP NHẬT LẠI PHÂN TRANG DỰA TRÊN DỮ LIỆU ĐÃ LỌC
  const historyTotalPages = Math.ceil(
    filteredHistoryData.length / itemsPerPage,
  );

  const currentHistoryData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredHistoryData.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredHistoryData, currentPage]);

  const handleOpenPopup = (row: Record<string, unknown>, availableSlots: number) => {
    if (availableSlots <= 0) return;
    slotModalRef.current?.open(row, "hold");
  };

  const handleOpenClassRequest = (
    row: Record<string, unknown>,
    availableSlots: number,
  ) => {
    if (availableSlots <= 0) return;
    slotModalRef.current?.open(row, "add-class");
  };

  const handleConfirmKeepSlot = async (
    row: Record<string, unknown>,
    slotActionMode: "hold" | "add-class",
    cleanVal: string,
    studentName?: string,
  ) => {
    if (isSubmitting) return;
    const maLop = String(row["Mã lớp"] ?? "");

    const currentHeldCount = getActiveHeldCount(maLop);
    const currentAvailable = calculateAvailableSlots(row, currentHeldCount);

    if (currentAvailable <= 0) {
      alert(
        slotActionMode === "hold"
          ? `⚠️ Chậm chân mất rồi! Vừa có một QLL khác nhanh tay giữ slot cuối cùng của lớp ${maLop}. Vui lòng f5 hoặc chờ lớp khác nhé!`
          : `Lớp ${maLop} đã hết slot còn trống.`,
      );
      slotModalRef.current?.close();
      return;
    }

    // [TỐI ƯU V3] Bật trạng thái khóa nút để chống spam click
    setIsSubmitting(true);
    if (slotActionMode === "hold") {
      setIsHoldingSlot(maLop);
    } else {
      setIsAddingClass(maLop);
    }

    try {
      const isClassRequest = slotActionMode === "add-class";
      const startDate = new Date();
      const expiryDate = new Date();
      expiryDate.setDate(startDate.getDate() + 1);
      const formatDate = (date: Date) => date.toLocaleDateString("vi-VN");

      const response = await fetch(
        isClassRequest ? "/api/class-schedule" : "/api/slot-hold",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isClassRequest
              ? {
                  ma_lop: maLop,
                  mon_hoc: row["Môn học"] || "",
                  nguoi_tao: displayName,
                  team: displayTeamOrRole,
                  sid_cid: cleanVal,
                  student_name: studentName,
                  timestamp: Date.now(),
                }
              : {
                  ma_lop: maLop,
                  mon_hoc: row["Môn học"] || "",
                  nguoi_giu: displayName,
                  team: displayTeamOrRole,
                  ngay_bat_dau: formatDate(startDate),
                  ngay_het_han: formatDate(expiryDate),
                  note: `SID/CID: ${cleanVal}`,
                  timestamp: Date.now(),
                },
          ),
        },
      );

      const result = await response.json();
      if (response.status === 409 && typeof result.error === "string") {
        return result.error;
      }
      slotModalRef.current?.close();

      if (!result.success) {
        alert(
          isClassRequest
            ? "Lỗi khi gửi yêu cầu Add lớp: " + result.error
            : "Lỗi khi lưu giữ slot: " + result.error,
        );
        return;
      }

      setSlotSuccess((previous) => ({
        text: isClassRequest
          ? "Đã gửi yêu cầu Add lớp thành công!"
          : "Đã lưu giữ slot thành công!",
        sequence: (previous?.sequence ?? 0) + 1,
      }));

      if (!isClassRequest) {
        await loadSlotHistory();

        // Ghi nhật ký: giữ slot
        writeAuditLog("hold", null, maLop);
      } else {
        await loadClassScheduleCounts();
      }
    } catch (error) {
      slotModalRef.current?.close();
      console.error("Lỗi kết nối:", error);
      alert(
        slotActionMode === "add-class"
          ? "Lỗi kết nối khi gửi yêu cầu Add lớp!"
          : "Lỗi kết nối khi giữ slot!",
      );
    } finally {
      // [TỐI ƯU V3] Tắt trạng thái khóa nút
      setIsSubmitting(false);
      setIsHoldingSlot(null);
      setIsAddingClass(null);
    }
  };

  const renderCustomDropdown = (
    label: string,
    key: string,
    currentValue: string,
    options: string[],
    onChange: (val: string) => void,
    formatItem?: (val: string) => string,
  ) => {
    return (
      <FilterDropdown
        theme={theme}
        label={label}
        dropdownKey={key}
        currentValue={currentValue}
        options={options}
        onChange={onChange}
        formatItem={formatItem}
        openDropdown={openDropdown}
        setOpenDropdown={setOpenDropdown}
      />
    );
  };

  const getSubjectStyle = (subject: string) => {
    const s = subject.toLowerCase();

    // Thêm màu Tím Indigo cho Toán TCLC
    if (s.includes("tclc")) {
      return "bg-indigo-50 text-indigo-600 border-indigo-100";
    }

    if (s.includes("toán") || s.includes("toan")) {
      return "bg-blue-50 text-blue-600 border-blue-100";
    }
    if (
      s.includes("tiếng anh") ||
      s.includes("tieng anh") ||
      s.includes("moet")
    ) {
      return "bg-rose-50 text-rose-600 border-rose-100";
    }
    if (s.includes("khtn") || s.includes("khoa học")) {
      return "bg-emerald-50 text-emerald-600 border-emerald-100";
    }
    if (s.includes("ngữ văn") || s.includes("văn")) {
      return "bg-purple-50 text-purple-600 border-purple-100";
    }
    return "bg-slate-50 text-slate-600 border-slate-200";
  };

  if (!isLoggedIn) {
    return (
      <LoginScreen
        loginRole={loginRole}
        setLoginRole={setLoginRole}
        loginError={loginError}
        setLoginError={setLoginError}
        namecode={namecode}
        setNamecode={setNamecode}
        teamLead={teamLead}
        setTeamLead={setTeamLead}
        adminUsername={adminUsername}
        setAdminUsername={setAdminUsername}
        adminPassword={adminPassword}
        setAdminPassword={setAdminPassword}
        handleLoginSubmit={handleLoginSubmit}
      />
    );
  }

  return (
    <div
      className={`flex h-screen font-vietnam overflow-hidden selection:bg-sky-500/30 relative z-0 transition-colors duration-0 ${theme === "dark" ? "ops-qll-glass" : ""} ${theme === "dark" ? "bg-[#070b14] text-slate-300" : "bg-[#F4F7FE] text-slate-700"}`}
    >
      {showUsernameNotice && (
        <TelegramUsernameNotice onConfirm={() => setShowUsernameNotice(false)} />
      )}
      {QLL_NOTICES_ENABLED && loginRole === "Admin" && noticeRecipient && (
        <QllNoticeComposer key={noticeRecipient} recipient={noticeRecipient} theme={theme}
          onClose={() => setNoticeRecipient(null)} />
      )}
      {loginRole === "QLL" && displayName && (
        <ClassScheduleCancellationNotice
          key={displayName}
          displayName={displayName}
          onOpenList={() => setActiveNav("DanhSachAddLopQLL")}
        />
      )}

      <div
        className={`absolute inset-0 pointer-events-none -z-10 transition-opacity duration-0 ${theme === "dark" ? "opacity-100" : "opacity-0"}`}
      >
        <div
          className="absolute top-[-20%] left-[-10%] w-[60vw] h-[60vw] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(49, 46, 129, 0.4) 0%, rgba(0,0,0,0) 70%)",
          }}
        ></div>
        <div
          className="absolute bottom-[-20%] right-[-10%] w-[50vw] h-[50vw] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(154, 52, 18, 0.15) 0%, rgba(0,0,0,0) 70%)",
          }}
        ></div>
        <div
          className="absolute top-[20%] right-[20%] w-[30vw] h-[30vw] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(14, 165, 233, 0.15) 0%, rgba(0,0,0,0) 70%)",
          }}
        ></div>
      </div>

      {slotSuccess && (
        <React.Fragment key={slotSuccess.sequence}>
          {/* Toast thành công (nâng cấp: gradient + icon tròn + pop) */}
          <div role="status" className="ops-success-message fixed top-6 right-8 bg-gradient-to-r from-emerald-500 to-teal-500 text-white pl-3 pr-5 py-3 rounded-2xl shadow-[0_8px_30px_rgba(16,185,129,0.4)] z-[60] flex items-center gap-3 font-bold text-sm">
            <span className="w-7 h-7 rounded-full bg-white/25 flex items-center justify-center text-base shrink-0">
              ✅
            </span>
            {slotSuccess.text}
          </div>

          {loginRole === "QLL" ? (
            <picture aria-hidden="true">
              <source
                media="(prefers-reduced-motion: reduce)"
                srcSet="/bitu/bitu-wink-still.webp"
              />
              <Image
                alt=""
                src="/bitu/bitu-wink-once.webp"
                width={320}
                height={320}
                unoptimized
                loading="eager"
                className="pointer-events-none fixed top-1/2 left-1/2 z-[55] h-auto w-[clamp(144px,24vw,240px)] -translate-x-1/2 -translate-y-1/2"
              />
            </picture>
          ) : (
            <div className="fixed inset-x-0 top-0 flex justify-center pointer-events-none z-[55] motion-reduce:hidden">
              <div className="relative w-0 h-0">
                {Array.from({ length: 14 }).map((_, i) => {
                  const colors = [
                    "#f97316",
                    "#0ea5e9",
                    "#10b981",
                    "#f59e0b",
                    "#ec4899",
                    "#8b5cf6",
                  ];
                  const left = (i - 7) * 22;
                  const delay = (i % 5) * 0.06;
                  return (
                    <span
                      key={i}
                      className="absolute top-10 block w-2 h-3 rounded-sm animate-confetti-fall"
                      style={{
                        left: `${left}px`,
                        backgroundColor: colors[i % colors.length],
                        animationDelay: `${delay}s`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </React.Fragment>
      )}

      <Sidebar
        theme={theme}
        activeNav={activeNav}
        setActiveNav={setActiveNav}
        loginRole={loginRole}
        adminUsername={adminUsername}
        namecode={namecode}
        teamLead={teamLead}
        loadSlotHistory={() => void loadSlotHistory(hasLoadedSlotHistoryRef.current)}
        handleLogout={handleLogout}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      />

      <main data-theme={theme} className={`ops-main flex-1 flex flex-col h-screen overflow-hidden relative z-10 min-w-0 ${theme === "dark" && (loginRole === "Admin" || activeNav !== "TrangCuaToi") ? "ops-qll-workspace" : ""}`}>
        <Header
          theme={theme}
          toggleTheme={toggleTheme}
          title={navLabels[activeNav]}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          lastUpdated={isClassTable ? lastUpdated : ""}
          loading={loading}
          loadingHistory={loadingHistory}
          loginRole={loginRole}
          loadData={loadData}
          loadSlotHistory={loadSlotHistory}
          onOpenSidebar={() => setSidebarOpen(true)}
          hideDataControls={activeNav === "ClassScheduleDashboard"}
        />
        {QLL_NOTICES_ENABLED && loginRole === "QLL" && displayName && (
          <QllNoticeInbox key={displayName} namecode={displayName} theme={theme} realtime={supabase} />
        )}
        {loginRole === "Admin" && activeNav === "DanhSachHSAddLop" ? (
          <StudentAddRequestsPage
            theme={theme}
            onCountsChanged={loadClassScheduleCounts}
            onSessionExpired={handleAdminSessionExpired}
          />
        ) : loginRole === "Admin" && activeNav === "NhatKy" ? (
          <AuditLog theme={theme} />
        ) : loginRole === "QLL" && activeNav === "TrangCuaToi" ? (
          <MyDashboard
            slotHistoryData={slotHistoryData}
            displayName={displayName}
            completedSlots={completedSlots}
            checkIsExpired={checkIsExpired}
            onRequestRecall={(row) => setRecallTarget(row)}
            onGoKeepSlot={() => setActiveNav("Giữ Slot")}
            onGoStudentRequests={() => setActiveNav("DanhSachAddLopQLL")}
            theme={theme}
          />
        ) : loginRole === "QLL" && activeNav === "DanhSachAddLopQLL" ? (
          <StudentAddRequestsQLLPage
            key={displayName}
            theme={theme}
            displayName={displayName}
            classRows={data}
            loadingClassRows={loading}
            onRefreshClasses={() => loadData(true)}
          />
        ) : loginRole === "Admin" && activeNav === "Dashboard" ? (
          <Dashboard
            qllStats={qllStats}
            slotHistoryData={slotHistoryData}
            theme={theme}
          />
        ) : loginRole === "Admin" && activeNav === "ClassScheduleDashboard" && loadClassScheduleReport ? (
          <ClassScheduleDashboard theme={theme} onSessionExpired={handleAdminSessionExpired} loadReport={loadClassScheduleReport} />
        ) : loginRole === "Admin" && activeNav === "LichSuSlotAdmin" ? (
          <div
            key="LichSuSlotAdmin"
            className="flex-1 px-8 pt-4 pb-5 min-h-0 flex flex-col animate-fade-slide-up"
          >
            {/* 4 THẺ THỐNG KÊ NHANH (MINI KPI CARDS) CHO ADMIN */}
            <AdminStats
              currentHistoryData={historyBaseData}
              filterTeam={filterTeam}
              completedSlots={completedSlots}
              checkIsExpired={checkIsExpired}
              theme={theme}
            />

            <HistoryTable
              theme={theme}
              openDropdown={openDropdown}
              setOpenDropdown={setOpenDropdown}
              filterTeam={filterTeam}
              setFilterTeam={setFilterTeam}
              filterHistoryStatus={filterHistoryStatus}
              setFilterHistoryStatus={setFilterHistoryStatus}
              slotHistoryData={slotHistoryData}
              currentHistoryData={currentHistoryData}
              completedSlots={completedSlots}
              checkIsExpired={checkIsExpired}
              handleMarkAsDone={handleMarkAsDone}
              loadingHistory={loadingHistory}
              currentPage={currentPage}
              setCurrentPage={setCurrentPage}
              historyTotalPages={historyTotalPages}
            />

          </div>
        ) : loginRole === "Admin" && activeNav === "ThongKeAdmin" ? (
          <div
            key="ThongKeAdmin"
            className="flex-1 px-8 pt-5 pb-6 min-h-0 flex flex-col animate-fade-slide-up"
          >
            <TrafficCharts
              loading={!trafficLoaded}
              todayChartData={todayChartData}
              usingMinuteSamples={usingMinuteSamples}
              historicalChartData={historicalChartData}
              theme={theme}
            />

            <OnlineUsersTable
              onlineUsers={onlineUsers}
              formatOnlineDuration={formatOnlineDuration}
              onRefresh={refreshOnlineUsers}
              onNotify={QLL_NOTICES_ENABLED ? setNoticeRecipient : undefined}
              theme={theme}
            />
          </div>
        ) : activeNav === "SlotDaGiu" ? (
          <div
            key="SlotDaGiu"
            className="flex min-h-0 min-w-0 flex-1 flex-col px-3 pb-3 pt-3 sm:px-4 xl:px-6 2xl:px-8 animate-fade-slide-up"
          >
            <SlotHeldTable
              slotHistoryData={slotHistoryData}
              displayName={displayName}
              completedSlots={completedSlots}
              checkIsExpired={checkIsExpired}
              onRequestRecall={(row) => setRecallTarget(row)}
              onRefresh={() => void loadSlotHistory()}
              refreshing={loadingHistory}
              theme={theme}
            />
          </div>
        ) : loginRole === "Admin" && activeNav === "QuanTriAdmin" ? (
          <div
            key="QuanTriAdmin"
            className="flex-1 p-6 overflow-y-auto animate-fade-slide-up"
          >
            <AdminManagement
              theme={theme}
              adminUsername={adminUsername}
              newAdminUser={newAdminUser}
              setNewAdminUser={setNewAdminUser}
              newAdminPass={newAdminPass}
              setNewAdminPass={setNewAdminPass}
              adminAddError={adminAddError}
              setAdminAddError={setAdminAddError}
              adminAddSuccess={adminAddSuccess}
              adminList={adminList}
              handleAddAdminSubmit={handleAddAdminSubmit}
            />
          </div>
        ) : (
          <MainDataTable
            theme={theme}
            displayName={displayName}
            currentWordIndex={currentWordIndex}
            words={words}
            stats={stats}
            activeNav={activeNav}
            filterMonHoc={filterMonHoc}
            setFilterMonHoc={setFilterMonHoc}
            filterPhanMonKHTN={filterPhanMonKHTN}
            setFilterPhanMonKHTN={setFilterPhanMonKHTN}
            filterTrinhDo={filterTrinhDo}
            setFilterTrinhDo={setFilterTrinhDo}
            filterKhoi={filterKhoi}
            setFilterKhoi={setFilterKhoi}
            filterLoaiLop={filterLoaiLop}
            setFilterLoaiLop={setFilterLoaiLop}
            filterLichHoc={filterLichHoc}
            setFilterLichHoc={setFilterLichHoc}
            filterToday={filterToday}
            setFilterToday={setFilterToday}
            isFiltering={isFiltering}
            handleClearFilters={handleClearFilters}
            filteredData={filteredData}
            dropdownOptions={dropdownOptions}
            currentTableData={currentTableData}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            totalPages={totalPages}
            isHoldingSlot={isHoldingSlot}
            isAddingClass={isAddingClass}
            renderCustomDropdown={renderCustomDropdown}
            getActiveHeldCount={getActiveHeldCount}
            calculateAvailableSlots={calculateAvailableSlots}
            checkAttendanceStatus={checkAttendanceStatus}
            getSubjectStyle={getSubjectStyle}
            handleOpenPopup={handleOpenPopup}
            handleOpenClassRequest={handleOpenClassRequest}
          />
        )}
        <div
          ref={navigationFadeRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-10 opacity-0 ${theme === "dark" ? "bg-[#0e1320]" : "bg-white"}`}
        />
      </main>
      {showBituWelcome && !showUsernameNotice && (
        <BituWelcome onComplete={finishBituWelcome} />
      )}

      <SlotModal
        ref={slotModalRef}
        theme={theme}
        onConfirm={handleConfirmKeepSlot}
        isSubmitting={isSubmitting}
      />

      <ConfirmDialog
        open={!!recallTarget}
        theme={theme}
        title="Xác nhận Thu hồi Slot"
        message={
          recallTarget
            ? `Bạn chắc chắn muốn THU HỒI slot lớp ${
                recallTarget.ma_lop ||
                recallTarget["Mã lớp giữ"] ||
                recallTarget["Mã lớp"] ||
                ""
              }? Slot sẽ được nhả lại cho người khác.`
            : ""
        }
        confirmText="🔄 Thu hồi"
        onConfirm={() => {
          if (recallTarget) handleRecallSlot(recallTarget.id);
          setRecallTarget(null);
        }}
        onCancel={() => setRecallTarget(null)}
      />

      {/* 📍 BẠN DÁN ĐOẠN POPUP LỖI VÀO ĐÂY (NGAY TRÊN DÒNG 4140) */}
{errorMessage && (
        <ErrorPopup
          errorMessage={errorMessage}
          setErrorMessage={setErrorMessage}
          loadData={loadData}
          theme={theme}
        />
      )}
      {/* -------------------------------------------------------- */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;600;700;800&family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Dancing+Script:wght@600;700&display=swap');
        
        .font-vietnam { font-family: 'Be Vietnam Pro', sans-serif !important; }
        .font-greeting { font-family: 'Baloo 2', cursive; }
        .font-handwriting { font-family: 'Dancing Script', cursive; padding-right: 2px; }

        @keyframes smoothSignature {
          0% {
            clip-path: inset(0 100% 0 0);
            opacity: 0;
            transform: translateX(-5px);
          }
          15% {
            opacity: 1;
          }
          40%, 85% {
            clip-path: inset(0 0 0 0);
            opacity: 1;
            transform: translateX(0);
          }
          100% {
            clip-path: inset(0 0 0 0);
            opacity: 1;
            transform: translateX(0);
          }
        }
        .animate-smooth-signature {
          display: inline-block;
          white-space: nowrap;
          animation: smoothSignature 4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        }

        .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
        
        .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; }
        .dark .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #475569; }

        @keyframes bounceBitu {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        .animate-bounce-bitu { animation: bounceBitu 1.5s infinite ease-in-out; }

        @keyframes fadeSlideDown {
          from { opacity: 0; transform: translateY(-15px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes fadeSlideUpStagger {
          from { opacity: 0; transform: translateY(15px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-slide-down { animation: fadeSlideDown 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        @media (prefers-reduced-motion: no-preference) {
          .animate-fade-slide-up { animation: fadeSlideUpStagger 0.2s cubic-bezier(0.16, 1, 0.3, 1); }
        }
      `,
        }}
      />
    </div>
  );
}
