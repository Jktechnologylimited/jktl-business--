import "server-only";
import { randomUUID } from "node:crypto";
import type { Query } from "@/lib/domains/model";

export async function saveClientLogo(q: Query, actor: string, logo: {bytes:Buffer;digest:string}) {
  const rows = await q(`WITH saved AS(
    INSERT INTO client_website_logos(id,created_by,digest,data)
    SELECT $1,$2,$3,decode($4,'base64') WHERE EXISTS(SELECT 1 FROM admin_users a WHERE a.id=$2 AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL)
    ON CONFLICT(created_by,digest) DO UPDATE SET digest=EXCLUDED.digest RETURNING id
  ),logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,'CLIENT_WEBSITE_LOGO_UPLOADED',jsonb_build_object('asset',id) FROM saved) SELECT id FROM saved`, [randomUUID(),actor,logo.digest,logo.bytes.toString("base64")]);
  if (!rows[0]) throw Error("Only the platform owner can upload client logos.");
  return String(rows[0].id);
}

/** Public immutable image bytes only: never expose uploader or client details. */
export async function readClientLogo(q: Query, id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return null;
  const row = (await q("SELECT encode(data,'base64') encoded FROM client_website_logos WHERE id=$1",[id]))[0];
  return row ? Uint8Array.from(Buffer.from(String(row.encoded),"base64")) : null;
}
