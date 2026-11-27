import type { ClientSession } from "mongoose";
import { BonusEntry, Maintenance, PvEntry } from "../models";
import { formatFcfa } from "../plan";
import { notify } from "./notifications";
import { getRules } from "./rules";
import { approveBonus, reverseBonus } from "./wallet";

/**
 * Auto Ship maintenance. A member is "maintained" for a calendar month (UTC)
 * once their own product purchases in that month reach the Auto Ship minimum
 * (50 PV by default). Being maintained:
 *   - releases that month's generational purchase bonuses, which were held
 *     as pending until then;
 *   - opens a Fast Shop window (24 h by default) of extra discount.
 * A month that ends without maintenance loses its held purchase bonuses.
 */

export const monthKey = (d = new Date()) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

/** Own product PV in a month: purchases less refunds and cancellations. */
export async function monthlyProductPv(memberCode: string, month = monthKey(), session?: ClientSession) {
  const { start, end } = monthRange(month);
  const [row] = await PvEntry.aggregate([
    {
      $match: {
        member: memberCode,
        sourceType: "order",
        type: { $in: ["product_purchase", "refund", "cancellation"] },
        createdAt: { $gte: start, $lt: end },
      },
    },
    { $group: { _id: null, pv: { $sum: "$pv" } } },
  ]).session(session ?? null);
  return Math.max(0, (row?.pv as number) ?? 0);
}

export async function isMaintained(memberCode: string, month = monthKey(), session?: ClientSession) {
  return Boolean(await Maintenance.exists({ member: memberCode, month }).session(session ?? null));
}

/**
 * Records the month's maintenance the first time it is reached, then
 * releases the purchase bonuses held for it. Idempotent.
 */
export async function checkMaintenance(memberCode: string, session: ClientSession, now = new Date()) {
  const month = monthKey(now);
  if (await isMaintained(memberCode, month, session)) return null;
  const rules = await getRules(session);
  const pv = await monthlyProductPv(memberCode, month, session);
  if (pv < rules.autoship.minPv) return null;

  const fastShopUntil = new Date(now.getTime() + rules.fastShop.hours * 3600_000);
  const [row] = await Maintenance.create(
    [{ member: memberCode, month, pv, qualifiedAt: now, fastShopUntil }],
    { session }
  );

  const held = await BonusEntry.find({
    member: memberCode,
    type: "GENERATIONAL_PURCHASE",
    status: "pending",
    "details.month": month,
    "details.pendingReason": "autoship_inactive",
  })
    .select("_id amount")
    .session(session)
    .lean();
  let released = 0;
  for (const h of held) {
    if (await approveBonus(String(h._id), "system", session, "Auto Ship du mois atteint")) released += h.amount;
  }

  await notify(
    session,
    memberCode,
    "bonus_earned",
    "Auto Ship du mois validé",
    `${pv} PV ce mois-ci : votre bonus générationnel est actif${
      released > 0 ? ` et ${formatFcfa(released)} en attente sont crédités` : ""
    }.${rules.fastShop.extraBps > 0 ? ` Fast Shop ouvert pendant ${rules.fastShop.hours} h.` : ""}`,
    "/dashboard/autoship"
  );
  return row;
}

/**
 * Cancels purchase bonuses held for a month that has ended without the
 * earner's maintenance. Pass a member to sweep only theirs.
 */
export async function expireHeldPurchaseBonuses(now = new Date(), member?: string) {
  const current = monthKey(now);
  const stale = await BonusEntry.find({
    ...(member ? { member } : {}),
    type: "GENERATIONAL_PURCHASE",
    status: "pending",
    "details.pendingReason": "autoship_inactive",
    "details.month": { $lt: current },
  })
    .select("_id details")
    .lean();
  if (stale.length === 0) return 0;
  const { withTx } = await import("./tx");
  let n = 0;
  for (const s of stale) {
    const done = await withTx((session) =>
      reverseBonus(
        String(s._id),
        "system",
        session,
        `Auto Ship non atteint en ${(s.details as { month?: string }).month}`
      )
    );
    if (done) n++;
  }
  return n;
}

/** Fast Shop window currently open for a member, if any. */
export async function fastShopWindow(memberCode: string, now = new Date(), session?: ClientSession) {
  return Maintenance.findOne({ member: memberCode, fastShopUntil: { $gt: now } })
    .sort({ fastShopUntil: -1 })
    .session(session ?? null)
    .lean();
}

/** What the member's Auto Ship page shows. */
export async function maintenanceStatus(memberCode: string, now = new Date()) {
  const rules = await getRules();
  const month = monthKey(now);
  const [pv, row] = await Promise.all([
    monthlyProductPv(memberCode, month),
    Maintenance.findOne({ member: memberCode, month }).lean(),
  ]);
  return {
    month,
    pv,
    minPv: rules.autoship.minPv,
    maxPv: rules.autoship.maxPv,
    qualified: Boolean(row),
    qualifiedAt: row?.qualifiedAt ?? null,
    fastShopUntil: row?.fastShopUntil ?? null,
    fastShopOpen: Boolean(row && row.fastShopUntil > now),
    fastShopExtraBps: rules.fastShop.extraBps,
    fastShopHours: rules.fastShop.hours,
  };
}
