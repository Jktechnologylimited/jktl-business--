import { flushProgrammePush } from "./push";
import "server-only";
import { query } from "@/lib/custom/service";
import {
  deliverComposedNotice,
  recoverComposedSubmissions,
} from "@/lib/mail/composed-delivery";
import { sendAdminComposedEmail, sendPartnerNoticeEmail } from "@/lib/email";
export async function flushProgramNotices(
  options: { composedId?: string; limit?: number; holidayOnly?: boolean; budgetMs?: number } = {},
) {
  const started=Date.now();
  const budgetMs=options.budgetMs ?? 30000;
  const composedId = options.composedId || null;
  const limit = options.limit ?? 20;
  if (
    (composedId && !/^[a-f0-9-]{36}$/i.test(composedId)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50 || !Number.isFinite(budgetMs) || budgetMs<0 || (options.holidayOnly && composedId)
  )
    throw Error("Invalid notification batch.");
  const push = options.holidayOnly ? {configured:true,delivered:0,failed:0} : await flushProgrammePush().catch(() => ({
    configured: true,
    delivered: 0,
    failed: 1,
  }));
  if (!process.env.RESEND_API_KEY)
    return {
      configured: push.configured,
      delivered: 0,
      failed: push.failed,
      push,
    };
  await recoverComposedSubmissions(query);
  const holidayDelivery=options.holidayOnly?await import("@/lib/holidays/delivery"):null;
  if(holidayDelivery) await holidayDelivery.recoverHolidaySubmissions(query);
  const rows = await query(
    `WITH picked AS(SELECT id FROM distribution_program_notices WHERE ($1::uuid IS NULL OR composed_id=$1) AND ($3::boolean AND holiday_campaign_id IS NOT NULL OR NOT $3::boolean AND holiday_campaign_id IS NULL) AND delivered_at IS NULL AND suppressed_at IS NULL AND attempts<10 AND((composed_id IS NULL AND holiday_campaign_id IS NULL) OR send_state='QUEUED') AND(lease_until IS NULL OR lease_until<now()) ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED) UPDATE distribution_program_notices n SET lease_until=now()+interval '5 minutes',attempts=attempts+1 FROM picked WHERE n.id=picked.id RETURNING n.*`,
    [composedId, limit,Boolean(options.holidayOnly)],
  );
  let delivered = 0,
    failed = 0;
  for (const n of rows) {
    if(options.holidayOnly && Date.now()-started>=Math.max(0,budgetMs-750)) {
      await query("UPDATE distribution_program_notices SET lease_until=NULL,attempts=GREATEST(0,attempts-1) WHERE id=$1 AND send_state='QUEUED'",[n.id]);
      continue;
    }
    try {
      if(n.holiday_campaign_id && holidayDelivery) {
        const r=await holidayDelivery.deliverHolidayNotice(query,n,sendAdminComposedEmail);
        if(r.accepted) delivered++;
        if(r.failed) failed++;
        continue;
      }
      if (n.composed_id) {
        const r = await deliverComposedNotice(query, n, sendAdminComposedEmail);
        if (r.accepted) delivered++;
        if (r.failed) failed++;
        continue;
      }
      const recipients = n.recipient_email
        ? [{ email: n.recipient_email }]
        : n.audience === "STAFF"
          ? await query(
              "SELECT email FROM admin_users WHERE disabled_at IS NULL AND role IN('owner','affiliate_manager')",
            )
          : await query("SELECT email FROM affiliates WHERE id=$1", [
              n.affiliate_id,
            ]);
      const results = await Promise.all(
        recipients.map((a) =>
          sendPartnerNoticeEmail({
            to: String(a.email || ""),
            subject: String(n.subject),
            detail: String(n.detail),
            path: String(n.path),
            category: [
              "marketing",
              "security",
              "affiliate",
              "internal",
            ].includes(String(n.category))
              ? (n.category as
                  "marketing" | "security" | "affiliate" | "internal")
              : "partner",
            key: "distribution-notice-" + n.id + "-" + String(a.email),
          }),
        ),
      );
      if (
        n.category === "marketing" &&
        results.length > 0 &&
        results.every(
          (r) =>
            !r.ok && r.error === "Marketing preferences prevent this send.",
        )
      ) {
        await query(
          "UPDATE distribution_program_notices SET suppressed_at=now(),lease_until=NULL WHERE id=$1",
          [n.id],
        );
        continue;
      }
      if (recipients.length > 0 && results.every((r) => r.ok)) {
        await query(
          "UPDATE distribution_program_notices SET delivered_at=now(),lease_until=NULL WHERE id=$1",
          [n.id],
        );
        delivered++;
      } else failed++;
    } catch {
      failed++;
    }
  }
  return { configured: true, delivered, failed: failed + push.failed, push };
}
