import { NextResponse } from "next/server";
import { HttpError, body, rateLimit, requireMember, route } from "@/lib/api";
import {
  lookupMember,
  pendingStockistOrder,
  requestStockist,
  stockistOverview,
  validateCollection,
} from "@/lib/services/stockist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The member's stockist back office ({ account: null } if they have no
 * centre), or ?member=<username> to look up what a member can collect.
 */
export const GET = route(async (request) => {
  const me = await requireMember();
  const q = new URL(request.url).searchParams.get("member");
  if (q !== null) {
    await rateLimit(request, `stockist-lookup:${me.memberCode}`, 300, 3600);
    return NextResponse.json(await lookupMember(me.memberCode, q));
  }
  const overview = await stockistOverview(me.memberCode);
  return NextResponse.json({ ...(overview ?? { account: null }), pending: await pendingStockistOrder(me.memberCode) });
});

/**
 * { action: "collect", member, lines: [{ slug, qty }] } — products handed over
 * { action: "buy", level, center, city } — buy a plan, or renew the capital
 */
export const POST = route(async (request) => {
  const me = await requireMember();
  const b = await body<Record<string, unknown>>(request);
  switch (b.action) {
    case "collect": {
      await rateLimit(request, `stockist-collect:${me.memberCode}`, 200, 3600);
      if (!Array.isArray(b.lines)) throw new HttpError(422, "Indiquez les produits remis.");
      const lines = (b.lines as { slug?: unknown; qty?: unknown }[])
        .slice(0, 60)
        .map((l) => ({ slug: String(l.slug ?? ""), qty: Number(l.qty) }));
      return NextResponse.json(await validateCollection(me.memberCode, String(b.member ?? ""), lines), { status: 201 });
    }
    case "buy": {
      await rateLimit(request, `stockist-buy:${me.memberCode}`, 10, 3600);
      const order = await requestStockist(me.memberCode, {
        level: String(b.level ?? ""),
        center: String(b.center ?? ""),
        city: String(b.city ?? ""),
      });
      return NextResponse.json({ number: order.number, total: order.total }, { status: 201 });
    }
    default:
      throw new HttpError(422, "Action inconnue.");
  }
});
