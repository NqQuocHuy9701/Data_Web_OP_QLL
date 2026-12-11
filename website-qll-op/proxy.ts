import { ADMIN_SESSION_COOKIE, getAdminSessionUsername } from "./app/api/_lib/admin-session";
import { getSiteMaintenance } from "./app/api/_lib/site-maintenance";
import { QLL_NOTICE_SESSION_COOKIE } from "./app/qllNotices";
import { MAINTENANCE_GUIDANCE, MAINTENANCE_NOTICE, SITE_MAINTENANCE_API, SITE_MAINTENANCE_NOTICE, SITE_MAINTENANCE_OWNER, SITE_MAINTENANCE_RECOVERY } from "./app/siteMaintenance";
import { BROWSER_USER_KEY } from "./app/browserSession";

const illustrationPath = "/bitu/bitu-wink-still.webp";

const maintenanceNotice = (isOwner: boolean) => `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Thông báo Update hệ thống</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px 16px;
      background:
        radial-gradient(ellipse at 1% 100%, #f5f8ff, transparent 45%),
        radial-gradient(ellipse at 100% 4%, #abf6f5, transparent 52%),
        linear-gradient(132deg, #50beef 0%, #1498f6 24%, #2bb4f2 71%, #9eeafa 100%);
      color: #20275d;
      font-family: "Arial Rounded MT Bold", "Segoe UI", system-ui, sans-serif;
    }
    section {
      width: min(100%, 680px);
      padding: clamp(20px, 4vw, 30px) clamp(16px, 4vw, 32px) clamp(24px, 4vw, 32px);
      border-radius: clamp(24px, 4vw, 36px);
      border: clamp(2px, .35vw, 5px) solid #e8fbff;
      background:
        radial-gradient(ellipse at 4% 133%, #75ddf8 0 27%, #ccedfd 27.2% 33%, transparent 33.2%),
        radial-gradient(ellipse at 99% 134%, #95f1e7 0 29%, #cff5fc 29.2% 35%, transparent 35.2%),
        radial-gradient(ellipse at 50% 20%, #e3effb, transparent 49%),
        #f5f8fd;
      box-shadow: inset 0 5px 10px #6ba8ff80, 0 23px 44px #1256d075;
      text-align: center;
    }
    .illustration {
      display: block;
      width: clamp(100px, 24vw, 144px);
      height: auto;
      margin: 0 auto 16px;
      border-radius: 50%;
      background: radial-gradient(circle at 43% 40%, #f6fcff, #c5e6ff 72%);
    }
    h1 { margin: 0; font-size: clamp(24px, 4.5vw, 38px); font-weight: 900; line-height: 1.16; }
    h1 strong { color: #0879ef; font-weight: inherit; }
    p { margin: 0; }
    #notice {
      margin-top: 14px;
      color: #5c6182;
      font-size: clamp(16px, 2.55vw, 21px);
      font-weight: 700;
      line-height: 1.35;
    }
    .guidance {
      display: flex;
      align-items: center;
      gap: clamp(10px, 2.5vw, 18px);
      margin-top: 20px;
      padding: 12px clamp(12px, 2.8vw, 20px);
      border: 3px solid #bddcfa;
      border-radius: 16px;
      background: #dbebfc;
      color: #06449e;
      text-align: left;
      font-size: clamp(15px, 2.25vw, 19px);
      font-weight: 650;
      line-height: 1.5;
    }
    .info-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: clamp(26px, 3.5vw, 34px);
      aspect-ratio: 1;
      border-radius: 50%;
      background: linear-gradient(#0967ee, #17b5fa);
      color: white;
      font-weight: 850;
    }
    .guidance p { border-left: 2px solid #a7cef7; padding-left: clamp(10px, 2.4vw, 18px); }
    #thanks {
      display: inline-flex;
      align-items: center;
      gap: .45em;
      margin-top: 20px;
      padding: .65em 2.05em;
      border: 3px solid #0b99ff;
      border-radius: 999px;
      background: linear-gradient(#29baf5, #0784f6 48%, #055eec);
      box-shadow: inset 0 3px 7px #b4efff98, 0 12px 20px #1165d94d;
      color: #fff;
      font-size: clamp(16px, 2.35vw, 20px);
      font-weight: 800;
    }
    #thanks span { font-size: 1.45em; line-height: 1; }
    .admin-link { display: block; width: fit-content; margin: 18px auto 0; color: #19528d; font-size: 14px; font-weight: 650; text-underline-offset: 3px; }
  </style>
</head>
<body>
  <section role="alertdialog" aria-modal="true" aria-labelledby="title" aria-describedby="notice guidance thanks">
    <img class="illustration" src="${illustrationPath}" alt="" width="240" height="240">
    <h1 id="title">Thông báo <strong>Update</strong> hệ thống !!</h1>
    <p id="notice">${MAINTENANCE_NOTICE}</p>
    <div class="guidance" id="guidance">
      <span class="info-icon" aria-hidden="true">i</span>
      <p>${MAINTENANCE_GUIDANCE}</p>
    </div>
    <p id="thanks">Cảm ơn anh/chị! <span aria-hidden="true">♡</span></p>
    <a class="admin-link" href="${SITE_MAINTENANCE_RECOVERY}">Đăng nhập quản trị</a>
  </section>
  <script>
    try {
      const key = "${BROWSER_USER_KEY}";
      const tab = JSON.parse(sessionStorage.getItem(key) || "null");
      if (!(${isOwner} && tab?.role === "Admin" && tab?.namecode === "${SITE_MAINTENANCE_OWNER}")) sessionStorage.setItem(key, "null");
      ${isOwner ? "" : "localStorage.removeItem(key);"}
    } catch {}
  </script>
</body>
</html>`;

export async function proxy(request: Request) {
  const { pathname } = new URL(request.url);
  const isRead = request.method === "GET" || request.method === "HEAD";
  if (
    pathname === SITE_MAINTENANCE_API ||
    (pathname === "/api/login" && request.method === "POST") ||
    (isRead && (pathname === illustrationPath || pathname === SITE_MAINTENANCE_RECOVERY))
  ) return;

  const isOwner = getAdminSessionUsername(request) === SITE_MAINTENANCE_OWNER;
  const noticeRequested = isRead && pathname === SITE_MAINTENANCE_NOTICE;
  if (isOwner && !noticeRequested) return;

  const isApi = /^\/api(?:\/|$)/.test(pathname);
  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    if (!(await getSiteMaintenance())) {
      if (noticeRequested) return new Response(null, { status: 307, headers: { Location: "/", "Cache-Control": "no-store" } });
      return;
    }
  } catch {
    const error = "Chưa kiểm tra được trạng thái hệ thống. Vui lòng tải lại sau.";
    return isApi
      ? Response.json({ error }, { status: 503, headers })
      : new Response(request.method === "HEAD" ? null : error, { status: 503, headers });
  }

  if (!isOwner) {
    for (const cookie of [ADMIN_SESSION_COOKIE, QLL_NOTICE_SESSION_COOKIE]) {
      headers.append("Set-Cookie", `${cookie}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
    }
  }

  if (isApi || !isRead) {
    return Response.json(
      { error: "Hệ thống đang cập nhật và đồng bộ dữ liệu." },
      { status: 503, headers },
    );
  }

  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(request.method === "HEAD" ? null : maintenanceNotice(isOwner), {
    status: 503,
    headers,
  });
}

export const config = {
  matcher: ["/((?!_next/static/).*)"],
};
