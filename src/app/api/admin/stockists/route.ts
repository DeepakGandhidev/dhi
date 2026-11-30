import { NextResponse } from "next/server";
import { HttpError, body, requireAdmin, route } from "@/lib/api";
import { allocateStock, listStockists, openStockist, renewCapital, setStockistStatus, stockistOverview } from "@/lib/services/stockist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** All Stockist Centres and the latest collections; ?member= for one back office. */
export const GET = route(async (request) => {
  await requireAdmin();
  const member = new URL(request.url).searchParams.get("member");
  if (member) {
    const o = await stockistOverview(member.toUpperCase());
    if (!o) throw new HttpError(404, "Ce membre n'a pas de Centre Stockiste.");
    return NextResponse.json(o);
  }
  return NextResponse.json(await listStockists());
});

/**
 * { action: "open", member, capital, center, city? } — investment received outside the site
 * { action: "allocate", member, lines: [{ slug, qty }], note? } — products DHI hands to the centre
 * { action: "renew", member, capital }
 * { action: "suspend" | "activate", member }
 */
export const POST = route(async (request) => {
  const by = await requireAdmin();
  const b = await body<Record<string, unknown>>(request);
  const member = String(b.member ?? "").trim().toUpperCase();
  switch (b.action) {
    case "open":
      return NextResponse.json(
        await openStockist({ member, capital: Number(b.capital), center: String(b.center ?? ""), city: String(b.city ?? "") }, by),
        { status: 201 }
      );
    case "allocate": {
      const lines = Array.isArray(b.lines)
        ? (b.lines as { slug?: unknown; qty?: unknown }[]).slice(0, 80).map((l) => ({ slug: String(l.slug ?? ""), qty: Number(l.qty) }))
        : [];
      return NextResponse.json(await allocateStock(member, lines, String(b.note ?? ""), by), { status: 201 });
    }
    case "renew":
      return NextResponse.json(await renewCapital(member, Number(b.capital), by));
    case "suspend":
      return NextResponse.json(await setStockistStatus(member, "suspended"));
    case "activate":
      return NextResponse.json(await setStockistStatus(member, "active"));
    default:
      throw new HttpError(422, "Action inconnue.");
  }
});
