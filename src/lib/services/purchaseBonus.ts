import type { ClientSession } from "mongoose";
import { BonusEntry, Member, type MemberDoc, type OrderDoc } from "../models";
import { applyBps, assertFcfa } from "../money";
import { formatFcfa, type PackageId } from "../plan";
import { isMaintained, monthKey } from "./maintenance";
import { notify } from "./notifications";
import { getRules } from "./rules";
import { recordBonus, reverseBonus } from "./wallet";

/** The PV value of a purchase in FCFA; PV comes in halves, so this stays whole. */
export function purchaseValue(pv: number, pvValue: number) {
  return assertFcfa(pv * pvValue);
}

/** Generational purchase bonus on one purchase for one upline. */
export function purchaseBonus(pv: number, pvValue: number, rateBps: number) {
  return applyBps(purchaseValue(pv, pvValue), rateBps);
}

/**
 * Generational purchase bonus: when a member's product order is paid, the
 * people above them in the sponsorship line earn a share of its PV value —
 * G1 is the buyer's sponsor, G2 the sponsor's sponsor, up to G10. Each upline
 * is paid at their own pack's rate for that generation.
 *
 * Only members whose Auto Ship maintenance is met this month are paid. For
 * anyone else the bonus is held as pending, released if they reach their
 * maintenance before the month ends, and cancelled if they do not.
 *   Infinity G1, buyer's order of 60 PV: 60 × 500 × 4% = 1 200 FCFA
 */
export async function payPurchaseBonuses(order: OrderDoc, session: ClientSession, now = new Date()) {
  if (!order.buyer || order.kind !== "marketplace" || !(order.pvTotal > 0)) return [];
  const rules = await getRules(session);
  const deepest = Math.max(...Object.values(rules.packages).map((p) => p.purchaseGenerationBps.length));
  const month = monthKey(now);
  const seen = new Set([order.buyer]);
  let below = order.buyer;
  const paid = [];

  for (let generation = 1; generation <= deepest; generation++) {
    const link = await Member.findOne({ memberCode: below })
      .select("sponsorCode")
      .session(session)
      .lean<Pick<MemberDoc, "sponsorCode">>();
    const code = link?.sponsorCode;
    if (!code || seen.has(code)) break;
    seen.add(code);
    below = code;

    const upline = await Member.findOne({ memberCode: code })
      .select("memberCode packageId status")
      .session(session)
      .lean<Pick<MemberDoc, "memberCode" | "packageId" | "status">>();
    if (!upline) break;
    if (upline.status === "suspended") continue;

    const rateBps = rules.packages[upline.packageId as PackageId].purchaseGenerationBps[generation - 1] ?? 0;
    if (rateBps === 0) continue;
    const amount = purchaseBonus(order.pvTotal, rules.pvValue, rateBps);
    if (amount === 0) continue;
    const maintained = upline.status === "active" && (await isMaintained(upline.memberCode, month, session));

    const entry = await recordBonus(
      {
        member: upline.memberCode,
        type: "GENERATIONAL_PURCHASE",
        amount,
        pv: order.pvTotal,
        rateBps,
        status: maintained ? "approved" : "pending",
        sourceType: "order",
        sourceId: String(order._id),
        fromMember: order.buyer,
        generation,
        details: {
          order: order.number,
          generation,
          orderPv: order.pvTotal,
          pvValue: rules.pvValue,
          earnerPackage: upline.packageId,
          month,
          pendingReason: maintained ? null : "autoship_inactive",
          rulesVersion: rules.version,
        },
        description: `Bonus générationnel G${generation} : achat ${order.number} de ${order.buyer} (${order.pvTotal} PV) à ${rateBps / 100} %`,
        key: `purchase:${order._id}:${generation}`,
      },
      session
    );
    if (entry) {
      paid.push(entry);
      await notify(
        session,
        upline.memberCode,
        "bonus_earned",
        `Bonus générationnel (G${generation})`,
        maintained
          ? `Achat de ${order.pvTotal} PV dans votre réseau : ${formatFcfa(amount)} crédités.`
          : `Achat de ${order.pvTotal} PV dans votre réseau : ${formatFcfa(amount)} en attente. Validez votre Auto Ship ce mois-ci pour les recevoir.`,
        "/dashboard/autoship"
      );
    }
  }
  return paid;
}

/** Takes back every purchase bonus paid on an order that was refunded or cancelled. */
export async function reversePurchaseBonuses(order: OrderDoc, by: string, session: ClientSession, note: string) {
  const entries = await BonusEntry.find({
    type: "GENERATIONAL_PURCHASE",
    sourceType: "order",
    sourceId: String(order._id),
    status: { $in: ["pending", "approved"] },
  })
    .select("_id")
    .session(session)
    .lean();
  for (const e of entries) await reverseBonus(String(e._id), by, session, note);
  return entries.length;
}
