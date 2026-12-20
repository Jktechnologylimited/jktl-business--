"use server";
import { requireSession } from "@/lib/session";
import { query } from "@/lib/custom/service";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
export async function saveMyMailPreferencesAction(f: FormData) {
  const s = await requireSession();
  const opted = f.get("marketing") === "on";
  const seasonal = f.get("seasonal") === "on";
  const row = (
    await query("SELECT email FROM users WHERE id=$1", [s.userId])
  )[0];
  if (!row) throw Error("Sign in required");
  await query(
    `INSERT INTO email_preferences(email,marketing_opt_in,seasonal_opt_in,seasonal_consent_at,marketing_suppressed,consent_version)
    VALUES(lower($1),$2,$3,CASE WHEN $3 THEN now() ELSE NULL END,NOT($2 OR $3),'email-preferences-seasonal-2026') ON CONFLICT(email) DO UPDATE SET
    marketing_opt_in=excluded.marketing_opt_in,seasonal_opt_in=excluded.seasonal_opt_in,
    seasonal_consent_at=CASE WHEN excluded.seasonal_opt_in AND NOT email_preferences.seasonal_opt_in THEN now() WHEN NOT excluded.seasonal_opt_in THEN NULL ELSE email_preferences.seasonal_consent_at END,
    marketing_suppressed=excluded.marketing_suppressed,consent_version=excluded.consent_version,updated_at=now()`,
    [row.email, opted,seasonal],
  );
  revalidatePath("/business/email-preferences");
}
export async function unsubscribeMailAction(f: FormData) {
  const token = String(f.get("token") || "");
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw Error("Invalid preference link");
  await query(
    "UPDATE email_preferences SET marketing_opt_in=false,seasonal_opt_in=false,seasonal_consent_at=NULL,marketing_suppressed=true,updated_at=now() WHERE preference_token=$1",
    [token],
  );
  redirect("/email-preferences?done=1");
}
