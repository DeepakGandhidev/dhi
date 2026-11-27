import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BinaryVolume, BonusEntry, Maintenance, Member, Order, PvEntry } from "@/lib/models";
import { setCartItem } from "@/lib/services/catalog";
import { getAutoShip, orderAutoShip, saveAutoShip } from "@/lib/services/autoship";
import { expireHeldPurchaseBonuses, maintenanceStatus } from "@/lib/services/maintenance";
import { placeOrder, priceItems, setOrderStatus } from "@/lib/services/orders";
import { defaultRules } from "@/lib/services/rules";
import { requestUpgrade, upgradeOptions } from "@/lib/services/upgrade";
import { getWallet, reconcileWallet } from "@/lib/services/wallet";
import { PACKAGES, purchaseTotal } from "@/lib/plan";
import { closeDb, freshDb, join, joinActive, makeProduct } from "./helpers";

beforeEach(freshDb);
afterAll(closeDb);

const buyerOf = (code: string) =>
  Member.findOne({ memberCode: code }).select("memberCode packageId status fullName").lean();

/** Places and pays a member order of `pv` PV (product: 1 PV per 1 000 FCFA). */
async function buy(memberCode: string, pv: number) {
  const p = await makeProduct({ price: 1_000 * pv, pv, stock: 50 });
  await setCartItem(`m:${memberCode}`, String(p._id), 1);
  const order = await placeOrder({
    cartOwner: `m:${memberCode}`,
    buyer: await buyerOf(memberCode),
    shipping: { address: "Rue 12, Bè", city: "Lomé" },
    paymentMethod: "mobile_money",
  });
  await setOrderStatus(String(order._id), "confirmed", "office", { paymentRef: "MOMO-1" });
  return order;
}

const purchaseBonus = (member: string, from?: string) =>
  BonusEntry.find({ member, type: "GENERATIONAL_PURCHASE", ...(from ? { fromMember: from } : {}) }).sort({ generation: 1 }).lean();

describe("plan tables", () => {
  it("publishes the generational purchase rates, totalling 2 / 4 / 6.5 / 9.5 / 13.75 %", () => {
    expect(PACKAGES.map(purchaseTotal)).toEqual([0.02, 0.04, 0.065, 0.095, 0.1375]);
    const r = defaultRules().packages;
    expect(r.thumb.purchaseGenerationBps).toEqual([400, 250, 200, 150, 100, 75, 50, 50, 50, 50]);
    expect(r.middle.purchaseGenerationBps).toHaveLength(7);
    expect(r.little.purchaseGenerationBps).toEqual([200]);
  });

  it("prices upgrades as the difference, with the reached pack's rate", () => {
    const rules = defaultRules();
    const opts = upgradeOptions(rules, "index");
    expect(opts.map((o) => o.to)).toEqual(["ring", "middle", "thumb"]);
    // Booster (75 PV) → Premium (125 PV): 50 PV × 500 × 20% = 5 000
    expect(opts[0]).toMatchObject({ pv: 50, price: 128_000 - 76_800, rateBps: 2000, sponsorBonus: 5_000 });
    expect(upgradeOptions(rules, "thumb")).toEqual([]);
  });
});

describe("Auto Ship maintenance and the generational purchase bonus", () => {
  it("holds the bonus until the earner's own maintenance, then releases it", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const a = await joinActive(top, "left", "middle");
    const b = await joinActive(a, "left", "little");

    await buy(b, 60); // 60 PV = 30 000 FCFA of value
    let [g1] = await purchaseBonus(a, b);
    expect(g1).toMatchObject({ generation: 1, rateBps: 350, amount: 1_050, status: "pending" }); // Master G1 3.5%
    const [g2] = await purchaseBonus(top, b);
    expect(g2).toMatchObject({ generation: 2, rateBps: 250, amount: 750, status: "pending" }); // Infinity G2 2.5%

    // b reached their own maintenance with this order; a has not.
    expect(await Maintenance.exists({ member: b })).not.toBeNull();
    expect((await maintenanceStatus(a)).qualified).toBe(false);

    await buy(a, 40);
    expect((await maintenanceStatus(a)).qualified).toBe(false); // 40 < 50
    await buy(a, 10);
    expect((await maintenanceStatus(a)).qualified).toBe(true);
    [g1] = await purchaseBonus(a, b);
    expect(g1.status).toBe("approved");
    expect(await getWallet(a)).toEqual(await reconcileWallet(a));

    // Once maintained, new purchases in the line pay straight away.
    await buy(b, 20);
    const latest = await BonusEntry.findOne({ member: a, type: "GENERATIONAL_PURCHASE", pv: 20 }).lean();
    expect(latest).toMatchObject({ status: "approved", amount: 350 });
  });

  it("stops at each pack's depth", async () => {
    const top = await joinActive(undefined, "left", "little"); // Starter: G1 only
    const a = await joinActive(top, "left", "little");
    const b = await joinActive(a, "left", "little");
    await buy(b, 50);
    expect(await purchaseBonus(a, b)).toHaveLength(1);
    expect(await purchaseBonus(top, b)).toHaveLength(0);
  });

  it("cancels what was held once the month ends without maintenance", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const b = await joinActive(top, "left", "little");
    await buy(b, 50);
    const [held] = await purchaseBonus(top, b);
    expect(held.status).toBe("pending");
    expect((await getWallet(top)).pending).toBe(held.amount);

    expect(await expireHeldPurchaseBonuses(new Date())).toBe(0); // same month: kept
    const nextMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 2));
    expect(await expireHeldPurchaseBonuses(nextMonth)).toBe(1);
    expect((await BonusEntry.findById(held._id).lean())!.status).toBe("reversed");
    expect((await getWallet(top)).pending).toBe(0);
  });

  it("takes the purchase bonus back on a refund", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const b = await joinActive(top, "left", "little");
    await buy(top, 50); // top maintained
    const order = await buy(b, 50);
    const [paid] = await purchaseBonus(top, b);
    expect(paid.status).toBe("approved");
    await setOrderStatus(String(order._id), "refunded", "office", { note: "Retour" });
    expect((await BonusEntry.findById(paid._id).lean())!.status).toBe("reversed");
    expect(await getWallet(top)).toEqual(await reconcileWallet(top));
  });
});

describe("Auto Ship basket", () => {
  it("must sit between 50 and 100 PV, and orders without touching the cart", async () => {
    const m = await joinActive(undefined, "left", "ring");
    const p = await makeProduct({ price: 10_000, pv: 10, stock: 50 });
    const shipping = { address: "Rue 12, Bè", city: "Lomé" };
    await expect(saveAutoShip(m, { items: [{ product: String(p._id), qty: 4 }], shipping, paymentMethod: "mobile_money" })).rejects.toThrow(/Vérifiez/);
    await expect(saveAutoShip(m, { items: [{ product: String(p._id), qty: 11 }], shipping, paymentMethod: "mobile_money" })).rejects.toThrow(/Vérifiez/);
    const saved = await saveAutoShip(m, { items: [{ product: String(p._id), qty: 6 }], shipping, paymentMethod: "mobile_money" });
    expect(saved.pv).toBe(60);

    const other = await makeProduct({ price: 5_000, pv: 0 });
    await setCartItem(`m:${m}`, String(other._id), 2);
    const order = await orderAutoShip(m);
    expect(order).toMatchObject({ pvTotal: 60, total: 48_000 }); // 60 000 less Premium's 20%
    expect((await getAutoShip(m)).items).toHaveLength(1);
    const cart = await priceItems([{ product: other._id, qty: 2 }], await buyerOf(m));
    expect(cart.lines).toHaveLength(1); // cart untouched

    await setOrderStatus(String(order._id), "confirmed", "office", { paymentRef: "MOMO-2" });
    expect((await maintenanceStatus(m)).qualified).toBe(true);
  });
});

describe("Fast Shop", () => {
  it("adds the extra discount for 24 hours after the month's maintenance", async () => {
    const m = await joinActive(undefined, "left", "ring"); // Premium: 20%
    const p = await makeProduct({ price: 100_000, pv: 0 });
    const before = await priceItems([{ product: p._id, qty: 1 }], await buyerOf(m));
    expect(before).toMatchObject({ discountBps: 2000, fastShopBps: 0 });

    await buy(m, 50);
    const during = await priceItems([{ product: p._id, qty: 1 }], await buyerOf(m));
    expect(during).toMatchObject({ discountBps: 2500, fastShopBps: 500, total: 75_000 });

    await Maintenance.updateOne({ member: m }, { $set: { fastShopUntil: new Date(Date.now() - 1000) } });
    const after = await priceItems([{ product: p._id, qty: 1 }], await buyerOf(m));
    expect(after.fastShopBps).toBe(0);
  });
});

describe("package upgrade", () => {
  it("changes the pack on payment, credits the PV difference and pays the sponsor", async () => {
    const sponsor = await joinActive(undefined, "left", "thumb");
    const m = await joinActive(sponsor, "left", "index"); // Booster 75 PV
    const order = await requestUpgrade(m, "ring"); // → Premium 125 PV
    expect(order).toMatchObject({ kind: "upgrade", total: 51_200, pvTotal: 50, status: "pending" });
    await expect(requestUpgrade(m, "middle")).rejects.toThrow(/attend déjà/);
    expect((await Member.findOne({ memberCode: m }).lean())!.packageId).toBe("index"); // not before payment

    await setOrderStatus(String(order._id), "confirmed", "office", { paymentRef: "MOMO-UP" });
    expect((await Member.findOne({ memberCode: m }).lean())!.packageId).toBe("ring");
    const pv = await PvEntry.findOne({ member: m, type: "package_upgrade" }).lean();
    expect(pv!.pv).toBe(50);
    expect((await BinaryVolume.findOne({ member: sponsor }).lean())!.totalLeft).toBe(125);

    const bonus = await BonusEntry.findOne({ member: sponsor, type: "UPGRADE" }).lean();
    expect(bonus).toMatchObject({ amount: 5_000, rateBps: 2000, status: "approved", fromMember: m });
    expect(await getWallet(sponsor)).toEqual(await reconcileWallet(sponsor));

    // Paid once; an applied upgrade cannot be refunded through the order flow.
    await expect(setOrderStatus(String(order._id), "refunded", "office")).rejects.toThrow();
    expect(await BonusEntry.countDocuments({ type: "UPGRADE" })).toBe(1);
  });

  it("refuses a lower pack, a pending member, and pays nothing on a cancelled request", async () => {
    const sponsor = await joinActive(undefined, "left", "thumb");
    const m = await joinActive(sponsor, "left", "ring");
    await expect(requestUpgrade(m, "index")).rejects.toThrow(/supérieur/);
    const pending = await join(sponsor, "right", "little");
    await expect(requestUpgrade(pending, "ring")).rejects.toThrow(/confirmé/);

    const order = await requestUpgrade(m, "thumb");
    await setOrderStatus(String(order._id), "cancelled", "office", { note: "Abandon" });
    expect((await Member.findOne({ memberCode: m }).lean())!.packageId).toBe("ring");
    expect(await BonusEntry.countDocuments({ type: "UPGRADE" })).toBe(0);
    expect(await Order.countDocuments({ kind: "upgrade", status: "pending" })).toBe(0);
  });
});

describe("Mutual Support Bonus", () => {
  it("pays each G1 a share of their sponsor's credited plan bonuses, by the G1's own pack", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const s = await joinActive(top, "left", "ring"); // the sponsor
    const a = await joinActive(s, "left", "middle"); // Master G1 of s: 4%
    // s's direct bonus on a: 400 PV × 500 × 21% = 42 000 → nothing to a yet (a was not active when it paid)
    const b = await joinActive(s, "right", "little"); // Starter G1 of s: 1%
    // s's direct bonus on b: 25 × 500 × 21% = 2 625; s's binary: 1 pair → 50 × 500 × 18% = 4 500
    const direct = await BonusEntry.findOne({ member: s, type: "DIRECT_SPONSORSHIP", fromMember: b }).lean();
    const binary = await BonusEntry.findOne({ member: s, type: "BINARY" }).lean();
    expect(direct!.amount).toBe(2_625);
    expect(binary!.amount).toBe(4_500);

    const toA = await BonusEntry.find({ member: a, type: "MUTUAL_SUPPORT" }).lean();
    const fromSource = (id: unknown) => toA.find((e) => e.sourceId === String(id));
    expect(fromSource(direct!._id)).toMatchObject({ amount: 105, rateBps: 400, fromMember: s }); // 4% of 2 625
    expect(fromSource(binary!._id)).toMatchObject({ amount: 180 }); // 4% of 4 500
    const toB = await BonusEntry.find({ member: b, type: "MUTUAL_SUPPORT" }).lean();
    expect(toB.find((e) => e.sourceId === String(binary!._id))).toMatchObject({ amount: 45, rateBps: 100 });

    // Not on its own kind, and not on award prizes.
    expect(await BonusEntry.countDocuments({ type: "MUTUAL_SUPPORT", "details.sponsorBonusType": { $in: ["MUTUAL_SUPPORT", "AWARD"] } })).toBe(0);
    expect(await getWallet(a)).toEqual(await reconcileWallet(a));
  });

  it("waits for a pending bonus and is reversed with it", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const s = await joinActive(top, "left", "ring");
    const a = await joinActive(s, "left", "thumb"); // Infinity G1 of s: 5%
    await buy(s, 50); // s maintained
    const order = await buy(a, 60); // s earns Premium G1 3% of 30 000 = 900, credited
    const purchase = await BonusEntry.findOne({ member: s, type: "GENERATIONAL_PURCHASE" }).lean();
    expect(purchase).toMatchObject({ amount: 900, status: "approved" });
    const support = await BonusEntry.findOne({ member: a, type: "MUTUAL_SUPPORT", sourceId: String(purchase!._id) }).lean();
    expect(support).toMatchObject({ amount: 45, status: "approved" }); // 5% of 900

    await setOrderStatus(String(order._id), "refunded", "office", { note: "Retour" });
    expect((await BonusEntry.findById(support!._id).lean())!.status).toBe("reversed");
    expect(await getWallet(a)).toEqual(await reconcileWallet(a));
  });
});

describe("registration bonus", () => {
  it("pays an Infinity sponsor 210 F per person, once the recruit's pack is confirmed", async () => {
    const inf = await joinActive(undefined, "left", "thumb");
    const r = await join(inf, "left", "little");
    expect(await BonusEntry.countDocuments({ type: "REGISTRATION" })).toBe(0); // not on sign-up alone
    await (await import("@/lib/services/members")).activateMember(r, "office");
    const bonus = await BonusEntry.findOne({ member: inf, type: "REGISTRATION" }).lean();
    expect(bonus).toMatchObject({ amount: 210, status: "approved", fromMember: r });

    const premium = await joinActive(inf, "right", "ring");
    await joinActive(premium, "left", "little");
    expect(await BonusEntry.countDocuments({ member: premium, type: "REGISTRATION" })).toBe(0); // Infinity only
    expect(await BonusEntry.countDocuments({ member: inf, type: "REGISTRATION" })).toBe(2);
  });
});
