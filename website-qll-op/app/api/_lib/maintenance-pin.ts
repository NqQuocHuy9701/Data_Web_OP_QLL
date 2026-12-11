import bcrypt from "bcryptjs";

export async function verifyMaintenancePin(pin: string): Promise<boolean | null> {
  const encodedHash = process.env.SITE_MAINTENANCE_PIN_HASH ?? "";
  const hash = Buffer.from(encodedHash, "base64").toString("ascii");
  if (!/^\$2[aby]\$(?:10|11|12)\$[./A-Za-z0-9]{53}$/.test(hash)) return null;
  return bcrypt.compare(pin, hash);
}
