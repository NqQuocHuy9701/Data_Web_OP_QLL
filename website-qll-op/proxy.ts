// Set to false and redeploy after Vận hành announces that the site can reopen.
const maintenanceEnabled = true;
const illustrationPath = "/bitu/bitu-wink-still.webp";

const maintenanceNotice = `<!doctype html>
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
  </style>
</head>
<body>
  <section role="alertdialog" aria-modal="true" aria-labelledby="title" aria-describedby="notice guidance thanks">
    <img class="illustration" src="${illustrationPath}" alt="" width="240" height="240">
    <h1 id="title">Thông báo <strong>Update</strong> hệ thống !!</h1>
    <p id="notice">Hiện tại hệ thống đang được update dữ liệu từ DB</p>
    <div class="guidance" id="guidance">
      <span class="info-icon" aria-hidden="true">i</span>
      <p>Tạm thời anh/chị tạm ngưng sử dụng website đến khi có thông báo mới từ Vận hành ạ !</p>
    </div>
    <p id="thanks">Cảm ơn anh/chị! <span aria-hidden="true">♡</span></p>
  </section>
  <script>localStorage.removeItem("qll_logged_user");</script>
</body>
</html>`;

export function proxy(request: Request) {
  if (!maintenanceEnabled) return;

  const { pathname } = new URL(request.url);
  if (pathname === illustrationPath && (request.method === "GET" || request.method === "HEAD")) return;

  const isApi = /^\/api(?:\/|$)/.test(pathname);
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const cookie of [ADMIN_SESSION_COOKIE, QLL_NOTICE_SESSION_COOKIE]) {
    headers.append("Set-Cookie", `${cookie}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
  }

  if (isApi || (request.method !== "GET" && request.method !== "HEAD")) {
    return Response.json(
      { error: "Hệ thống đang cập nhật và đồng bộ dữ liệu." },
      { status: 503, headers },
    );
  }

  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(request.method === "HEAD" ? null : maintenanceNotice, {
    status: 503,
    headers,
  });
}
import { ADMIN_SESSION_COOKIE } from "./app/api/_lib/admin-session";
import { QLL_NOTICE_SESSION_COOKIE } from "./app/qllNotices";
