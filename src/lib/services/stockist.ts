import type { ClientSession } from "mongoose";
import {
  Collection,
  Member,
  Order,
  Product,
  StockAllocation,
  Stockist,
  type AllocationLine,
  type CollectionLine,
  type MemberDoc,
  type OrderDoc,
  type StockistDoc,
} from "../models";
import { STOCKIST_BY_ID, STOCKIST_LEVELS, formatFcfa, type StockistLevelId } from "../plan";
import { applyBps, toBps } from "../money";
import { nextOrderNumber } from "./counters";
import { notify } from "./notifications";
import { markCollected } from "./orders";
import { getRules } from "./rules";
import { BusinessError, withTx } from "./tx";
import { recordBonus } from "./wallet";

/**
 * Stockist Centres.
 *
 *   Plan bought → products allocated to the stockist → member buys online →
 *   collects at the centre → stockist validates → commission on the PV
 *
 * A member buys a Stockist Plan like any other order; once the office
 * confirms the payment, their Stockist Centre and its back office open on
 * their account, and the office records the products DHI allocates to them.
 * When a member comes to collect, the stockist enters their username, sees
 * what they bought, already collected and can still collect, and validates
 * what they hand over, from their own stock. Each validation earns the
 * level's rate on the PV of the products handed over.
 *
 * The contract runs until the stockist has moved products worth 100 / 150 /
 * 200 % of their capital (Team, City, Region); then it must be renewed.
 * Country and Sub-region are unlimited.
 */

/** Level for an investment amount: the highest level it reaches. */
export function levelFor(capital: number): StockistLevelId | null {
  let found: StockistLevelId | null = null;
  for (const l of STOCKIST_LEVELS) if (capital >= l.investment) found = l.id;
  return found;
}

/** Value of products a cycle may move before renewal; null = unlimited. */
function ceiling(level: StockistLevelId, capital: number) {
  const r = STOCKIST_BY_ID[level].renewal;
  return r === null ? null : Math.round(capital * r);
}

/** Products moved (catalogue value) and commission earned since the cycle began. */
async function cycleTotals(stockist: string, since: Date, session?: ClientSession) {
  const rows = await Collection.aggregate<{ moved: number; earned: number }>([
    { $match: { stockist, createdAt: { $gte: since } } },
    { $group: { _id: null, moved: { $sum: "$value" }, earned: { $sum: "$commission" } } },
  ]).session(session ?? null);
  return { moved: rows[0]?.moved ?? 0, earned: rows[0]?.earned ?? 0 };
}

function cycleOf(acc: Pick<StockistDoc, "level" | "capital">, t: { moved: number; earned: number }) {
  const limit = ceiling(acc.level, acc.capital);
  const remaining = limit === null ? null : Math.max(0, limit - t.moved);
  return { moved: t.moved, earned: t.earned, limit, remaining, renewalDue: remaining === 0 };
}

export type StockLine = { slug: string; name: string; allocated: number; handedOver: number; qty: number; unitPrice: number };

/** The stockist's stock: products allocated minus products handed over. */
async function stockOf(stockist: string, session?: ClientSession): Promise<StockLine[]> {
  const [allocs, outs] = await Promise.all([
    StockAllocation.find({ member: stockist }).session(session ?? null).lean(),
    Collection.aggregate<{ _id: string; qty: number }>([
      { $match: { stockist } },
      { $unwind: "$lines" },
      { $group: { _id: "$lines.slug", qty: { $sum: "$lines.qty" } } },
    ]).session(session ?? null),
  ]);
  const map = new Map<string, StockLine>();
  for (const a of allocs) {
    for (const l of a.lines) {
      const h = map.get(l.slug) ?? { slug: l.slug, name: l.name, allocated: 0, handedOver: 0, qty: 0, unitPrice: l.unitPrice };
      h.allocated += l.qty;
      h.unitPrice = l.unitPrice;
      map.set(l.slug, h);
    }
  }
  for (const o of outs) {
    const h = map.get(o._id);
    if (h) h.handedOver += o.qty;
  }
  for (const h of map.values()) h.qty = h.allocated - h.handedOver;
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const cleanText = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);

/* ---- What a member can collect ----------------------------------------- */

/** Paid marketplace orders whose products are collected at a centre. */
const COLLECTABLE = ["confirmed", "processing"] as const;

async function memberOrders(member: string, session?: ClientSession) {
  return Order.find({
    buyer: member,
    kind: "marketplace",
    paymentStatus: "paid",
    $or: [{ status: { $in: COLLECTABLE } }, { status: "delivered", "items.collected": { $gt: 0 } }],
  })
    .sort({ createdAt: 1 })
    .session(session ?? null)
    .lean<OrderDoc[]>();
}

export type Entitlement = {
  slug: string;
  name: string;
  purchased: number;
  collected: number;
  remaining: number;
  pvUnit: number;
};

function entitlements(orders: OrderDoc[]): Entitlement[] {
  const map = new Map<string, Entitlement>();
  for (const o of orders) {
    const open = (COLLECTABLE as readonly string[]).includes(o.status);
    for (const i of o.items) {
      if (!i.product) continue;
      const e = map.get(i.slug) ?? { slug: i.slug, name: i.name, purchased: 0, collected: 0, remaining: 0, pvUnit: 0 };
      const got = i.collected ?? 0;
      e.purchased += i.qty;
      e.collected += got;
      if (open) e.remaining += i.qty - got;
      if (i.qty > 0) e.pvUnit = i.pv / i.qty;
      map.set(i.slug, e);
    }
  }
  return [...map.values()].sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));
}

function serialiseCollection(c: {
  _id: unknown;
  stockist: string;
  center: string;
  member: string;
  memberName: string;
  lines: CollectionLine[];
  pv: number;
  value?: number;
  commission: number;
  createdAt: Date;
}) {
  return {
    _id: String(c._id),
    stockist: c.stockist,
    center: c.center,
    member: c.member,
    memberName: c.memberName,
    lines: c.lines.map((l) => ({ slug: l.slug, name: l.name, qty: l.qty, orderNumber: l.orderNumber })),
    pv: c.pv,
    value: c.value ?? 0,
    commission: c.commission,
    createdAt: new Date(c.createdAt).toISOString(),
  };
}
export type CollectionRow = ReturnType<typeof serialiseCollection>;

/** A member's products: bought, collected and still to collect, plus where. */
export async function memberCollections(member: string) {
  const [orders, history] = await Promise.all([
    memberOrders(member),
    Collection.find({ member }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  return { products: entitlements(orders), history: history.map(serialiseCollection) };
}

/** Active Stockist Centres, for members looking for where to collect. */
export async function listCenters() {
  const rows = await Stockist.find({ status: "active" }).sort({ city: 1, center: 1 }).lean();
  const people = await Member.find({ memberCode: { $in: rows.map((r) => r.member) } })
    .select("memberCode fullName phone")
    .lean<Pick<MemberDoc, "memberCode" | "fullName" | "phone">[]>();
  return rows.map((r) => {
    const p = people.find((x) => x.memberCode === r.member);
    return {
      member: r.member,
      center: r.center,
      city: r.city,
      level: r.level,
      name: p?.fullName ?? "",
      phone: p?.phone ?? "",
    };
  });
}

/* ---- The stockist back office ------------------------------------------ */

async function activeAccount(stockist: string, session?: ClientSession) {
  const acc = await Stockist.findOne({ member: stockist }).session(session ?? null).lean<StockistDoc>();
  if (!acc) throw new BusinessError("Vous n'avez pas de Centre Stockiste.", 403);
  if (acc.status !== "active") throw new BusinessError("Votre Centre Stockiste est suspendu. Contactez le bureau DHI.", 403);
  return acc;
}

/** Finds a member by username (member code, with or without "DHI-") or phone. */
async function findMember(q: string, session?: ClientSession) {
  const raw = q.trim();
  if (raw.length < 3) return null;
  const code = raw.toUpperCase().replace(/\s/g, "");
  const codes = code.startsWith("DHI-") ? [code] : [code, `DHI-${code}`];
  return Member.findOne({ $or: [{ memberCode: { $in: codes } }, { phone: raw }] })
    .select("memberCode fullName phone status")
    .session(session ?? null)
    .lean<Pick<MemberDoc, "memberCode" | "fullName" | "phone" | "status">>();
}

/** What the stockist sees after entering a member's username. */
export async function lookupMember(stockist: string, q: string) {
  await activeAccount(stockist);
  const m = await findMember(q);
  if (!m) throw new BusinessError("Aucun membre avec ce nom d'utilisateur.", 404);
  const [{ products, history }, stock] = await Promise.all([memberCollections(m.memberCode), stockOf(stockist)]);
  return {
    member: { memberCode: m.memberCode, fullName: m.fullName, phone: m.phone, status: m.status },
    products: products.map((p) => ({ ...p, inStock: Math.max(0, stock.find((h) => h.slug === p.slug)?.qty ?? 0) })),
    history: history.slice(0, 10),
  };
}

/**
 * The stockist validates the products handed over. Units come out of the
 * member's oldest paid orders first; an order fully collected is marked
 * delivered. The stockist earns the level's rate on the PV handed over,
 * up to what is left before the capital must be renewed.
 */
export async function validateCollection(stockist: string, memberQ: string, lines: { slug: string; qty: number }[]) {
  return withTx(async (session) => {
    const acc = await activeAccount(stockist, session);
    const m = await findMember(memberQ, session);
    if (!m) throw new BusinessError("Aucun membre avec ce nom d'utilisateur.", 404);

    const want = new Map<string, number>();
    for (const l of lines) {
      if (!l.slug || !Number.isInteger(l.qty) || l.qty <= 0) continue;
      want.set(l.slug, (want.get(l.slug) ?? 0) + l.qty);
    }
    if (want.size === 0) throw new BusinessError("Indiquez au moins un produit remis avec sa quantité.");

    const orders = (await memberOrders(m.memberCode, session)).filter((o) =>
      (COLLECTABLE as readonly string[]).includes(o.status)
    );
    const available = entitlements(orders);
    for (const [slug, qty] of want) {
      const e = available.find((x) => x.slug === slug);
      if (!e || e.remaining < qty) {
        throw new BusinessError(`${e?.name ?? slug} : ${e?.remaining ?? 0} à retirer seulement, pas ${qty}.`);
      }
    }

    const stock = await stockOf(stockist, session);
    for (const [slug, qty] of want) {
      const h = stock.find((x) => x.slug === slug);
      if (!h || h.qty < qty) {
        const name = available.find((x) => x.slug === slug)?.name ?? slug;
        throw new BusinessError(`${name} : ${Math.max(0, h?.qty ?? 0)} en stock dans votre centre, pas ${qty}. Demandez une allocation à DHI.`);
      }
    }

    // Allocate to the oldest orders first.
    const out: CollectionLine[] = [];
    for (const o of orders) {
      let touched = false;
      const items = o.items.map((i) => {
        const left = want.get(i.slug) ?? 0;
        const free = i.qty - (i.collected ?? 0);
        if (!i.product || left <= 0 || free <= 0) return i;
        const take = Math.min(left, free);
        want.set(i.slug, left - take);
        touched = true;
        out.push({
          order: String(o._id),
          orderNumber: o.number,
          slug: i.slug,
          name: i.name,
          qty: take,
          pv: i.qty > 0 ? Math.round((i.pv / i.qty) * take * 100) / 100 : 0,
          unitPrice: i.unitPrice,
        });
        return { ...i, collected: (i.collected ?? 0) + take };
      });
      if (!touched) continue;
      // Inside the transaction, a concurrent hand-over of the same order
      // conflicts and retries rather than double-counting.
      const res = await Order.updateOne(
        { _id: o._id, status: o.status },
        { $set: { items } },
        { session }
      );
      if (res.modifiedCount !== 1) throw new BusinessError("Cette commande a été modifiée entre-temps. Réessayez.", 409);
      if (items.every((i) => !i.product || (i.collected ?? 0) >= i.qty)) {
        await markCollected(String(o._id), acc.center, stockist, session);
      }
    }

    const pv = Math.round(out.reduce((n, l) => n + l.pv, 0) * 100) / 100;
    const rules = await getRules(session);
    const level = STOCKIST_BY_ID[acc.level];
    const rateBps = toBps(level.rate);
    const commission = applyBps(Math.round(pv * rules.pvValue), rateBps);
    const value = out.reduce((n, l) => n + l.qty * l.unitPrice, 0);
    const cycle = cycleOf(acc, await cycleTotals(stockist, acc.cycleStart, session));
    if (cycle.remaining !== null && value > cycle.remaining) {
      throw new BusinessError(
        cycle.remaining === 0
          ? `Contrat terminé : vous avez écoulé ${formatFcfa(cycle.limit ?? 0)} de produits. Renouvelez votre capital pour continuer.`
          : `Il reste ${formatFcfa(cycle.remaining)} de produits à écouler sur votre contrat ; cette remise vaut ${formatFcfa(value)}.`
      );
    }

    const [c] = await Collection.create(
      [
        {
          stockist,
          center: acc.center,
          member: m.memberCode,
          memberName: m.fullName,
          lines: out,
          pv,
          value,
          commission,
          rateBps,
          createdBy: stockist,
        },
      ],
      { session }
    );

    if (commission > 0) {
      const entry = await recordBonus(
        {
          member: stockist,
          type: "STOCKIST",
          amount: commission,
          pv,
          rateBps,
          status: "approved",
          sourceType: "stockist",
          sourceId: String(c._id),
          fromMember: m.memberCode,
          details: { level: acc.level, center: acc.center, pvValue: rules.pvValue, lines: out },
          description: `Commission stockiste ${level.nameFr} (${Math.round(level.rate * 1000) / 10} %) : ${pv} PV remis à ${m.fullName}`,
          key: `stockist:${c._id}`,
        },
        session
      );
      if (entry) await Collection.updateOne({ _id: c._id }, { $set: { bonusId: String(entry._id) } }, { session });
    }

    const summary = out.map((l) => `${l.qty} × ${l.name}`).join(", ");
    await notify(
      session,
      m.memberCode,
      "order_update",
      `Produits retirés chez ${acc.center}`,
      `${summary}. Retrouvez ce qu'il vous reste à retirer dans vos commandes.`,
      "/dashboard/commandes"
    );
    if (cycle.remaining !== null && cycle.remaining - value <= 0) {
      await notify(
        session,
        stockist,
        "payment_processed",
        "Contrat stockiste terminé",
        `Vous avez écoulé ${formatFcfa(cycle.limit ?? 0)} de produits, ${(STOCKIST_BY_ID[acc.level].renewal ?? 0) * 100} % de votre capital. Renouvelez-le pour continuer.`,
        "/dashboard/stockiste"
      );
    }
    return { collection: serialiseCollection(c.toObject()), commission, pv, value };
  });
}

/** Everything the stockist's back office shows. */
export async function stockistOverview(member: string) {
  const acc = await Stockist.findOne({ member }).lean();
  if (!acc) return null;
  const level = STOCKIST_BY_ID[acc.level];
  const [cycleT, recent, totals, stock, allocations] = await Promise.all([
    cycleTotals(member, acc.cycleStart),
    Collection.find({ stockist: member }).sort({ createdAt: -1 }).limit(50).lean(),
    Collection.aggregate<{ n: number; pv: number; commission: number; units: number; members: string[] }>([
      { $match: { stockist: member } },
      {
        $group: {
          _id: null,
          n: { $sum: 1 },
          pv: { $sum: "$pv" },
          commission: { $sum: "$commission" },
          units: { $sum: { $sum: "$lines.qty" } },
          members: { $addToSet: "$member" },
        },
      },
    ]),
    stockOf(member),
    StockAllocation.find({ member }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const t = totals[0];
  return {
    account: {
      _id: String(acc._id),
      member: acc.member,
      level: acc.level,
      capital: acc.capital,
      center: acc.center,
      city: acc.city,
      status: acc.status,
      renewals: acc.renewals,
      cycleStart: new Date(acc.cycleStart).toISOString(),
      createdAt: new Date(acc.createdAt).toISOString(),
    },
    level,
    rateBps: toBps(level.rate),
    cycle: cycleOf(acc, cycleT),
    stock,
    stockValue: stock.reduce((n, h) => n + Math.max(0, h.qty) * h.unitPrice, 0),
    allocations: allocations.map((a) => ({
      _id: String(a._id),
      lines: a.lines.map((l) => ({ name: l.name, qty: l.qty })),
      value: a.value,
      note: a.note ?? "",
      createdAt: new Date(a.createdAt).toISOString(),
    })),
    totals: {
      collections: t?.n ?? 0,
      units: t?.units ?? 0,
      pv: Math.round((t?.pv ?? 0) * 100) / 100,
      commission: t?.commission ?? 0,
      members: t?.members.length ?? 0,
    },
    history: recent.map(serialiseCollection),
  };
}

/* ---- Buying a Stockist Plan -------------------------------------------- */

/**
 * Opens a stockist order for the level's investment, awaiting payment. A
 * member who already has a centre uses it to renew their capital.
 */
export async function requestStockist(memberCode: string, input: { level: string; center: string; city: string }) {
  const level = STOCKIST_BY_ID[input.level as StockistLevelId];
  if (!level) throw new BusinessError("Niveau stockiste inconnu.");
  return withTx(async (session) => {
    const me = await Member.findOne({ memberCode }).session(session).lean<MemberDoc>();
    if (!me) throw new BusinessError("Membre introuvable.", 404);
    if (me.status !== "active") throw new BusinessError("Votre pack doit d'abord être confirmé.", 409);
    if (await Order.exists({ buyer: memberCode, kind: "stockist", status: "pending" }).session(session)) {
      throw new BusinessError("Une demande de plan stockiste attend déjà son paiement.", 409);
    }
    const acc = await Stockist.findOne({ member: memberCode }).session(session).lean<StockistDoc>();
    const center = cleanText(input.center || acc?.center || "", 80);
    const city = cleanText(input.city || acc?.city || "", 60);
    if (center.length < 2) throw new BusinessError("Donnez un nom à votre Centre Stockiste.");

    const [order] = await Order.create(
      [
        {
          number: await nextOrderNumber(session),
          kind: "stockist",
          buyer: memberCode,
          stockist: { level: level.id, center, city, renewal: !!acc },
          items: [],
          subtotal: level.investment,
          discount: 0,
          total: level.investment,
          pvTotal: 0,
          paymentMethod: "bank_transfer",
          history: [{ status: "pending", at: new Date(), by: memberCode }],
        },
      ],
      { session }
    );
    await notify(
      session,
      memberCode,
      "order_update",
      acc ? "Renouvellement du capital demandé" : `Plan stockiste ${level.nameFr} demandé`,
      `Commande ${order.number} : ${formatFcfa(level.investment)} à régler. Votre back office ${acc ? "repart sur un nouveau cycle" : "s'ouvre"} dès réception du paiement.`,
      "/dashboard/stockiste"
    );
    return order.toObject() as OrderDoc;
  });
}

/** The pending plan order, if any, for the member's back office. */
export async function pendingStockistOrder(memberCode: string) {
  const o = await Order.findOne({ buyer: memberCode, kind: "stockist", status: "pending" }).lean<OrderDoc>();
  return o ? { number: o.number, total: o.total, level: o.stockist?.level ?? "", renewal: !!o.stockist?.renewal } : null;
}

/** Applies a paid stockist order: opens the centre, or renews its capital. */
export async function applyStockistOrder(order: OrderDoc, by: string, session: ClientSession) {
  const s = order.stockist;
  if (!s || !order.buyer) throw new BusinessError("Commande stockiste incomplète.", 409);
  const level = STOCKIST_BY_ID[s.level as StockistLevelId];
  if (!level) throw new BusinessError("Niveau stockiste inconnu.", 409);
  const existing = await Stockist.exists({ member: order.buyer }).session(session);
  if (existing) {
    await Stockist.updateOne(
      { member: order.buyer },
      {
        $set: { level: level.id, capital: order.total, center: s.center, city: s.city, cycleStart: new Date(), status: "active" },
        $inc: { renewals: 1 },
      },
      { session }
    );
  } else {
    await Stockist.create(
      [{ member: order.buyer, level: level.id, capital: order.total, center: s.center, city: s.city, cycleStart: new Date(), createdBy: by }],
      { session }
    );
  }
  await notify(
    session,
    order.buyer,
    "member_activated",
    existing ? "Capital stockiste renouvelé" : `Centre Stockiste ${s.center} ouvert`,
    existing
      ? `Paiement de ${formatFcfa(order.total)} confirmé : un nouveau cycle commence.`
      : `Paiement de ${formatFcfa(order.total)} confirmé. Votre back office stockiste ${level.nameFr} est prêt.`,
    "/dashboard/stockiste"
  );
}

/* ---- Office actions ---------------------------------------------------- */

/** For an investment received outside the site. */
export async function openStockist(
  input: { member: string; capital: number; center: string; city?: string; level?: StockistLevelId },
  by: string
) {
  const member = await Member.findOne({ memberCode: input.member }).select("memberCode").lean();
  if (!member) throw new BusinessError("Aucun membre avec ce code.", 404);
  if (!Number.isInteger(input.capital) || input.capital <= 0) throw new BusinessError("Montant investi invalide.");
  const level = input.level ?? levelFor(input.capital);
  if (!level) throw new BusinessError(`L'investissement minimum est de ${formatFcfa(STOCKIST_LEVELS[0].investment)}.`);
  const center = cleanText(input.center ?? "", 80);
  if (center.length < 2) throw new BusinessError("Donnez un nom au Centre Stockiste.");
  if (await Stockist.exists({ member: input.member })) throw new BusinessError("Ce membre a déjà un Centre Stockiste.", 409);
  const acc = await Stockist.create({
    member: input.member,
    level,
    capital: input.capital,
    center,
    city: cleanText(input.city ?? "", 60),
    cycleStart: new Date(),
    createdBy: by,
  });
  await notify(null, input.member, "member_activated", `Centre Stockiste ${center} ouvert`, "Votre back office stockiste est prêt.", "/dashboard/stockiste");
  return acc.toObject();
}

/** The office records products DHI allocates to a stockist, at catalogue price. */
export async function allocateStock(member: string, lines: { slug: string; qty: number }[], note: string, by: string) {
  if (!(await Stockist.exists({ member }))) throw new BusinessError("Ce membre n'a pas de Centre Stockiste.", 404);
  const clean = lines.filter((l) => l.slug && Number.isInteger(l.qty) && l.qty > 0);
  if (clean.length === 0) throw new BusinessError("Ajoutez au moins un produit avec une quantité.");
  const products = await Product.find({ slug: { $in: clean.map((l) => l.slug) } })
    .select("slug name price")
    .lean<{ slug: string; name: string; price: number }[]>();
  const priced: AllocationLine[] = clean.map((l) => {
    const p = products.find((x) => x.slug === l.slug);
    if (!p) throw new BusinessError(`Produit inconnu : ${l.slug}`);
    return { slug: p.slug, name: p.name, qty: l.qty, unitPrice: p.price };
  });
  const value = priced.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  const a = await StockAllocation.create({ member, lines: priced, value, note: cleanText(note, 300), createdBy: by });
  await notify(
    null,
    member,
    "order_update",
    "Produits alloués à votre centre",
    `${priced.map((l) => `${l.qty} × ${l.name}`).join(", ")} (${formatFcfa(value)}) ajoutés à votre stock.`,
    "/dashboard/stockiste"
  );
  return a.toObject();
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
  if (!acc) throw new BusinessError("Ce membre n'a pas de Centre Stockiste.", 404);
  return acc;
}

export async function setStockistStatus(member: string, status: "active" | "suspended") {
  const acc = await Stockist.findOneAndUpdate({ member }, { $set: { status } }, { new: true }).lean();
  if (!acc) throw new BusinessError("Ce membre n'a pas de Centre Stockiste.", 404);
  return acc;
}

export async function listStockists() {
  const accounts = await Stockist.find().sort({ createdAt: -1 }).lean();
  const names = await Member.find({ memberCode: { $in: accounts.map((a) => a.member) } })
    .select("memberCode fullName")
    .lean<{ memberCode: string; fullName: string }[]>();
  const totals = await Collection.aggregate<{ _id: string; n: number; pv: number; commission: number }>([
    { $group: { _id: "$stockist", n: { $sum: 1 }, pv: { $sum: "$pv" }, commission: { $sum: "$commission" } } },
  ]);
  const recent = await Collection.find().sort({ createdAt: -1 }).limit(30).lean();
  return {
    accounts: await Promise.all(
      accounts.map(async (a) => {
        const t = totals.find((x) => x._id === a.member);
        return {
          _id: String(a._id),
          member: a.member,
          fullName: names.find((n) => n.memberCode === a.member)?.fullName ?? "",
          level: a.level,
          capital: a.capital,
          center: a.center,
          city: a.city,
          status: a.status,
          renewals: a.renewals,
          cycle: cycleOf(a, await cycleTotals(a.member, a.cycleStart)),
          stockValue: (await stockOf(a.member)).reduce((n, h) => n + Math.max(0, h.qty) * h.unitPrice, 0),
          collections: t?.n ?? 0,
          pv: Math.round((t?.pv ?? 0) * 100) / 100,
          commission: t?.commission ?? 0,
        };
      })
    ),
    recent: recent.map(serialiseCollection),
  };
}
