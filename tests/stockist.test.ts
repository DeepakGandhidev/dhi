import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BonusEntry, Product } from "@/lib/models";
import { STOCKIST_LEVELS } from "@/lib/plan";
import {
  confirmDestock,
  levelFor,
  openStockist,
  recordDelivery,
  recordDestock,
  rejectDestock,
  renewCapital,
  stockistOverview,
} from "@/lib/services/stockist";
import { getWallet, reconcileWallet } from "@/lib/services/wallet";
import { closeDb, freshDb, joinActive } from "./helpers";

beforeEach(freshDb);
afterAll(closeDb);

async function product(slug: string, price: number) {
  await Product.create({ slug, name: slug.toUpperCase(), category: "complements", price, stock: 0, pv: 10 });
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

  it("pays the level rate on confirmed destocking, from stock actually held", async () => {
    const m = await joinActive(undefined, "left", "ring");
    await product("hemato", 20_000);
    await openStockist({ member: m, capital: 5_000_000 }, "admin");
    await recordDelivery(m, [{ slug: "hemato", qty: 300 }], "", "admin"); // 6 000 000 FCFA of stock

    await expect(recordDestock(m, [{ slug: "hemato", qty: 301 }], "")).rejects.toThrow(/Stock insuffisant/);
    const d = await recordDestock(m, [{ slug: "hemato", qty: 10 }], "Vente boutique");
    expect(d).toMatchObject({ value: 200_000, bonus: 10_000 }); // 5 %
    expect((await getWallet(m)).pending).toBe(10_000);

    await confirmDestock(d.id, "admin");
    const w = await getWallet(m);
    expect(w.available).toBe(10_000);
    expect(w.pending).toBe(0);
    expect(await getWallet(m)).toEqual(await reconcileWallet(m));
    // Stockist bonuses do not feed Mutual Support.
    expect(await BonusEntry.countDocuments({ type: "MUTUAL_SUPPORT" })).toBe(0);

    const o = await stockistOverview(m);
    expect(o!.stock).toEqual([expect.objectContaining({ slug: "hemato", qty: 290 })]);
    expect(o!.cycle).toEqual({ destocked: 200_000, limit: 5_000_000, remaining: 4_800_000 });
  });

  it("returns rejected destocking to stock and cancels its bonus", async () => {
    const m = await joinActive(undefined, "left", "ring");
    await product("hemato", 20_000);
    await openStockist({ member: m, capital: 5_000_000 }, "admin");
    await recordDelivery(m, [{ slug: "hemato", qty: 5 }], "", "admin");
    const d = await recordDestock(m, [{ slug: "hemato", qty: 5 }], "");
    await rejectDestock(d.id, "admin", "Pas de preuve de vente");
    expect((await getWallet(m)).pending).toBe(0);
    expect((await stockistOverview(m))!.stock[0].qty).toBe(5);
  });

  it("stops destocking at the renewal threshold until the capital is renewed", async () => {
    const m = await joinActive(undefined, "left", "ring");
    await product("big", 1_000_000);
    await openStockist({ member: m, capital: 5_000_000 }, "admin"); // Discovery: 100 % of capital
    await recordDelivery(m, [{ slug: "big", qty: 20 }], "", "admin");
    await recordDestock(m, [{ slug: "big", qty: 5 }], "");
    await expect(recordDestock(m, [{ slug: "big", qty: 1 }], "")).rejects.toThrow(/Seuil de renouvellement/);
    await renewCapital(m, 15_000_000, "admin"); // City: 150 %, 7 %
    const d = await recordDestock(m, [{ slug: "big", qty: 2 }], "");
    expect(d.bonus).toBe(140_000);
    expect((await stockistOverview(m))!.level.id).toBe("city");
  });

  it("never limits Super Shop and Wholesaler", async () => {
    const m = await joinActive(undefined, "left", "ring");
    await product("big", 100_000_000);
    await openStockist({ member: m, capital: 150_000_000 }, "admin");
    await recordDelivery(m, [{ slug: "big", qty: 5 }], "", "admin");
    await recordDestock(m, [{ slug: "big", qty: 4 }], ""); // 400 M on 150 M capital
    expect((await stockistOverview(m))!.cycle.limit).toBeNull();
  });
});
