"use server";
import { revalidatePath } from "next/cache";
import { requireAdminCapability } from "@/lib/admin-session";
import { getSql } from "@/lib/db/client";
import { appearanceRecord } from "@/lib/seasonal-appearance-store";
import { isSeasonalMode } from "@/lib/seasonal-appearance";

export async function saveSeasonalAppearanceAction(input: {
  mainMode: string; businessMode: string; revision: number;
}) {
  try {
    const admin = await requireAdminCapability("manage_features");
    if (!input || !isSeasonalMode(input.mainMode) || !isSeasonalMode(input.businessMode)) throw Error("Choose a valid decoration for each site.");
    if (!Number.isSafeInteger(input.revision) || input.revision < 1) throw Error("Reload appearance settings before saving.");
    const rows = await getSql().query(
      `WITH changed AS (
        UPDATE platform_appearance SET main_mode=$1,business_mode=$2,revision=revision+1,updated_by=$4,updated_at=now()
        WHERE id=true AND revision=$3 RETURNING main_mode,business_mode,revision
      ), logged AS (
        INSERT INTO distribution_audit(actor_id,event,detail)
        SELECT $4,'PLATFORM_APPEARANCE_CHANGED',jsonb_build_object('main',main_mode,'business',business_mode,'revision',revision)
        FROM changed RETURNING id
      ) SELECT * FROM changed`,
      [input.mainMode, input.businessMode, input.revision, admin.id],
    );
    if (!rows.length) throw Error("Reload appearance settings; another team member changed them.");
    revalidatePath("/api/public/features");
    return { ok: true as const, settings: appearanceRecord(rows[0]) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error && /^(Choose |Reload )/.test(error.message)
      ? error.message : "Could not save appearance. Check your team access and try again." };
  }
}
