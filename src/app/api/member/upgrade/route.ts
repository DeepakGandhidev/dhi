import { NextResponse } from "next/server";
import { HttpError, body, rateLimit, requireMember, route } from "@/lib/api";
import { PACKAGE_IDS } from "@/lib/models";
import type { PackageId } from "@/lib/plan";
import { requestUpgrade } from "@/lib/services/upgrade";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** { to: PackageId } — opens an upgrade order for the price difference. */
export const POST = route(async (request) => {
  const me = await requireMember();
  await rateLimit(request, `upgrade:${me.memberCode}`, 10, 3600);
  const b = await body<{ to?: unknown }>(request);
  const to = String(b.to ?? "");
  if (!(PACKAGE_IDS as readonly string[]).includes(to)) throw new HttpError(422, "Pack inconnu.");
  const order = await requestUpgrade(me.memberCode, to as PackageId);
  return NextResponse.json({ order: { number: order.number, total: order.total, pvTotal: order.pvTotal } }, { status: 201 });
});
