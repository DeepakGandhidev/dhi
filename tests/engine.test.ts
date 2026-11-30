import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BinaryVolume, BonusEntry, Member, MemberAward, Notification, Order, PvEntry, VolumeEntry, Wallet } from "@/lib/models";
import { activateMember } from "@/lib/services/members";
import { getGenerationStats, getMemberGeneration, getNodeChildren, networkSummary } from "@/lib/services/network";
import { groupPv, personalPv, releaseHeldPairs } from "@/lib/services/binary";
import { calculateMemberAwards } from "@/lib/services/awards";
import { getGenealogy, searchDownline } from "@/lib/services/genealogy";
import { registerMember } from "@/lib/services/members";
import { getWallet, reconcileWallet, requestPayout, setPayoutStatus } from "@/lib/services/wallet";
import { withTx } from "@/lib/services/tx";
import { closeDb, freshDb, getMember, join, joinActive, setRules } from "./helpers";

beforeEach(freshDb);
afterAll(closeDb);

describe("registration and placement", () => {
  it("records the full lineage and each leg", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    const a = await join(root, "left");
    const b = await join(root, "right");
    const c = await join(a, "right");
    const mc = await getMember(c);
    expect(mc!.lineage).toEqual([
      { m: root, leg: "left" },
      { m: a, leg: "right" },
    ]);
    expect(mc!.depth).toBe(2);
    expect((await getMember(b))!.lineage).toEqual([{ m: root, leg: "right" }]);
    expect(await getMemberGeneration(root, c)).toBe(3);
    expect(await getMemberGeneration(b, c)).toBeNull();
  });

  it("spills over into the chosen leg when the slot is taken", async () => {
    const root = await joinActive(undefined);
    const a = await join(root, "left");
    const b = await join(root, "left"); // left taken → under a
    const mb = await getMember(b);
    expect(mb!.placementParent).toBe(a);
    expect(mb!.sponsorCode).toBe(root);
    expect(mb!.lineage[0]).toEqual({ m: root, leg: "left" });
  });

  it("never puts two members in one slot, even when registering concurrently", async () => {
    const root = await joinActive(undefined);
    const codes = await Promise.all(Array.from({ length: 16 }, () => join(root, "left")));
    const placed = await Member.find({ memberCode: { $in: codes } }).lean();
    const slots = placed.map((m) => `${m.placementParent}:${m.position}`);
    expect(new Set(slots).size).toBe(codes.length);
    // No one is their own ancestor.
    for (const m of placed) expect(m.lineage.some((s) => s.m === m.memberCode)).toBe(false);
  });

  it("rejects an unknown sponsor and a second root", async () => {
    await joinActive(undefined);
    await expect(join("DHI-NOPE99")).rejects.toThrow(/No member has that code/);
    await expect(join(undefined)).rejects.toThrow(/sponsor code is required/);
  });

  it("opens a pending package order and pays nothing at registration", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const a = await join(root, "left", "index");
    const order = await Order.findOne({ buyer: a, kind: "package" }).lean();
    expect(order!.total).toBe(76_800);
    expect(order!.paymentStatus).toBe("pending");
    expect(await BonusEntry.countDocuments({ member: root })).toBe(0);
    expect(await Notification.countDocuments({ member: root, type: "new_referral" })).toBe(1);
  });
});

describe("activation, PV and direct sponsorship", () => {
  it("credits package PV and pays the sponsor's direct bonus", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const a = await join(root, "left", "index");
    await activateMember(a, "office", "MOMO-123");

    expect(await personalPv(a)).toBe(75);
    const bonus = await BonusEntry.findOne({ member: root, type: "DIRECT_SPONSORSHIP" }).lean();
    expect(bonus!.amount).toBe(7_875); // 75 × 500 × 21%
    expect(bonus!.status).toBe("approved");
    expect(bonus!.fromMember).toBe(a);
    expect(bonus!.rateBps).toBe(2100);
    expect((await getWallet(root)).available).toBe(7_875);
  });

  it("cannot activate twice or pay the direct bonus twice", async () => {
    const root = await joinActive(undefined);
    const a = await join(root, "left");
    await activateMember(a, "office");
    await expect(activateMember(a, "office")).rejects.toThrow(/déjà actif/);
    expect(await BonusEntry.countDocuments({ type: "DIRECT_SPONSORSHIP" })).toBe(1);
    expect(await PvEntry.countDocuments({ member: a })).toBe(1);
  });

  it("holds an inactive sponsor's bonus as pending until their own package is confirmed", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    const s = await join(root, "left", "ring"); // sponsor, not yet paid
    const r = await join(s, "left", "little");
    await activateMember(r, "office");
    let bonus = await BonusEntry.findOne({ member: s, type: "DIRECT_SPONSORSHIP" }).lean();
    expect(bonus!.status).toBe("pending");
    expect((await getWallet(s)).pending).toBe(bonus!.amount);

    await activateMember(s, "office");
    bonus = await BonusEntry.findOne({ member: s, type: "DIRECT_SPONSORSHIP" }).lean();
    expect(bonus!.status).toBe("approved");
    // Plus 3% Mutual Support on root's direct bonus for s, credited once s is active.
    const support = await BonusEntry.findOne({ member: s, type: "MUTUAL_SUPPORT" }).lean();
    expect(support!.amount).toBe(506); // 3% of 125 × 500 × 27% = 16 875
    expect(await getWallet(s)).toMatchObject({ pending: 0, available: bonus!.amount + support!.amount });
  });
});

describe("binary bonus", () => {
  it("matches left and right volume at the sponsor's package rate and carries the rest", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const l = await joinActive(root, "left", "index"); // 75 PV left
    let bv = await BinaryVolume.findOne({ member: root }).lean();
    expect(bv).toMatchObject({ carryLeft: 75, carryRight: 0, pairs: 0 });

    await joinActive(root, "right", "little"); // 25 PV right → 1 pair
    bv = await BinaryVolume.findOne({ member: root }).lean();
    expect(bv).toMatchObject({ carryLeft: 50, carryRight: 0, matchedPv: 25, pairs: 1 });

    const bin = await BonusEntry.findOne({ member: root, type: "BINARY" }).lean();
    expect(bin!.amount).toBe(4500); // (25 + 25) × 500 × 18%
    expect(bin!.details).toMatchObject({ leftBefore: 75, rightBefore: 25, matchedPv: 25, carryLeftAfter: 50, carryRightAfter: 0 });

    // The carried 50 PV is still there for the next right-side volume.
    await joinActive(root, "right", "index"); // +75 right → 2 more pairs, carry 0 / 25
    bv = await BinaryVolume.findOne({ member: root }).lean();
    expect(bv).toMatchObject({ carryLeft: 0, carryRight: 25, matchedPv: 75, pairs: 3 });
    void l;
  });

  it("does not pay an inactive member, then matches their carry at activation", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    const p = await join(root, "left", "ring"); // pending
    await joinActive(p, "left", "little");
    await joinActive(p, "right", "little");
    expect(await BonusEntry.countDocuments({ member: p, type: "BINARY" })).toBe(0);
    expect(await BinaryVolume.findOne({ member: p }).lean()).toMatchObject({ carryLeft: 25, carryRight: 25 });

    await activateMember(p, "office");
    expect(await BonusEntry.countDocuments({ member: p, type: "BINARY" })).toBe(1);
  });

  it("stops at the 8th generation", async () => {
    const root = await joinActive(undefined, "left", "ring");
    // A single chain down the left: generations 2..9 below root.
    let parent = root;
    const chain: string[] = [];
    for (let i = 0; i < 8; i++) {
      parent = await join(parent, "left", "little");
      chain.push(parent);
    }
    await activateMember(chain[6], "office"); // generation 8
    await activateMember(chain[7], "office"); // generation 9

    const fromGen8 = await VolumeEntry.findOne({ member: root, fromMember: chain[6] }).lean();
    expect(fromGen8!.generation).toBe(8);
    expect(await VolumeEntry.exists({ member: root, fromMember: chain[7] })).toBeNull();
    // Generation 9 still reaches everyone within 7 levels of it.
    expect(await VolumeEntry.exists({ member: chain[0], fromMember: chain[7] })).not.toBeNull();

    const stats = await getGenerationStats(root);
    expect(stats!.generations.map((g) => g.memberCount)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(stats!.currentGeneration).toBe(8);
    expect(stats!.beyondLimit).toBe(1);
    expect(stats!.generations.find((g) => g.generation === 8)!.pv).toBe(25);
  });
});

describe("indirect sponsorship by generation", () => {
  it("pays each upline its own package's rate for that generation, and stops at the package's depth", async () => {
    // Sponsorship line: top (Infinity) → a (Premium) → b (Starter) → c (Starter) → d (Booster)
    const top = await joinActive(undefined, "left", "thumb");
    const a = await joinActive(top, "left", "ring");
    const b = await joinActive(a, "left", "little");
    const c = await joinActive(b, "left", "little");
    const d = await joinActive(c, "left", "index"); // 75 PV = 37 500 FCFA

    const from = (member: string, recruit: string) =>
      BonusEntry.findOne({ member, fromMember: recruit, type: { $in: ["DIRECT_SPONSORSHIP", "INDIRECT_SPONSORSHIP"] } }).lean();

    expect(await from(c, d)).toMatchObject({ type: "DIRECT_SPONSORSHIP", amount: 5_625, rateBps: 1500 }); // G1 15%
    expect(await from(b, d)).toMatchObject({ type: "INDIRECT_SPONSORSHIP", generation: 2, amount: 1_125, rateBps: 300 });
    expect(await from(a, d)).toMatchObject({ type: "INDIRECT_SPONSORSHIP", generation: 3, amount: 750, rateBps: 200 });
    expect(await from(top, d)).toMatchObject({ type: "INDIRECT_SPONSORSHIP", generation: 4, amount: 750, rateBps: 200 });

    // One more level: b is now G4 of the recruit, and Starter stops at G3.
    const e = await joinActive(d, "left", "little"); // 25 PV = 12 500 FCFA
    expect(await from(d, e)).toMatchObject({ amount: 2_250, rateBps: 1800 }); // Booster G1 18%
    expect(await from(c, e)).toMatchObject({ generation: 2, amount: 375 });
    expect(await from(b, e)).toMatchObject({ generation: 3, amount: 250 });
    expect(await from(a, e)).toMatchObject({ generation: 4, amount: 250 }); // Premium G4 2%
    expect(await from(top, e)).toMatchObject({ generation: 5, amount: 187, rateBps: 150 }); // 187.5 floored

    const f = await joinActive(e, "left", "little");
    expect(await from(b, f)).toBeNull(); // G4 for a Starter: nothing
    expect(await from(a, f)).toMatchObject({ generation: 5, amount: 250 }); // Premium's last generation
    expect(await getWallet(top)).toEqual(await reconcileWallet(top));
  });

  it("is paid once, and held as pending for an upline whose package is not confirmed", async () => {
    const top = await joinActive(undefined, "left", "thumb");
    const a = await join(top, "left", "ring"); // not yet paid
    const b = await joinActive(a, "left", "little");
    await joinActive(b, "left", "little");
    const g2 = await BonusEntry.findOne({ member: a, type: "INDIRECT_SPONSORSHIP" }).lean();
    expect(g2).toMatchObject({ status: "pending", generation: 2, amount: 375 });
    await activateMember(a, "office");
    expect((await BonusEntry.findOne({ _id: g2!._id }).lean())!.status).toBe("approved");
    expect(await BonusEntry.countDocuments({ member: a, type: "INDIRECT_SPONSORSHIP" })).toBe(1);
  });
});

describe("matching bonus", () => {
  it("pays G1-G3 of the sponsorship line a share of a binary bonus, by package", async () => {
    // top (Infinity) → m (Master) → p (Premium) → x (Premium) → s (Starter)
    const top = await joinActive(undefined, "left", "thumb");
    const m = await joinActive(top, "left", "middle");
    const p = await joinActive(m, "left", "ring");
    const x = await joinActive(p, "left", "ring");
    const s = await joinActive(x, "left", "little");
    await joinActive(x, "right", "little"); // x: 25 / 25 → 1 pair → 50 PV × 500 × 18% = 4 500

    const bin = await BonusEntry.findOne({ member: x, type: "BINARY" }).lean();
    expect(bin!.amount).toBe(4_500);
    const match = (member: string) => BonusEntry.findOne({ member, type: "MATCHING", fromMember: x }).lean();
    expect(await match(p)).toMatchObject({ generation: 1, rateBps: 200, amount: 90, status: "approved" });
    expect(await match(m)).toMatchObject({ generation: 2, rateBps: 100, amount: 45 });
    expect(await match(top)).toMatchObject({ generation: 3, rateBps: 100, amount: 45 });
    // The binary bonus itself is untouched.
    expect((await getWallet(x)).lifetime).toBeGreaterThanOrEqual(4_500);

    // s (Starter) earns a pair too; its sponsor x is Premium → G1 only, and s itself never matches.
    await joinActive(s, "left", "little");
    await joinActive(s, "right", "little");
    expect(await BonusEntry.countDocuments({ member: s, type: "MATCHING" })).toBe(0);
    const fromS = await BonusEntry.find({ type: "MATCHING", fromMember: s }).lean();
    // s: 1 pair at 10% = 2 500 → x G1 2% = 50, p G2: Premium has no G2, m G3: Master has no G3
    expect(fromS.map((e) => [e.member, e.amount])).toEqual([[x, 50]]);
    expect(await getWallet(p)).toEqual(await reconcileWallet(p));
  });
});

describe("daily pair cap", () => {
  it("pays up to the package's pairs per day and carries the rest to a later day", async () => {
    const root = await joinActive(undefined, "left", "little"); // Starter: 4 pairs a day
    await joinActive(root, "left", "ring"); // 125 PV
    await joinActive(root, "right", "ring"); // 125 PV → 5 pairs waiting

    let bins = await BonusEntry.find({ member: root, type: "BINARY" }).lean();
    expect(bins).toHaveLength(1);
    expect(bins[0].amount).toBe(10_000); // 4 pairs × 50 PV × 500 × 10%
    expect(bins[0].details).toMatchObject({ pairs: 4, pairsHeldByCap: 1, maxPairsPerDay: 4, pairsPaidToday: 4 });
    expect(await BinaryVolume.findOne({ member: root }).lean()).toMatchObject({ carryLeft: 25, carryRight: 25, pairs: 4 });

    // Same day: nothing more is paid, and nothing is lost.
    expect(await releaseHeldPairs(root)).toBeNull();
    expect(await BinaryVolume.findOne({ member: root }).lean()).toMatchObject({ carryLeft: 25, carryRight: 25 });

    // The next day the held pair is paid.
    await BonusEntry.collection.updateOne({ _id: bins[0]._id }, { $set: { createdAt: new Date(Date.now() - 36 * 3600_000) } });
    const late = await releaseHeldPairs(root);
    expect(late!.amount).toBe(2_500);
    bins = await BonusEntry.find({ member: root, type: "BINARY" }).lean();
    expect(bins).toHaveLength(2);
    expect(await BinaryVolume.findOne({ member: root }).lean()).toMatchObject({ carryLeft: 0, carryRight: 0, pairs: 5 });
    expect(await getWallet(root)).toEqual(await reconcileWallet(root));
  });
});

describe("generation stats and network", () => {
  it("counts per generation from the genealogy, and lazily loads children", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const a = await joinActive(root, "left");
    const b = await join(root, "right");
    await joinActive(a, "left");
    await join(a, "right");
    await join(b, "left");

    const stats = await getGenerationStats(root);
    expect(stats!.generations[0]).toMatchObject({ generation: 2, capacity: 2, memberCount: 2, activeCount: 1, complete: true });
    expect(stats!.generations[1]).toMatchObject({ generation: 3, capacity: 4, memberCount: 3, activeCount: 1, complete: false });

    const summary = await networkSummary(root);
    expect(summary).toMatchObject({ total: 5, active: 2, left: 3, right: 2, sponsored: 2 });

    const kids = await getNodeChildren(root, a);
    expect(kids!.map((k) => k.position)).toEqual(["left", "right"]);
    expect(kids![0].generation).toBe(3);
    // A member cannot open someone outside their own downline.
    expect(await getNodeChildren(b, a)).toBeNull();
  });
});

describe("genealogy tree", () => {
  it("shows counts per leg, empty slots, jumps, and stays inside the viewer's downline", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const a = await joinActive(root, "left", "little");
    const b = await joinActive(root, "right", "little");
    const c = await joinActive(root, "left", "little"); // spills under a, left
    const g = await getGenealogy(root, root);
    expect(g!.root.member).toMatchObject({ memberCode: root, left: 2, right: 1, pvLeft: 50, pvRight: 25 });
    const [l, r] = g!.root.children;
    expect(l.kind === "member" && l.member.memberCode).toBe(a);
    expect(r.kind === "member" && r.member.memberCode).toBe(b);
    if (r.kind === "member") expect(r.children[0]).toEqual({ kind: "empty", parent: b, position: "left" });
    expect(g!.bottomLeft).toBe(c);
    expect(g!.bottomRight).toBe(b);
    expect(g!.up).toBeNull();

    // A member sees their own branch and can go back up to themselves, never above.
    expect(await getGenealogy(a, root)).toBeNull();
    const fromA = await getGenealogy(root, a);
    expect(fromA!.up).toBe(root);
    expect((await getGenealogy(a, a))!.up).toBeNull();
    expect((await searchDownline(root, "membre")).length).toBe(3);
    expect(await searchDownline(a, b)).toEqual([]);
  });

  it("registers into the exact empty slot chosen on the tree", async () => {
    const root = await joinActive(undefined, "left", "ring");
    const a = await joinActive(root, "left", "little");
    await joinActive(root, "right", "little");
    const m = await registerMember({
      fullName: "Placé",
      phone: "+228 91 00 0001",
      passwordHash: "x",
      packageId: "little",
      sponsorLeg: "right",
      sponsorCode: root,
      placementCode: a,
    });
    expect(m.placementParent).toBe(a);
    expect(m.position).toBe("right");
    expect(m.sponsorCode).toBe(root);
    // Not allowed outside the sponsor's own network.
    const other = await joinActive(a, "left", "little");
    await expect(
      registerMember({ fullName: "X", phone: "+228 91 00 0002", passwordHash: "x", packageId: "little", sponsorLeg: "left", sponsorCode: other, placementCode: root })
    ).rejects.toThrow(/not in your sponsor/);
  });
});

describe("awards", () => {
  it("unlocks Star from the active network and cascades Silver up the placement line", async () => {
    await setRules({ awards: [{ id: "star", networkPeople: 2 }, { id: "silver", legPv: 50 }] });
    const top = await joinActive(undefined, "left", "ring");
    const l = await joinActive(top, "left", "little");
    const r = await joinActive(top, "right", "little");
    await joinActive(l, "left", "little");
    expect(await MemberAward.exists({ member: l, award: "star" })).toBeNull();
    await joinActive(l, "right", "little");

    expect(await MemberAward.exists({ member: l, award: "star" })).not.toBeNull();
    // The cash part of the Star reward is credited once, automatically.
    const cash = await BonusEntry.find({ member: l, type: "AWARD" }).lean();
    expect(cash.map((c) => [c.amount, c.status])).toEqual([[100_000, "approved"]]);
    // A Star on the left only: no Silver yet.
    expect(await MemberAward.exists({ member: top, award: "silver" })).toBeNull();

    await joinActive(r, "left", "little");
    await joinActive(r, "right", "little");
    // top: Premium ✓, 75 PV on each leg ≥ 50 ✓, one Star left and one right ✓
    expect(await MemberAward.exists({ member: top, award: "silver" })).not.toBeNull();

    const result = await calculateMemberAwards(top);
    expect(result!.awards.find((a) => a.award === "silver")!.status).toBe("unlocked");
    expect(result!.awards.find((a) => a.award === "gold")!.status).toBe("locked"); // needs Master
  });

  it("unlocks Star on leg volume alone, without the people", async () => {
    await setRules({ awards: [{ id: "star", legPv: 100 }] }); // people stay at 254
    const s = await joinActive(undefined, "left", "little");
    await joinActive(s, "left", "ring"); // 125 PV left
    expect(await MemberAward.exists({ member: s, award: "star" })).toBeNull();
    await joinActive(s, "right", "ring"); // 125 PV right → both legs ≥ 100
    expect(await MemberAward.exists({ member: s, award: "star" })).not.toBeNull();
    expect(await BonusEntry.countDocuments({ member: s, type: "AWARD", amount: 100_000 })).toBe(1);
  });

  it("group PV is own PV plus downline volume within the limit", async () => {
    const root = await joinActive(undefined, "left", "ring"); // 125
    await joinActive(root, "left", "index"); // 75
    await joinActive(root, "right", "middle"); // 400
    expect(await groupPv(root)).toBe(600);
  });
});

describe("wallet and payouts", () => {
  it("keeps running balances equal to the ledger", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    await joinActive(root, "left", "ring");
    await joinActive(root, "right", "ring");
    const w = await getWallet(root);
    expect(w).toEqual(await reconcileWallet(root));
    expect(w.available).toBeGreaterThan(0);
  });

  it("holds a withdrawal, then settles it as paid or returns it on failure", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    await joinActive(root, "left", "thumb"); // 1 000 PV × 500 × 27% = 135 000 direct
    const before = await getWallet(root);

    const p1 = await withTx((s) => requestPayout(root, { amount: 100_000, method: "mobile_money", destination: "+22890000000" }, s));
    expect(await getWallet(root)).toMatchObject({ available: before.available - 100_000, locked: 100_000 });
    await withTx((s) => setPayoutStatus(String(p1._id), "paid", "office", s, { providerRef: "TX1" }));
    expect(await getWallet(root)).toMatchObject({ locked: 0, withdrawn: 100_000 });

    const p2 = await withTx((s) => requestPayout(root, { amount: 20_000, method: "mobile_money", destination: "+22890000000" }, s));
    await withTx((s) => setPayoutStatus(String(p2._id), "failed", "office", s, { reason: "Numéro invalide" }));
    expect(await getWallet(root)).toMatchObject({ available: before.available - 100_000, locked: 0 });
    expect(await getWallet(root)).toEqual(await reconcileWallet(root));

    await expect(withTx((s) => setPayoutStatus(String(p1._id), "failed", "office", s))).rejects.toThrow();
  });

  it("refuses more than the available balance, even when requests race", async () => {
    const root = await joinActive(undefined, "left", "thumb");
    await joinActive(root, "left", "index"); // 75 × 500 × 27% = 10 125, plus the 210 F registration bonus
    const { available } = await getWallet(root);
    expect(available).toBe(10_335);
    const tries = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        withTx((s) => requestPayout(root, { amount: 6_000, method: "mobile_money", destination: "+22890000000" }, s))
      )
    );
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    const w = await Wallet.findOne({ member: root }).lean();
    expect(w!.available).toBe(4_335);
  });
});
