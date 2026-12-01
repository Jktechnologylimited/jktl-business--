import "server-only";
import { getSql } from "@/lib/db/client";
import { isSeasonalMode, type AppearanceSettings } from "./seasonal-appearance";

export function appearanceRecord(row: Record<string, unknown> | undefined): AppearanceSettings {
  if (!row || !isSeasonalMode(row.main_mode) || !isSeasonalMode(row.business_mode)) {
    throw Error("Seasonal appearance settings are unavailable.");
  }
  return {
    mainMode: row.main_mode,
    businessMode: row.business_mode,
    revision: Number(row.revision),
    previewAt: new Date().toISOString(),
  };
}

export async function getAppearanceSettings(): Promise<AppearanceSettings> {
  const rows = await getSql().query("SELECT main_mode,business_mode,revision FROM platform_appearance WHERE id=true");
  return appearanceRecord(rows[0]);
}
