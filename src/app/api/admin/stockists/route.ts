import { NextResponse } from "next/server";
import { HttpError, body, requireAdmin, route } from "@/lib/api";
import {
  confirmDestock,
  listStockists,
  openStockist,
  recordDelivery,
  rejectDestock,
  renewCapital,
  stockistOverview,
} from "@/lib/services/stockist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** All stockist accounts and the destocking waiting for confirmation; ?member= for one back office. */
export const GET = route(async (request) => {
  await requireAdmin();
  const member = new URL(request.url).searchParams.get("member");
  if (member) {
    const o = await stockistOverview(member.toUpperCase());
    if (!o) throw new HttpError(404, "Ce membre n'a pas de compte stockiste.");
    return NextResponse.json(o);
  }
  return NextResponse.json(await listStockists());
});

/**
 * { action: "open", member, capital }
 * { action: "deliver", member, lines: [{ slug, qty }], note? }
 * { action: "renew", member, capital }
 * { action: "confirm", id } | { action: "reject", id, note? }
 */
export const POST = route(async (request) => {
  const by = await requireAdmin();
  const b = await body<Record<string, unknown>>(request);
  const member = String(b.member ?? "").trim().toUpperCase();
  switch (b.action) {
    case "open":
      return NextResponse.json(await openStockist({ member, capital: Number(b.capital) }, by), { status: 201 });
    case "deliver": {
      const lines = Array.isArray(b.lines)
        ? (b.lines as { slug?: unknown; qty?: unknown }[]).slice(0, 60).map((l) => ({ slug: String(l.slug ?? ""), qty: Number(l.qty) }))
        : [];
      return NextResponse.json(await recordDelivery(member, lines, String(b.note ?? ""), by), { status: 201 });
    }
    case "renew":
      return NextResponse.json(await renewCapital(member, Number(b.capital), by));
    case "confirm":
      return NextResponse.json(await confirmDestock(String(b.id), by));
    case "reject":
      return NextResponse.json(await rejectDestock(String(b.id), by, String(b.note ?? "")));
    default:
      throw new HttpError(422, "Action inconnue.");
  }
});
