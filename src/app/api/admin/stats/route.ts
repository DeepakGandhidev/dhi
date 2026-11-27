import { NextResponse } from "next/server";
import { requireAdmin, route } from "@/lib/api";
import { adminStats } from "@/lib/services/admin";
import { expireHeldPurchaseBonuses } from "@/lib/services/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireAdmin();
  // Purchase bonuses held for a month that ended without the earner's Auto Ship.
  await expireHeldPurchaseBonuses().catch((err) => console.error("[admin] expiry", err));
  return NextResponse.json(await adminStats());
});
