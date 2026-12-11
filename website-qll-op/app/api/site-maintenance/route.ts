import { getAdminSessionUsername } from "../_lib/admin-session";
import { getSiteMaintenance, setSiteMaintenance } from "../_lib/site-maintenance";
import { isSameOrigin } from "../_lib/same-origin";
import { verifyMaintenancePin } from "../_lib/maintenance-pin";
import { SITE_MAINTENANCE_OWNER } from "../../siteMaintenance";

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    const enabled = await getSiteMaintenance();
    const canManage = getAdminSessionUsername(request) === SITE_MAINTENANCE_OWNER;
    return json({ enabled, canManage });
  } catch {
    return json({ error: "Không đọc được trạng thái bảo trì." }, 503);
  }
}

export async function PATCH(request: Request) {
  const username = getAdminSessionUsername(request);
  if (!username) return json({ error: "Phiên Admin không còn hiệu lực." }, 401);
  if (username !== SITE_MAINTENANCE_OWNER) return json({ error: "Bạn không có quyền đóng hoặc mở web." }, 403);
  if (!isSameOrigin(request)) {
    return json({ error: "Nguồn yêu cầu không hợp lệ." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("enabled" in body) || typeof body.enabled !== "boolean") {
    return json({ error: "Trạng thái bảo trì không hợp lệ." }, 400);
  }
  try {
    const pin = "pin" in body ? body.pin : null;
    if (typeof pin !== "string" || pin.length === 0 || new TextEncoder().encode(pin).length > 72) {
      return json({ error: "Vui lòng nhập mã xác thực bảo trì." }, 400);
    }
    const verified = await verifyMaintenancePin(pin);
    if (verified === null) {
      return json({ code: "PIN_UNCONFIGURED", error: "Máy chủ chưa cấu hình mã xác thực bảo trì." }, 503);
    }
    if (!verified) return json({ error: "Mã xác thực bảo trì không đúng." }, 403);
    return json({ enabled: await setSiteMaintenance(body.enabled) });
  } catch {
    return json({ error: "Chưa xác nhận được trạng thái mới. Hãy tải lại để kiểm tra." }, 503);
  }
}
