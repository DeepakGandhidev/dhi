import type { ClientSession } from "mongoose";
import {
  AFFILIATE_BPS,
  AWARDS,
  BINARY_DEPTH,
  FAST_CUMULATION,
  GENERATION_LIMIT,
  AUTOSHIP,
  FAST_SHOP,
  MATCHING_GENERATIONS,
  PACKAGES,
  PURCHASE_GENERATIONS,
  SPONSORSHIP_GENERATIONS,
  PAIR_PV,
  PV_VALUE,
  type AwardId,
  type PackageId,
} from "../plan";
import { toBps, assertBps } from "../money";
import { ConfigChange, PlanConfig } from "../models";
import { BusinessError } from "./tx";

/**
 * The business rules every calculation reads. Defaults come from plan.ts;
 * the admin can override them, and each override is versioned. Every ledger
 * entry records the version it was computed under.
 */
export type PackageRules = {
  id: PackageId;
  name: string;
  pv: number;
  amount: number;
  /** Sponsorship rate on G1, the people the member introduced personally. */
  directBps: number;
  /** Sponsorship rates on G2 onwards, G2 first. Empty past the package's depth. */
  generationBps: number[];
  binaryBps: number;
  /** Binary pairs paid per day; pairs beyond it stay on the legs. 0 = no cap. */
  maxPairsPerDay: number;
  /** Matching bonus rates on the binary bonus of G1, G2, G3. */
  matchingBps: number[];
  discountBps: number;
  /** Generational purchase bonus rates, G1 first. Needs the earner's Auto Ship. */
  purchaseGenerationBps: number[];
  /** Upgrade bonus rate when someone moves up TO this pack, on the PV difference. */
  upgradeBps: number;
  /** Mutual Support: share of the sponsor's credited plan bonuses earned by a G1 on this pack. */
  mutualSupportBps: number;
  /** FCFA per person registered, paid to a sponsor holding this pack (Infinity: 210). */
  registrationBonus: number;
};

export type AwardThresholds = {
  id: AwardId;
  minPackage: PackageId | null;
  networkPeople: number;
  /** PV on each leg; an alternative to `networkPeople` when both are set. */
  legPv: number;
  /** FCFA credited to the wallet when the award unlocks. */
  cash: number;
  sponsoredWith: { award: AwardId; count: number } | null;
  groupPv: number;
  reward: string[];
};

export type Rules = {
  version: number;
  pvValue: number;
  pairPv: number;
  generationLimit: number;
  /** Levels below a member whose volume reaches their legs. */
  binaryDepth: number;
  packages: Record<PackageId, PackageRules>;
  affiliateBps: number;
  /** How long an affiliate cookie attributes sales. */
  affiliateWindowDays: number;
  /** Repeat clicks by one visitor inside this window are not counted. */
  clickDedupeHours: number;
  fastCumulation: { people: number; amount: number };
  awards: AwardThresholds[];
  /** Smallest withdrawal a member can request. */
  minPayout: number;
  /** Monthly maintenance: own product PV needed in a month, and the Auto Ship basket ceiling. */
  autoship: { minPv: number; maxPv: number };
  /** Extra discount for `hours` after the month's maintenance is reached. */
  fastShop: { hours: number; extraBps: number };
};

export function defaultRules(): Rules {
  return {
    version: 0,
    pvValue: PV_VALUE,
    pairPv: PAIR_PV,
    generationLimit: GENERATION_LIMIT,
    binaryDepth: BINARY_DEPTH,
    packages: Object.fromEntries(
      PACKAGES.map((p) => [
        p.id,
        {
          id: p.id,
          name: p.name,
          pv: p.pv,
          amount: p.amount,
          directBps: toBps(p.sponsorship[0] ?? 0),
          generationBps: p.sponsorship.slice(1).map(toBps),
          binaryBps: toBps(p.binary),
          maxPairsPerDay: p.maxPairsPerDay,
          matchingBps: p.matching.map(toBps),
          discountBps: toBps(p.discount),
          purchaseGenerationBps: p.purchaseGenerations.map(toBps),
          upgradeBps: toBps(p.upgrade),
          mutualSupportBps: toBps(p.mutualSupport),
          registrationBonus: p.registration,
        },
      ])
    ) as Record<PackageId, PackageRules>,
    affiliateBps: AFFILIATE_BPS,
    affiliateWindowDays: 30,
    clickDedupeHours: 24,
    fastCumulation: { ...FAST_CUMULATION },
    awards: AWARDS.map((a) => ({
      id: a.id,
      minPackage: a.minPackage,
      networkPeople: a.networkPeople,
      legPv: a.legPv,
      cash: a.cash,
      sponsoredWith: a.sponsoredWith,
      groupPv: a.groupPv,
      reward: a.reward,
    })),
    minPayout: 5_000,
    autoship: { ...AUTOSHIP },
    fastShop: { hours: FAST_SHOP.hours, extraBps: toBps(FAST_SHOP.extra) },
  };
}

const wholePositive = (n: unknown, what: string) => {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) {
    throw new BusinessError(`${what} must be a whole number ≥ 0.`);
  }
  return n;
};

const bpsList = (v: unknown, max: number, what: string) => {
  if (!Array.isArray(v) || v.length > max) {
    throw new BusinessError(`${what} must be a list of at most ${max} rates.`);
  }
  return v.map((x) => assertBps(x as number));
};

/** Merges admin overrides onto the defaults, rejecting anything malformed. */
export function mergeRules(base: Rules, overrides: Record<string, unknown>): Rules {
  const out: Rules = structuredClone(base);
  const o = overrides as Partial<Rules> & {
    packages?: Partial<Record<PackageId, Partial<PackageRules>>>;
    awards?: Partial<AwardThresholds>[];
  };

  if (o.pvValue !== undefined) out.pvValue = wholePositive(o.pvValue, "PV value");
  if (o.pairPv !== undefined) out.pairPv = Math.max(1, wholePositive(o.pairPv, "Pair PV"));
  if (o.generationLimit !== undefined) {
    out.generationLimit = Math.max(2, wholePositive(o.generationLimit, "Generation limit"));
    out.binaryDepth = out.generationLimit - 1;
  }
  if (o.affiliateBps !== undefined) out.affiliateBps = assertBps(o.affiliateBps);
  if (o.affiliateWindowDays !== undefined)
    out.affiliateWindowDays = wholePositive(o.affiliateWindowDays, "Affiliate window");
  if (o.clickDedupeHours !== undefined)
    out.clickDedupeHours = wholePositive(o.clickDedupeHours, "Click window");
  if (o.minPayout !== undefined) out.minPayout = wholePositive(o.minPayout, "Minimum payout");
  if (o.autoship) {
    if (o.autoship.minPv !== undefined) out.autoship.minPv = wholePositive(o.autoship.minPv, "Auto Ship minimum");
    if (o.autoship.maxPv !== undefined) out.autoship.maxPv = wholePositive(o.autoship.maxPv, "Auto Ship maximum");
    if (out.autoship.maxPv < out.autoship.minPv) throw new BusinessError("Auto Ship maximum must be at least the minimum.");
  }
  if (o.fastShop) {
    if (o.fastShop.hours !== undefined) out.fastShop.hours = wholePositive(o.fastShop.hours, "Fast Shop hours");
    if (o.fastShop.extraBps !== undefined) out.fastShop.extraBps = assertBps(o.fastShop.extraBps);
  }
  if (o.fastCumulation) {
    if (o.fastCumulation.people !== undefined)
      out.fastCumulation.people = wholePositive(o.fastCumulation.people, "Fast Cumulation people");
    if (o.fastCumulation.amount !== undefined)
      out.fastCumulation.amount = wholePositive(o.fastCumulation.amount, "Fast Cumulation amount");
  }
  if (o.packages) {
    for (const [id, p] of Object.entries(o.packages)) {
      const target = out.packages[id as PackageId];
      if (!target || !p) continue;
      if (p.pv !== undefined) target.pv = wholePositive(p.pv, `${id} PV`);
      if (p.amount !== undefined) target.amount = wholePositive(p.amount, `${id} price`);
      if (p.directBps !== undefined) target.directBps = assertBps(p.directBps);
      if (p.binaryBps !== undefined) target.binaryBps = assertBps(p.binaryBps);
      if (p.generationBps !== undefined)
        target.generationBps = bpsList(p.generationBps, SPONSORSHIP_GENERATIONS - 1, `${id} generations`);
      if (p.matchingBps !== undefined)
        target.matchingBps = bpsList(p.matchingBps, MATCHING_GENERATIONS, `${id} matching`);
      if (p.maxPairsPerDay !== undefined)
        target.maxPairsPerDay = wholePositive(p.maxPairsPerDay, `${id} pairs per day`);
      if (p.discountBps !== undefined) target.discountBps = assertBps(p.discountBps);
      if (p.upgradeBps !== undefined) target.upgradeBps = assertBps(p.upgradeBps);
      if (p.mutualSupportBps !== undefined) target.mutualSupportBps = assertBps(p.mutualSupportBps);
      if (p.registrationBonus !== undefined)
        target.registrationBonus = wholePositive(p.registrationBonus, `${id} registration bonus`);
      if (p.purchaseGenerationBps !== undefined)
        target.purchaseGenerationBps = bpsList(p.purchaseGenerationBps, PURCHASE_GENERATIONS, `${id} purchase generations`);
    }
  }
  if (Array.isArray(o.awards)) {
    for (const a of o.awards) {
      const target = out.awards.find((x) => x.id === a.id);
      if (!target) continue;
      if (a.networkPeople !== undefined)
        target.networkPeople = wholePositive(a.networkPeople, `${a.id} network`);
      if (a.groupPv !== undefined) target.groupPv = wholePositive(a.groupPv, `${a.id} PV`);
      if (a.legPv !== undefined) target.legPv = wholePositive(a.legPv, `${a.id} leg PV`);
      if (a.cash !== undefined) target.cash = wholePositive(a.cash, `${a.id} cash`);
      if (a.sponsoredWith?.count !== undefined && target.sponsoredWith)
        target.sponsoredWith.count = wholePositive(a.sponsoredWith.count, `${a.id} sponsored`);
      if (Array.isArray(a.reward)) target.reward = a.reward.map(String).slice(0, 6);
    }
  }
  return out;
}

let cache: { rules: Rules; at: number } | null = null;
const TTL_MS = 30_000;

export async function getRules(session?: ClientSession): Promise<Rules> {
  if (!session && cache && Date.now() - cache.at < TTL_MS) return cache.rules;
  const doc = await PlanConfig.findOne({ key: "current" })
    .session(session ?? null)
    .lean();
  const rules = doc
    ? { ...mergeRules(defaultRules(), doc.data ?? {}), version: doc.version }
    : defaultRules();
  if (!session) cache = { rules, at: Date.now() };
  return rules;
}

export function clearRulesCache() {
  cache = null;
}

/** Saves a new overrides document and an immutable copy of it. */
export async function saveRules(
  overrides: Record<string, unknown>,
  by: string,
  session: ClientSession
): Promise<Rules> {
  const merged = mergeRules(defaultRules(), overrides); // throws on bad input
  const current = await PlanConfig.findOne({ key: "current" }).session(session);
  const version = (current?.version ?? 0) + 1;
  await PlanConfig.updateOne(
    { key: "current" },
    { $set: { version, data: overrides, updatedBy: by } },
    { upsert: true, session }
  );
  await ConfigChange.create([{ version, data: overrides, by }], { session });
  clearRulesCache();
  return { ...merged, version };
}
