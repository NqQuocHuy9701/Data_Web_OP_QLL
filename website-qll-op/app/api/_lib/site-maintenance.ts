import { AsyncLocalStorage } from "node:async_hooks";
import { access, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface MaintenanceNamespace {
  getByName(name: string): { fetch(url: string, options?: RequestInit): Promise<Response> };
}

export const maintenanceNamespace = new AsyncLocalStorage<MaintenanceNamespace>();
const stateFile = () => join(process.cwd(), ".maintenance-enabled");

async function workerState(namespace: MaintenanceNamespace, enabled?: boolean) {
  const response = await namespace.getByName("site").fetch(
    "https://maintenance.internal/",
    enabled === undefined ? undefined : { method: "PUT", body: JSON.stringify(enabled) },
  );
  if (!response.ok) throw new Error("Maintenance state unavailable");
  const state: unknown = await response.json();
  if (typeof state !== "boolean") throw new Error("Invalid maintenance state");
  return state;
}

export async function getSiteMaintenance(): Promise<boolean> {
  const namespace = maintenanceNamespace.getStore();
  if (namespace) return workerState(namespace);
  try {
    await access(stateFile());
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function setSiteMaintenance(enabled: boolean) {
  const namespace = maintenanceNamespace.getStore();
  if (namespace) return workerState(namespace, enabled);
  if (enabled) await writeFile(stateFile(), "");
  else await rm(stateFile(), { force: true });
  return enabled;
}
