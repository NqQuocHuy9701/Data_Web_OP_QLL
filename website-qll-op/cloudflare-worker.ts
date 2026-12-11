import worker from "vinext/server/fetch-handler";
import { maintenanceNamespace, type MaintenanceNamespace } from "./app/api/_lib/site-maintenance";

type MaintenanceStorage = {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: boolean): Promise<void>;
};

export class SiteMaintenance {
  constructor(private readonly state: { storage: MaintenanceStorage }) {}

  async fetch(request: Request) {
    if (request.method === "GET") {
      return Response.json((await this.state.storage.get<boolean>("enabled")) ?? false);
    }
    if (request.method !== "PUT") return new Response(null, { status: 405 });
    const enabled: unknown = await request.json();
    if (typeof enabled !== "boolean") return new Response(null, { status: 400 });
    await this.state.storage.put("enabled", enabled);
    return Response.json(enabled);
  }
}

const workerWithMaintenance = {
  ...worker,
  fetch(request: Request, env: { SITE_MAINTENANCE: MaintenanceNamespace }, ctx: unknown) {
    if (!env.SITE_MAINTENANCE) return new Response("Thiếu cấu hình bảo trì.", { status: 503 });
    return maintenanceNamespace.run(env.SITE_MAINTENANCE, () => worker.fetch(request, env, ctx));
  },
};

export default workerWithMaintenance;
