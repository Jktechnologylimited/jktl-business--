import { publicReviews } from "@/lib/reviews/public";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return Response.json(
      {
        reviews: await publicReviews(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { reviews: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
