import { describe, expect, it } from "vitest";
import { applyBps, toBps } from "@/lib/money";
import { binaryBonus, matchLegs, pairsAllowed } from "@/lib/services/binary";
import { matchingBonus } from "@/lib/services/matching";
import { directBonus } from "@/lib/services/direct";
import { priceLine, commissionFor, memberDiscountBps } from "@/lib/services/orders";
import { defaultRules, mergeRules } from "@/lib/services/rules";
import { evaluateAward, type AwardInputs } from "@/lib/services/awards";
import { NETWORK_BELOW, NETWORK_TOTAL, GENERATIONS, PACKAGES, PACKAGE_BY_ID, PAIR_BALANCED_PV, binaryEarnings, PV_VALUE, STAR_LEG_PV, pvToFcfa, sponsorshipTotal } from "@/lib/plan";

const rules = defaultRules();

describe("package rules", () => {
  it("has the published rates for every package", () => {
    const p = rules.packages;
    expect([p.little.directBps, p.index.directBps, p.ring.directBps, p.middle.directBps, p.thumb.directBps]).toEqual([1500, 1800, 2100, 2400, 2700]);
    expect([p.little.binaryBps, p.index.binaryBps, p.ring.binaryBps, p.middle.binaryBps, p.thumb.binaryBps]).toEqual([1000, 1500, 1800, 1900, 2000]);
    expect([p.little.maxPairsPerDay, p.index.maxPairsPerDay, p.ring.maxPairsPerDay, p.middle.maxPairsPerDay, p.thumb.maxPairsPerDay]).toEqual([4, 12, 36, 108, 200]);
    expect([p.little.discountBps, p.index.discountBps, p.ring.discountBps, p.middle.discountBps, p.thumb.discountBps]).toEqual([1000, 1500, 2000, 2250, 2500]);
  });

  it("names the packages Starter, Booster, Premium, Master, Infinity", () => {
    expect(PACKAGES.map((p) => p.name)).toEqual(["Starter", "Booster", "Premium", "Master", "Infinity"]);
  });

  it("pays sponsorship by generation, totalling 20 / 25 / 30 / 35 / 40 %", () => {
    const p = rules.packages;
    expect(p.little.generationBps).toEqual([300, 200]);
    expect(p.index.generationBps).toEqual([300, 200, 200]);
    expect(p.ring.generationBps).toEqual([300, 200, 200, 200]);
    expect(p.middle.generationBps).toEqual([300, 200, 200, 200, 100, 100]);
    expect(p.thumb.generationBps).toEqual([400, 300, 200, 150, 100, 50, 50, 25, 25]);
    const total = (id: keyof typeof p) => p[id].directBps + p[id].generationBps.reduce((n, b) => n + b, 0);
    expect([total("little"), total("index"), total("ring"), total("middle"), total("thumb")]).toEqual([2000, 2500, 3000, 3500, 4000]);
    expect(PACKAGES.map(sponsorshipTotal)).toEqual([0.2, 0.25, 0.3, 0.35, 0.4]);
  });

  it("reserves matching for Premium (G1), Master (G1-G2) and Infinity (G1-G3)", () => {
    const p = rules.packages;
    expect(p.little.matchingBps).toEqual([]);
    expect(p.index.matchingBps).toEqual([]);
    expect(p.ring.matchingBps).toEqual([200]);
    expect(p.middle.matchingBps).toEqual([200, 100]);
    expect(p.thumb.matchingBps).toEqual([200, 200, 100]);
  });

  it("converts decimal rates without float drift", () => {
    expect(toBps(0.0025)).toBe(25);
    expect(toBps(0.015)).toBe(150);
    expect(toBps(0.225)).toBe(2250);
    expect(toBps(0.1)).toBe(1000);
  });
});

describe("PV", () => {
  it("1 PV = 500 FCFA", () => {
    expect(PV_VALUE).toBe(500);
    expect(pvToFcfa(25)).toBe(12_500);
    expect(pvToFcfa(0)).toBe(0);
  });
});

describe("binary matching", () => {
  it.each([
    [0, 0, 0, 0, 0],
    [25, 0, 0, 25, 0],
    [25, 25, 1, 0, 0],
    [50, 25, 1, 25, 0],
    [100, 75, 3, 25, 0],
    [100, 100, 4, 0, 0],
    [24, 24, 0, 24, 24],
    [49, 60, 1, 24, 35],
  ])("left %i / right %i → %i pairs, carry %i / %i", (l, r, pairs, cl, cr) => {
    const m = matchLegs(l, r, 25);
    expect(m.pairs).toBe(pairs);
    expect(m.matchedPv).toBe(pairs * 25);
    expect(m.carryLeft).toBe(cl);
    expect(m.carryRight).toBe(cr);
  });

  it("pays each package its rate on one pair's 50 balanced PV", () => {
    // 25 left + 25 right = 50 balanced PV × 500 = 25 000 FCFA per pair
    expect(PAIR_BALANCED_PV).toBe(50);
    const p = rules.packages;
    expect(binaryBonus(50, 500, p.little.binaryBps)).toBe(2500);
    expect(binaryBonus(50, 500, p.index.binaryBps)).toBe(3750);
    expect(binaryBonus(50, 500, p.ring.binaryBps)).toBe(4500);
    expect(binaryBonus(50, 500, p.middle.binaryBps)).toBe(4750);
    expect(binaryBonus(50, 500, p.thumb.binaryBps)).toBe(5000);
    expect(binaryEarnings(PACKAGE_BY_ID.little, 25, 25).total).toBe(2500);
    // A rate with a half franc in it never pays the half: 12 500 × 22.5% = 2 812.5
    expect(binaryBonus(25, 500, 2250)).toBe(2812);
  });

  it("caps the pairs paid in a day and leaves the rest to carry", () => {
    expect(pairsAllowed(6, 0, 4)).toBe(4);
    expect(pairsAllowed(6, 3, 4)).toBe(1);
    expect(pairsAllowed(6, 4, 4)).toBe(0);
    expect(pairsAllowed(2, 0, 4)).toBe(2);
    expect(pairsAllowed(500, 0, 0)).toBe(500); // 0 = no cap
  });

  it("rounds once on the whole match, not per pair", () => {
    // 2 pairs at 22.5% = 25 000 × 22.5% = 5 625, not 2 × 2 812
    expect(binaryBonus(50, 500, 2250)).toBe(5625);
  });
});

describe("direct sponsorship", () => {
  it("is the sponsor's rate on the recruit's package PV value", () => {
    // Premium sponsor (21%), Booster recruit (75 PV = 37 500 FCFA)
    expect(directBonus(75, 500, rules.packages.ring.directBps)).toBe(7_875);
    // Infinity sponsor (27%), Infinity recruit (1 000 PV = 500 000 FCFA)
    expect(directBonus(1000, 500, rules.packages.thumb.directBps)).toBe(135_000);
  });
  it("pays deeper generations at the earner's own rate for that generation", () => {
    // Infinity at G10 (0.25%) on an Infinity recruit: 500 000 × 0.25% = 1 250
    expect(directBonus(1000, 500, rules.packages.thumb.generationBps[8])).toBe(1_250);
    // Starter has no G4.
    expect(rules.packages.little.generationBps[2]).toBeUndefined();
  });
});

describe("matching bonus", () => {
  it("2% of a 100 000 FCFA binary bonus is 2 000", () => {
    expect(matchingBonus(100_000, 200)).toBe(2_000);
    expect(matchingBonus(2_250, 100)).toBe(22); // floored
  });
});

describe("generations", () => {
  it("counts 254 people below across 8 generations, 255 with the member", () => {
    expect(GENERATIONS.map((g) => g.people)).toEqual([2, 4, 8, 16, 32, 64, 128]);
    expect(GENERATIONS.at(-1)!.level).toBe(8);
    expect(NETWORK_BELOW).toBe(254);
    expect(NETWORK_TOTAL).toBe(255);
    expect(rules.binaryDepth).toBe(7);
  });
});

describe("personal purchase discount", () => {
  it("100 000 FCFA at 20% is 80 000", () => {
    expect(priceLine(100_000, 1, 2000)).toEqual({ gross: 100_000, discount: 20_000, lineTotal: 80_000 });
  });
  it("applies only to an active member's package", () => {
    expect(memberDiscountBps(null, rules)).toBe(0);
    expect(memberDiscountBps({ memberCode: "DHI-A", packageId: "ring", status: "pending" } as never, rules)).toBe(0);
    expect(memberDiscountBps({ memberCode: "DHI-A", packageId: "middle", status: "active" } as never, rules)).toBe(2250);
  });
  it("floors fractional discounts", () => {
    expect(priceLine(35_001, 1, 2250).discount).toBe(7875);
  });
});

describe("affiliate commission", () => {
  it("8% of 1 250 000 is 100 000", () => {
    expect(commissionFor([{ lineTotal: 1_250_000, affiliateBps: 800 }])).toBe(100_000);
  });
  it("uses each line's own rate on what was paid", () => {
    expect(commissionFor([{ lineTotal: 100_000, affiliateBps: 800 }, { lineTotal: 50_000, affiliateBps: 1000 }])).toBe(13_000);
  });
});

describe("rules overrides", () => {
  it("rejects malformed values", () => {
    expect(() => mergeRules(rules, { affiliateBps: 20_000 })).toThrow();
    expect(() => mergeRules(rules, { pvValue: -1 })).toThrow();
    expect(() => mergeRules(rules, { packages: { ring: { binaryBps: 1.5 } } })).toThrow();
  });
  it("moves the binary depth with the generation limit", () => {
    expect(mergeRules(rules, { generationLimit: 5 }).binaryDepth).toBe(4);
  });
  it("money helpers reject fractional francs", () => {
    expect(() => applyBps(10.5, 100)).toThrow();
  });
});

describe("award evaluation", () => {
  const base: AwardInputs = {
    packageId: "ring",
    active: true,
    activeNetwork: 0,
    weakerLegPv: 0,
    totalLegPv: 0,
    holdersLeft: {},
    holdersRight: {},
    unlocked: {},
  };
  const t = (id: string) => rules.awards.find((a) => a.id === id)!;

  it("Star tracks active people against 254", () => {
    const r = evaluateAward(t("star"), { ...base, activeNetwork: 192 });
    expect(r.eligible).toBe(false);
    expect(r.status).toBe("in_progress");
    const req = r.requirements[0];
    expect(req.kind).toBe("network");
    if (req.kind === "network") expect(req.ratio).toBeCloseTo(0.756, 3);
    expect(evaluateAward(t("star"), { ...base, activeNetwork: 254 }).eligible).toBe(true);
  });

  it("Star also unlocks on 3 175 PV on each leg, without the 254 people", () => {
    expect(STAR_LEG_PV).toBe(3175);
    const short = evaluateAward(t("star"), { ...base, activeNetwork: 40, weakerLegPv: 3174 });
    expect(short.eligible).toBe(false);
    expect(short.missingRequirements).toEqual([
      "214 personnes actives de plus, ou 1 PV de plus sur votre jambe la plus faible",
    ]);
    const byVolume = evaluateAward(t("star"), { ...base, activeNetwork: 40, weakerLegPv: 3175 });
    expect(byVolume.eligible).toBe(true);
    expect(byVolume.requirements.map((r) => [r.kind, r.met])).toEqual([["network", false], ["legs", true]]);
    expect(t("star").cash).toBe(100_000);
  });

  it("has the twelve levels in order, Star Bonus first", () => {
    expect(rules.awards.map((a) => a.id)).toEqual([
      "star", "silver", "platinum", "gold", "emerald", "sapphire", "diamond",
      "manager", "divisional_manager", "protocol", "president", "shareholder",
    ]);
  });

  it("Silver lists each missing requirement separately", () => {
    const r = evaluateAward(t("silver"), { ...base, weakerLegPv: 9_000, holdersLeft: { star: 1 } });
    expect(r.requirements.map((x) => [x.kind, x.met])).toEqual([
      ["package", true],
      ["legs", false],
      ["holders", false],
    ]);
    expect(r.missingRequirements).toEqual([
      "1 000 PV de plus sur votre jambe la plus faible",
      "1 Star qualifié à droite",
    ]);
    const ok = { ...base, weakerLegPv: 10_000, holdersLeft: { star: 1 }, holdersRight: { star: 1 } };
    expect(evaluateAward(t("silver"), ok).eligible).toBe(true);
    // Booster is below Premium.
    expect(evaluateAward(t("silver"), { ...ok, packageId: "index" }).eligible).toBe(false);
  });

  it("locks an award whose package is not held", () => {
    const r = evaluateAward(t("emerald"), { ...base, packageId: "middle", weakerLegPv: 200_000 });
    expect(r.status).toBe("locked");
    expect(r.eligible).toBe(false);
  });

  it("Divisional Manager counts total PV unbalanced and 2 Managers anywhere", () => {
    const ok = { ...base, packageId: "thumb" as const, totalLegPv: 5_000_000, holdersLeft: { manager: 2 } };
    expect(evaluateAward(t("divisional_manager"), ok).eligible).toBe(true);
    expect(evaluateAward(t("divisional_manager"), { ...ok, totalLegPv: 4_999_999 }).eligible).toBe(false);
    expect(evaluateAward(t("divisional_manager"), { ...ok, holdersLeft: { manager: 1 } }).eligible).toBe(false);
    expect(
      evaluateAward(t("divisional_manager"), { ...ok, holdersLeft: { manager: 1 }, holdersRight: { manager: 1 } }).eligible
    ).toBe(true);
  });

  it("Shareholder needs no package", () => {
    const r = evaluateAward(t("shareholder"), { ...base, packageId: "little", totalLegPv: 100_000_000, holdersRight: { president: 2 } });
    expect(r.eligible).toBe(true);
  });
});

describe("half PV", () => {
  it("accepts steps of 0.5 and keeps sums exact", async () => {
    const { isPv } = await import("@/lib/money");
    expect([0, 1.5, 25, -1.5].every(isPv)).toBe(true);
    expect([0.1, 1.25, NaN, Infinity, "2"].some(isPv)).toBe(false);
    // 17 × 1.5 PV reaches exactly 25.5 — one pair, 0.5 carried.
    const total = Array.from({ length: 17 }, () => 1.5).reduce((a, b) => a + b, 0);
    expect(total).toBe(25.5);
    expect(matchLegs(total, 25, 25)).toMatchObject({ pairs: 1, carryLeft: 0.5, carryRight: 0 });
  });
});
