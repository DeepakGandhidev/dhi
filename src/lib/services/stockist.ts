import { isValidObjectId, type ClientSession } from "mongoose";
import { Member, Product, Stockist, StockMovement, type StockistLine, type StockMovementDoc } from "../models";
import { STOCKIST_BY_ID, STOCKIST_LEVELS, formatFcfa, type StockistLevelId } from "../plan";
import { applyBps, toBps } from "../money";
import { notify } from "./notifications";
import { BusinessError, withTx } from "./tx";
import { approveBonus, recordBonus, reverseBonus } from "./wallet";

/**
 * The stockist back office.
 *
 *   Investment → Stockist account → Product destocking → Back office → Bonus
 *
 * The office opens the account and records each delivery of products. The
 * stockist records what they destock, from what they hold; each destocking
 * earns the level's rate on its value, pending until the office confirms it.
 * Destocking counts against the renewal threshold (capital × multiple) since
 * the last renewal; past it, the capital has to be renewed.
 */

/** Level for an investment amount: the highest level it reaches. */
export function levelFor(capital: number): StockistLevelId | null {
  let found: StockistLevelId | null = null;
  for (const l of STOCKIST_LEVELS) if (capital >= l.investment) found = l.id;
  return found;
}

type Holding = { slug: string; name: string; qty: number; unitPrice: number };

/** Products on hand: deliveries minus destocking that was not rejected. */
async function holdings(member: string, session?: ClientSession): Promise<Holding[]> {
  const moves = await StockMovement.find({ member, status: { $ne: "rejected" } })
    .session(session ?? null)
    .lean<StockMovementDoc[]>();
  const map = new Map<string, Holding>();
  for (const m of moves) {
    for (const l of m.lines) {
      const h = map.get(l.slug) ?? { slug: l.slug, name: l.name, qty: 0, unitPrice: l.unitPrice };
      h.qty += m.kind === "delivery" ? l.qty : -l.qty;
      if (m.kind === "delivery") h.unitPrice = l.unitPrice;
      map.set(l.slug, h);
    }
  }
  return [...map.values()].filter((h) => h.qty > 0).sort((a, b) => a.name.localeCompare(b.name));
}

/** Value destocked since the last renewal (pending and confirmed). */
async function cycleDestocked(member: string, since: Date, session?: ClientSession) {
  const rows = await StockMovement.aggregate<{ v: number }>([
    { $match: { member, kind: "destock", status: { $in: ["pending", "confirmed"] }, createdAt: { $gte: since } } },
    { $group: { _id: null, v: { $sum: "$value" } } },
  ]).session(session ?? null);
  return rows[0]?.v ?? 0;
}

function ceiling(level: StockistLevelId, capital: number) {
  const r = STOCKIST_BY_ID[level].renewal;
  return r === null ? null : Math.round(capital * r);
}

/** Everything the stockist's back office shows. */
export async function stockistOverview(member: string) {
  const acc = await Stockist.findOne({ member }).lean();
  if (!acc) return null;
  const level = STOCKIST_BY_ID[acc.level];
  const [stock, destocked, movements, totals] = await Promise.all([
    holdings(member),
    cycleDestocked(member, acc.cycleStart),
    StockMovement.find({ member }).sort({ createdAt: -1 }).limit(30).lean(),
    StockMovement.aggregate<{ _id: { kind: string; status: string }; v: number }>([
      { $match: { member } },
      { $group: { _id: { kind: "$kind", status: "$status" }, v: { $sum: "$value" } } },
    ]),
  ]);
  const sum = (kind: string, status: string) => totals.find((t) => t._id.kind === kind && t._id.status === status)?.v ?? 0;
  const limit = ceiling(acc.level, acc.capital);
  const rateBps = toBps(level.rate);
  return {
    account: { ...acc, _id: String(acc._id) },
    level,
    rateBps,
    stock,
    stockValue: stock.reduce((n, h) => n + h.qty * h.unitPrice, 0),
    cycle: { destocked, limit, remaining: limit === null ? null : Math.max(0, limit - destocked) },
    delivered: sum("delivery", "recorded"),
    destockConfirmed: sum("destock", "confirmed"),
    destockPending: sum("destock", "pending"),
    bonusConfirmed: applyBps(sum("destock", "confirmed"), rateBps),
    bonusPending: applyBps(sum("destock", "pending"), rateBps),
    movements: movements.map((m) => ({ ...m, _id: String(m._id), createdAt: new Date(m.createdAt).toISOString() })),
  };
}

/* ---- Office actions ---------------------------------------------------- */

export async function openStockist(input: { member: string; capital: number; level?: StockistLevelId }, by: string) {
  const member = await Member.findOne({ memberCode: input.member }).select("memberCode").lean();
  if (!member) throw new BusinessError("Aucun membre avec ce code.", 404);
  if (!Number.isInteger(input.capital) || input.capital <= 0) throw new BusinessError("Montant investi invalide.");
  const level = input.level ?? levelFor(input.capital);
  if (!level) throw new BusinessError(`L'investissement minimum est de ${formatFcfa(STOCKIST_LEVELS[0].investment)}.`);
  if (await Stockist.exists({ member: input.member })) throw new BusinessError("Ce membre a déjà un compte stockiste.", 409);
  const acc = await Stockist.create({ member: input.member, level, capital: input.capital, cycleStart: new Date(), createdBy: by });
  return acc.toObject();
}

/** Products the office hands to the stockist, at the current catalogue price. */
async function priceLines(lines: { slug: string; qty: number }[], session?: ClientSession): Promise<StockistLine[]> {
  const clean = lines.filter((l) => l.slug && Number.isInteger(l.qty) && l.qty > 0);
  if (clean.length === 0) throw new BusinessError("Ajoutez au moins un produit avec une quantité.");
  const products = await Product.find({ slug: { $in: clean.map((l) => l.slug) } })
    .select("slug name price")
    .session(session ?? null)
    .lean<{ slug: string; name: string; price: number }[]>();
  return clean.map((l) => {
    const p = products.find((x) => x.slug === l.slug);
    if (!p) throw new BusinessError(`Produit inconnu : ${l.slug}`);
    return { slug: p.slug, name: p.name, qty: l.qty, unitPrice: p.price };
  });
}

const valueOf = (lines: StockistLine[]) => lines.reduce((n, l) => n + l.qty * l.unitPrice, 0);

export async function recordDelivery(member: string, lines: { slug: string; qty: number }[], note: string, by: string) {
  if (!(await Stockist.exists({ member }))) throw new BusinessError("Ce membre n'a pas de compte stockiste.", 404);
  const priced = await priceLines(lines);
  const m = await StockMovement.create({ member, kind: "delivery", lines: priced, value: valueOf(priced), note: note.slice(0, 300), status: "recorded", createdBy: by });
  return m.toObject();
}

export async function renewCapital(member: string, capital: number, by: string) {
  if (!Number.isInteger(capital) || capital <= 0) throw new BusinessError("Montant investi invalide.");
  const level = levelFor(capital);
  if (!level) throw new BusinessError(`L'investissement minimum est de ${formatFcfa(STOCKIST_LEVELS[0].investment)}.`);
  const acc = await Stockist.findOneAndUpdate(
    { member },
    { $set: { capital, level, cycleStart: new Date(), createdBy: by }, $inc: { renewals: 1 } },
    { new: true }
  ).lean();
  if (!acc) throw new BusinessError("Ce membre n'a pas de compte stockiste.", 404);
  return acc;
}

/** The office confirms a destocking: the pending bonus becomes payable. */
export async function confirmDestock(id: string, by: string) {
  if (!isValidObjectId(id)) throw new BusinessError("Déstockage introuvable.", 404);
  return withTx(async (session) => {
    const m = await StockMovement.findOneAndUpdate({ _id: id, kind: "destock", status: "pending" }, { $set: { status: "confirmed" } }, { new: true, session });
    if (!m) throw new BusinessError("Ce déstockage n'est plus en attente.", 409);
    if (m.bonusId) await approveBonus(m.bonusId, by, session, "Déstockage confirmé");
    await notify(session, m.member, "bonus_earned", "Déstockage confirmé", `Votre déstockage de ${formatFcfa(m.value)} est confirmé ; le bonus stockiste est crédité.`, "/dashboard/stockiste");
    return m.toObject();
  });
}

export async function rejectDestock(id: string, by: string, note: string) {
  if (!isValidObjectId(id)) throw new BusinessError("Déstockage introuvable.", 404);
  return withTx(async (session) => {
    const m = await StockMovement.findOneAndUpdate({ _id: id, kind: "destock", status: "pending" }, { $set: { status: "rejected" } }, { new: true, session });
    if (!m) throw new BusinessError("Ce déstockage n'est plus en attente.", 409);
    if (m.bonusId) await reverseBonus(m.bonusId, by, session, note || "Déstockage refusé");
    await notify(session, m.member, "commission_reversed", "Déstockage refusé", `Votre déstockage de ${formatFcfa(m.value)} a été refusé. Les produits restent dans votre stock.${note ? ` Motif : ${note}` : ""}`, "/dashboard/stockiste");
    return m.toObject();
  });
}

/* ---- Stockist actions -------------------------------------------------- */

/** The stockist records products that left their stock. */
export async function recordDestock(member: string, lines: { slug: string; qty: number }[], note: string) {
  return withTx(async (session) => {
    const acc = await Stockist.findOne({ member }).session(session).lean();
    if (!acc) throw new BusinessError("Vous n'avez pas de compte stockiste.", 403);
    if (acc.status !== "active") throw new BusinessError("Votre compte stockiste est suspendu.", 403);

    const held = await holdings(member, session);
    const clean = lines.filter((l) => l.slug && Number.isInteger(l.qty) && l.qty > 0);
    if (clean.length === 0) throw new BusinessError("Ajoutez au moins un produit avec une quantité.");
    const priced: StockistLine[] = clean.map((l) => {
      const h = held.find((x) => x.slug === l.slug);
      if (!h || h.qty < l.qty) throw new BusinessError(`Stock insuffisant pour ${h?.name ?? l.slug} (${h?.qty ?? 0} en stock).`);
      return { slug: h.slug, name: h.name, qty: l.qty, unitPrice: h.unitPrice };
    });
    const value = valueOf(priced);

    const limit = ceiling(acc.level, acc.capital);
    if (limit !== null) {
      const done = await cycleDestocked(member, acc.cycleStart, session);
      if (done + value > limit) {
        throw new BusinessError(
          `Seuil de renouvellement atteint : ${formatFcfa(Math.max(0, limit - done))} restant sur ce cycle. Renouvelez votre capital auprès de DHI.`
        );
      }
    }

    const level = STOCKIST_BY_ID[acc.level];
    const rateBps = toBps(level.rate);
    const [move] = await StockMovement.create(
      [{ member, kind: "destock", lines: priced, value, note: note.slice(0, 300), status: "pending", createdBy: member }],
      { session }
    );
    const amount = applyBps(value, rateBps);
    if (amount > 0) {
      const entry = await recordBonus(
        {
          member,
          type: "STOCKIST",
          amount,
          rateBps,
          status: "pending",
          sourceType: "stockist",
          sourceId: String(move._id),
          details: { level: acc.level, value, lines: priced },
          description: `Bonus stockiste ${level.nameFr} (${Math.round(level.rate * 1000) / 10} %) sur ${formatFcfa(value)} déstockés`,
          key: `stockist:${move._id}`,
        },
        session
      );
      if (entry) await StockMovement.updateOne({ _id: move._id }, { $set: { bonusId: String(entry._id) } }, { session });
    }
    return { id: String(move._id), value, bonus: amount };
  });
}

/* ---- Office lists ------------------------------------------------------- */

export async function listStockists() {
  const accounts = await Stockist.find().sort({ createdAt: -1 }).lean();
  const names = await Member.find({ memberCode: { $in: accounts.map((a) => a.member) } })
    .select("memberCode fullName")
    .lean<{ memberCode: string; fullName: string }[]>();
  const pending = await StockMovement.find({ kind: "destock", status: "pending" }).sort({ createdAt: 1 }).limit(100).lean();
  return {
    accounts: await Promise.all(
      accounts.map(async (a) => ({
        ...a,
        _id: String(a._id),
        fullName: names.find((n) => n.memberCode === a.member)?.fullName ?? "",
        cycle: { destocked: await cycleDestocked(a.member, a.cycleStart), limit: ceiling(a.level, a.capital) },
      }))
    ),
    pending: pending.map((m) => ({ ...m, _id: String(m._id), createdAt: new Date(m.createdAt).toISOString() })),
  };
}
