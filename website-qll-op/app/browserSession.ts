import { SITE_MAINTENANCE_OWNER } from "./siteMaintenance";

export const BROWSER_USER_KEY = "qll_logged_user";

export function readBrowserUser() {
  return sessionStorage.getItem(BROWSER_USER_KEY) ?? localStorage.getItem(BROWSER_USER_KEY);
}

export function saveBrowserUser(user: object, saveForNewTabs = true) {
  const value = JSON.stringify(user);
  sessionStorage.setItem(BROWSER_USER_KEY, value);
  if (isMaintenanceOwner(user)) {
    const shared = localStorage.getItem(BROWSER_USER_KEY);
    if (shared && isMaintenanceOwner(parseUser(shared))) localStorage.removeItem(BROWSER_USER_KEY);
  } else if (saveForNewTabs) {
    localStorage.setItem(BROWSER_USER_KEY, value);
  }
}

function parseUser(value: string): unknown {
  try { return JSON.parse(value); } catch { return null; }
}

function isMaintenanceOwner(user: unknown) {
  return Boolean(user && typeof user === "object" && "role" in user && user.role === "Admin"
    && "namecode" in user && user.namecode === SITE_MAINTENANCE_OWNER);
}

export function isMaintenanceOwnerTab() {
  return isMaintenanceOwner(parseUser(sessionStorage.getItem(BROWSER_USER_KEY) ?? "null"));
}

export function isRememberedMaintenanceOwner() {
  return isMaintenanceOwner(parseUser(readBrowserUser() ?? "null"));
}

export function clearBrowserUser() {
  const current = readBrowserUser();
  if (localStorage.getItem(BROWSER_USER_KEY) === current) localStorage.removeItem(BROWSER_USER_KEY);
  sessionStorage.setItem(BROWSER_USER_KEY, "null");
}
