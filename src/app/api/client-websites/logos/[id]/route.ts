import { query } from "@/lib/custom/service";
import { readClientLogo } from "@/lib/client-websites/logo-store";
export const runtime = "nodejs";
export async function GET(_request: Request, {params}: {params:Promise<{id:string}>}) {
  try {
    const bytes = await readClientLogo(query,(await params).id);
    if (!bytes) return new Response("Logo not found",{status:404,headers:{"Cache-Control":"no-store"}});
    return new Response(bytes, {headers:{
      "Content-Type":"image/png",
      "Content-Length":String(bytes.length),
      "Content-Disposition":"inline; filename=client-logo.png",
      "Cache-Control":"public,max-age=31536000,s-maxage=31536000,immutable",
      "X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"default-src 'none'; sandbox",
    }});
  } catch {
    return new Response("Logo is temporarily unavailable",{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
