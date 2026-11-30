import { NextResponse } from "next/server";
import { HttpError, body, rateLimit, requireMember, route } from "@/lib/api";
import { recordDestock, stockistOverview } from "@/lib/services/stockist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The member's stockist back office, or { account: null } if they are not one. */
export const GET = route(async () => {
  const me = await requireMember();
  return NextResponse.json((await stockistOverview(me.memberCode)) ?? { account: null });
});

/** { lines: [{ slug, qty }], note? } — products that left the member's stock. */
export const POST = route(async (request) => {
  const me = await requireMember();
  await rateLimit(request, `destock:${me.memberCode}`, 60, 3600);
  const b = await body<{ lines?: unknown; note?: unknown }>(request);
  if (!Array.isArray(b.lines)) throw new HttpError(422, "Ajoutez au moins un produit.");
  const lines = (b.lines as { slug?: unknown; qty?: unknown }[])
    .slice(0, 40)
    .map((l) => ({ slug: String(l.slug ?? ""), qty: Number(l.qty) }));
  const res = await recordDestock(me.memberCode, lines, String(b.note ?? ""));
  return NextResponse.json(res, { status: 201 });
});
