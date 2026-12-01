export type Season = "off" | "christmas" | "easter";
export type SeasonalMode = Season | "auto";
export type PublicAppearance = { main: Season; business: Season };
export type AppearanceSettings = {
  mainMode: SeasonalMode;
  businessMode: SeasonalMode;
  revision: number;
  previewAt: string;
};

export const SEASONAL_MODES: readonly SeasonalMode[] = ["auto", "christmas", "easter", "off"];
export const EMPTY_APPEARANCE: PublicAppearance = { main: "off", business: "off" };

export function isSeasonalMode(value: unknown): value is SeasonalMode {
  return typeof value === "string" && SEASONAL_MODES.includes(value as SeasonalMode);
}

/** Gregorian Easter Sunday, represented as a UTC calendar date. */
function easterSunday(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

export function resolveSeason(mode: SeasonalMode, now = new Date()): Season {
  if (mode !== "auto") return mode;
  if (!Number.isFinite(now.getTime())) return "off";
  // Nigeria observes WAT (UTC+1) throughout the year.
  const wat = new Date(now.getTime() + 3600000);
  const year = wat.getUTCFullYear(), month = wat.getUTCMonth(), day = wat.getUTCDate();
  if (month === 11) return "christmas";
  const today = Date.UTC(year, month, day), easter = easterSunday(year);
  return today >= easter - 7 * 86400000 && today <= easter + 86400000 ? "easter" : "off";
}

export function publicAppearance(settings: Pick<AppearanceSettings, "mainMode" | "businessMode">, now = new Date()): PublicAppearance {
  return { main: resolveSeason(settings.mainMode, now), business: resolveSeason(settings.businessMode, now) };
}

/** Only display values cross the public API boundary; unknown input fails closed. */
export function parsePublicAppearance(value: unknown): PublicAppearance {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const season = (item: unknown): Season => item === "christmas" || item === "easter" ? item : "off";
  return { main: season(record.main), business: season(record.business) };
}
