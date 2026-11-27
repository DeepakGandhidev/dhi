import type { ClientSession } from "mongoose";
import { Member, Order, type MemberDoc, type OrderDoc } from "../models";
import { applyBps } from "../money";
import { PACKAGE_RANK, formatFcfa, type PackageId } from "../plan";
import { creditPv, runMatching } from "./binary";
import { nextOrderNumber } from "./counters";
import { notify } from "./notifications";
import { getRules, type Rules } from "./rules";
import { settleUpline } from "./settle";
import { BusinessError, withTx } from "./tx";
import { recordBonus } from "./wallet";

/**
 * Package upgrades. A member moves up to a bigger pack by paying the price
 * difference; once the office confirms the payment:
 *   - their pack changes, so every rate they earn from then on is the new one;
 *   - the PV difference is credited and climbs their placement tree like
 *     any other volume;
 *   - their sponsor earns the Upgrade Bonus: the new pack's upgrade rate on
 *     the PV difference.
 *       Booster (75 PV) → Premium (125 PV): 50 PV × 500 × 20% = 5 000 FCFA
 */

export function upgradeQuote(rules: Rules, from: PackageId, to: PackageId) {
  const a = rules.packages[from];
  const b = rules.packages[to];
  const pv = b.pv - a.pv;
  const price = b.amount - a.amount;
  return { from, to, pv, price, rateBps: b.upgradeBps, sponsorBonus: applyBps(pv * rules.pvValue, b.upgradeBps) };
}

/** The packs a member can move up to, with what each costs. */
export function upgradeOptions(rules: Rules, current: PackageId) {
  return (Object.keys(rules.packages) as PackageId[])
    .filter((id) => PACKAGE_RANK[id] > PACKAGE_RANK[current])
    .sort((x, y) => PACKAGE_RANK[x] - PACKAGE_RANK[y])
    .map((id) => upgradeQuote(rules, current, id));
}

/** Opens an upgrade order for the price difference, awaiting payment. */
export async function requestUpgrade(memberCode: string, to: PackageId) {
  return withTx(async (session) => {
    const rules = await getRules(session);
    const me = await Member.findOne({ memberCode }).session(session).lean<MemberDoc>();
    if (!me) throw new BusinessError("Membre introuvable.", 404);
    if (me.status !== "active") throw new BusinessError("Votre pack actuel doit d'abord être confirmé.", 409);
    if (!rules.packages[to]) throw new BusinessError("Pack inconnu.");
    const from = me.packageId as PackageId;
    if (PACKAGE_RANK[to] <= PACKAGE_RANK[from]) throw new BusinessError("Choisissez un pack supérieur au vôtre.");
    if (await Order.exists({ buyer: memberCode, kind: "upgrade", status: "pending" }).session(session)) {
      throw new BusinessError("Une demande de changement de pack attend déjà son paiement.", 409);
    }

    const q = upgradeQuote(rules, from, to);
    const [order] = await Order.create(
      [
        {
          number: await nextOrderNumber(session),
          kind: "upgrade",
          buyer: memberCode,
          packageId: to,
          fromPackage: from,
          items: [],
          subtotal: q.price,
          discount: 0,
          total: q.price,
          pvTotal: q.pv,
          paymentMethod: "mobile_money",
          history: [{ status: "pending", at: new Date(), by: memberCode }],
        },
      ],
      { session }
    );
    await notify(
      session,
      memberCode,
      "order_update",
      `Passage au pack ${rules.packages[to].name} demandé`,
      `Commande ${order.number} : ${formatFcfa(q.price)} à régler. Votre nouveau pack est activé dès réception du paiement.`,
      "/dashboard/profil"
    );
    return order.toObject() as OrderDoc;
  });
}

/** Applies a paid upgrade order. Called when the office confirms its payment. */
export async function applyUpgrade(order: OrderDoc, by: string, session: ClientSession) {
  const rules = await getRules(session);
  const to = order.packageId as PackageId;
  const from = order.fromPackage as PackageId;
  const member = await Member.findOneAndUpdate(
    { memberCode: order.buyer, packageId: from },
    { $set: { packageId: to } },
    { new: true, session }
  ).lean<MemberDoc>();
  if (!member) throw new BusinessError("Le pack de ce membre a changé depuis la demande.", 409);

  const q = upgradeQuote(rules, from, to);
  await creditPv(
    {
      member: member.memberCode,
      pv: q.pv,
      type: "package_upgrade",
      sourceType: "order",
      sourceId: String(order._id),
      key: `upgrade:${order._id}`,
      createdBy: by,
      note: `${rules.packages[from].name} → ${rules.packages[to].name}`,
    },
    session
  );

  if (member.sponsorCode && q.sponsorBonus > 0) {
    const sponsor = await Member.findOne({ memberCode: member.sponsorCode })
      .select("memberCode status")
      .session(session)
      .lean<Pick<MemberDoc, "memberCode" | "status">>();
    if (sponsor && sponsor.status !== "suspended") {
      const active = sponsor.status === "active";
      const entry = await recordBonus(
        {
          member: sponsor.memberCode,
          type: "UPGRADE",
          amount: q.sponsorBonus,
          pv: q.pv,
          rateBps: q.rateBps,
          status: active ? "approved" : "pending",
          sourceType: "order",
          sourceId: String(order._id),
          fromMember: member.memberCode,
          generation: 1,
          details: {
            order: order.number,
            fromPackage: from,
            toPackage: to,
            pvDifference: q.pv,
            pvValue: rules.pvValue,
            pendingReason: active ? null : "sponsor_inactive",
            rulesVersion: rules.version,
          },
          description: `Bonus upgrade : ${member.fullName} passe de ${rules.packages[from].name} à ${rules.packages[to].name} (${q.pv} PV de différence) à ${q.rateBps / 100} %`,
          key: `upgrade-bonus:${order._id}`,
        },
        session
      );
      if (entry) {
        await notify(
          session,
          sponsor.memberCode,
          "bonus_earned",
          "Bonus upgrade",
          `${member.fullName} est passé au pack ${rules.packages[to].name} : ${formatFcfa(q.sponsorBonus)}${active ? "" : " (en attente de l'activation de votre pack)"}.`,
          "/dashboard/bonus?tab=upgrade"
        );
      }
    }
  }

  // New rates apply to whatever is already waiting on the legs.
  await runMatching(member.memberCode, session, rules);
  await settleUpline(member, session);
  await notify(
    session,
    member.memberCode,
    "member_activated",
    `Pack ${rules.packages[to].name} activé`,
    `Paiement de ${formatFcfa(order.total)} confirmé. ${q.pv} PV crédités ; vos nouveaux taux s'appliquent dès maintenant.`,
    "/dashboard"
  );
  return member;
}
