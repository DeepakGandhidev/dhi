import { NextResponse } from "next/server";
import { HttpError, body, rateLimit, requireMember, route } from "@/lib/api";
import { getAutoShip, orderAutoShip, saveAutoShip } from "@/lib/services/autoship";
import { maintenanceStatus } from "@/lib/services/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const me = await requireMember();
  const [autoship, status] = await Promise.all([getAutoShip(me.memberCode), maintenanceStatus(me.memberCode)]);
  return NextResponse.json({ autoship, status });
});

/** { items: [{ product, qty }], address, city, notes?, paymentMethod } */
export const PUT = route(async (request) => {
  const me = await requireMember();
  await rateLimit(request, `autoship:${me.memberCode}`, 30, 3600);
  const b = await body<Record<string, unknown>>(request);
  const method = b.paymentMethod;
  if (method !== "mobile_money" && method !== "cash_on_delivery" && method !== "bank_transfer") {
    throw new HttpError(422, "Choisissez un mode de paiement.", { paymentMethod: "Mode de paiement requis." });
  }
  const items = Array.isArray(b.items)
    ? (b.items as { product?: unknown; qty?: unknown }[]).slice(0, 30).map((i) => ({ product: String(i.product ?? ""), qty: Number(i.qty) || 1 }))
    : [];
  const autoship = await saveAutoShip(me.memberCode, {
    items,
    shipping: { address: String(b.address ?? ""), city: String(b.city ?? ""), notes: b.notes ? String(b.notes) : undefined },
    paymentMethod: method,
  });
  return NextResponse.json({ autoship });
});

/** Places this month's Auto Ship order from the saved basket. */
export const POST = route(async (request) => {
  const me = await requireMember();
  await rateLimit(request, `autoship-order:${me.memberCode}`, 5, 3600);
  const order = await orderAutoShip(me.memberCode);
  return NextResponse.json({ order: { number: order.number, total: order.total, pvTotal: order.pvTotal } }, { status: 201 });
});
