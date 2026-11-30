import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BonusEntry, Collection, Member, Order, Stockist } from "@/lib/models";
import { STOCKIST_LEVELS } from "@/lib/plan";
import { setCartItem } from "@/lib/services/catalog";
import { placeOrder, setOrderStatus } from "@/lib/services/orders";
import {
  levelFor,
  lookupMember,
  memberCollections,
  openStockist,
  renewCapital,
  requestStockist,
  stockistOverview,
  validateCollection,
} from "@/lib/services/stockist";
import { getWallet, reconcileWallet } from "@/lib/services/wallet";
import { closeDb, freshDb, joinActive, makeProduct } from "./helpers";

beforeEach(freshDb);
afterAll(closeDb);

const buyerOf = (code: string) =>
  Member.findOne({ memberCode: code }).select("memberCode packageId status fullName").lean();

/** A member order of `qty` units of a product worth `pv` PV each; paid unless told otherwise. */
async function buy(memberCode: string, qty: number, pv: number, slug: string, paid = true) {
  const p = await makeProduct({ slug, price: 1_000 * pv, pv, stock: 50 });
  await setCartItem(`m:${memberCode}`, String(p._id), qty);
  const order = await placeOrder({
    cartOwner: `m:${memberCode}`,
    buyer: await buyerOf(memberCode),
    shipping: { address: "Rue 12", city: "Cotonou" },
    paymentMethod: "mobile_money",
  });
  if (paid) await setOrderStatus(String(order._id), "confirmed", "office", { paymentRef: "MOMO-1" });
  return order;
}

describe("stockist plan", () => {
  it("maps an investment to its level", () => {
    expect(STOCKIST_LEVELS.map((l) => [l.investment, l.rate])).toEqual([
      [5_000_000, 0.05],
      [15_000_000, 0.07],
      [50_000_000, 0.09],
      [150_000_000, 0.12],
      [460_000_000, 0.14],
    ]);
    expect(levelFor(4_999_999)).toBeNull();
    expect(levelFor(5_000_000)).toBe("team");
    expect(levelFor(49_000_000)).toBe("city");
    expect(levelFor(500_000_000)).toBe("subregion");
  });

  it("opens the back office by itself once the plan's payment is confirmed", async () => {
    const m = await joinActive(undefined, "left", "ring");
    const order = await requestStockist(m, { level: "city", center: "DHI Centre Akpakpa", city: "Cotonou" });
    expect(order).toMatchObject({ kind: "stockist", total: 15_000_000, status: "pending" });
    await expect(requestStockist(m, { level: "team", center: "X", city: "" })).rejects.toThrow(/attend déjà/);
    expect(await stockistOverview(m)).toBeNull();

    await setOrderStatus(String(order._id), "confirmed", "office", { paymentRef: "VIR-1" });
    const o = await stockistOverview(m);
    expect(o!.account).toMatchObject({ center: "DHI Centre Akpakpa", city: "Cotonou", level: "city", capital: 15_000_000 });
    expect(o!.cycle).toMatchObject({ earned: 0, limit: 22_500_000 });

    // The same order kind renews the capital.
    const again = await requestStockist(m, { level: "region", center: "", city: "" });
    await setOrderStatus(String(again._id), "confirmed", "office", { paymentRef: "VIR-2" });
    expect((await stockistOverview(m))!.account).toMatchObject({ level: "region", renewals: 1, center: "DHI Centre Akpakpa" });
  });

  it("hands over what a member bought, tracks the balance and pays the rate on PV", async () => {
    const s = await joinActive(undefined, "left", "ring");
    await openStockist({ member: s, capital: 5_000_000, center: "Centre Lomé", city: "Lomé" }, "admin");
    const buyer = await joinActive(s, "right", "ring");
    const order = await buy(buyer, 3, 10, "hemato");
    await buy(buyer, 1, 4, "unpaid", false);

    const seen = await lookupMember(s, buyer.replace("DHI-", "").toLowerCase());
    expect(seen.member.memberCode).toBe(buyer);
    expect(seen.products).toEqual([expect.objectContaining({ slug: "hemato", purchased: 3, collected: 0, remaining: 3, pvUnit: 10 })]);

    const before = (await getWallet(s)).available;
    const mutual = await BonusEntry.countDocuments({ type: "MUTUAL_SUPPORT" });
    const r = await validateCollection(s, buyer, [{ slug: "hemato", qty: 2 }]);
    expect(r).toMatchObject({ pv: 20, commission: 500 }); // 20 PV × 500 × 5 %
    expect((await getWallet(s)).available - before).toBe(500);
    expect((await Order.findById(order._id).lean())!.status).toBe("confirmed");

    await expect(validateCollection(s, buyer, [{ slug: "hemato", qty: 2 }])).rejects.toThrow(/1 à retirer/);
    await expect(validateCollection(s, buyer, [{ slug: "unpaid", qty: 1 }])).rejects.toThrow(/0 à retirer/);
    await expect(setOrderStatus(String(order._id), "refunded", "office")).rejects.toThrow(/déjà été retirés/);

    await validateCollection(s, buyer, [{ slug: "hemato", qty: 1 }]);
    const done = await Order.findById(order._id).lean();
    expect(done!.status).toBe("delivered");
    expect(done!.history.at(-1)).toMatchObject({ status: "delivered", note: "Retirée chez Centre Lomé" });

    const mine = await memberCollections(buyer);
    expect(mine.products[0]).toMatchObject({ purchased: 3, collected: 3, remaining: 0 });
    expect(mine.history).toHaveLength(2);
    expect(mine.history[0]).toMatchObject({ center: "Centre Lomé", stockist: s, member: buyer });

    const o = await stockistOverview(s);
    expect(o!.totals).toMatchObject({ collections: 2, units: 3, pv: 30, commission: 750, members: 1 });
    expect(await getWallet(s)).toEqual(await reconcileWallet(s));
    // Stockist commissions do not feed Mutual Support.
    expect(await BonusEntry.countDocuments({ type: "MUTUAL_SUPPORT" })).toBe(mutual);
  });

  it("stops the commission at the renewal threshold, not the hand-over", async () => {
    const s = await joinActive(undefined, "left", "ring");
    await openStockist({ member: s, capital: 5_000_000, center: "Centre", city: "" }, "admin"); // 100 % of capital
    const buyer = await joinActive(s, "right", "ring");
    await buy(buyer, 3, 100_000, "big"); // each unit: 100 000 PV = 50 M FCFA → 2.5 M commission

    expect((await validateCollection(s, buyer, [{ slug: "big", qty: 2 }])).commission).toBe(5_000_000);
    expect((await stockistOverview(s))!.cycle).toMatchObject({ remaining: 0, renewalDue: true });
    expect((await validateCollection(s, buyer, [{ slug: "big", qty: 1 }])).commission).toBe(0);
    expect(await Collection.countDocuments({ stockist: s })).toBe(2);

    await renewCapital(s, 15_000_000, "admin");
    expect((await stockistOverview(s))!.cycle).toMatchObject({ earned: 0, limit: 22_500_000, renewalDue: false });
  });

  it("never limits Super Shop and Wholesaler, and refuses suspended centres", async () => {
    const s = await joinActive(undefined, "left", "ring");
    await openStockist({ member: s, capital: 150_000_000, center: "Super", city: "" }, "admin");
    const buyer = await joinActive(s, "right", "ring");
    await buy(buyer, 2, 100_000, "big");
    await validateCollection(s, buyer, [{ slug: "big", qty: 1 }]);
    expect((await stockistOverview(s))!.cycle.limit).toBeNull();

    await Stockist.updateOne({ member: s }, { $set: { status: "suspended" } });
    await expect(validateCollection(s, buyer, [{ slug: "big", qty: 1 }])).rejects.toThrow(/suspendu/);
  });
});
