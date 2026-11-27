/**
 * The DHI compensation plan, in one place.
 * Every rate shown on the site is read from here, so the plan can never
 * disagree with itself across pages.
 */

export const PV_VALUE = 500; // 1 PV = 500 FCFA
export const PAIR_PV = 25; // a binary pair is 25 PV on each side
/**
 * The volume a pair is paid on: both sides together, 25 + 25 = 50 balanced
 * PV. Binary bonus = balanced PV × 500 × package rate, so one pair pays
 * 50 × 500 × rate (Starter: 25 000 × 10% = 2 500 FCFA).
 */
export const PAIR_BALANCED_PV = PAIR_PV * 2;
export const CURRENCY = "FCFA";

export type PackageId = "little" | "index" | "ring" | "middle" | "thumb";

export type Package = {
  id: PackageId;
  name: string;
  finger: string;
  products: number;
  pv: number;
  amount: number;
  /**
   * Sponsorship commission by generation of the sponsorship line, G1 first.
   * G1 is the person you introduced yourself; G2 is who they introduced, and
   * so on. A package with three entries earns nothing past G3.
   */
  sponsorship: number[];
  direct: number; // G1 sponsorship rate (= sponsorship[0]); money uses the *Bps fields
  binary: number; // bonus per 25 PV pair
  maxPairsPerDay: number; // binary pairs paid per day; the rest stays on the legs
  /** Matching bonus: share of the binary bonus earned by your G1, G2, G3. */
  matching: number[];
  discount: number; // discount on personal purchases
  /**
   * Generational purchase bonus: share of the PV value of product purchases
   * made by your sponsorship line, G1 first. Paid only in a month where your
   * own Auto Ship maintenance is met.
   */
  purchaseGenerations: number[];
  /** Upgrade bonus: paid to the sponsor on the PV difference when someone moves up to this pack. */
  upgrade: number;
  /**
   * Mutual Support Bonus: a member on this pack earns this share of every
   * plan bonus their own sponsor is credited.
   */
  mutualSupport: number;
  /** Registration bonus: FCFA paid to a member on this pack for each person they register. */
  registration: number;
  blurb: string;
  height: number; // relative finger height in the hero, 0-1
};

/** Deepest sponsorship generation any package is paid on. */
export const SPONSORSHIP_GENERATIONS = 10;
/** Deepest generation the matching bonus reaches. */
export const MATCHING_GENERATIONS = 3;

export const PACKAGES: Package[] = [
  {
    id: "little",
    name: "Starter",
    finger: "Little finger",
    products: 1,
    pv: 25,
    amount: 25_600,
    sponsorship: [0.15, 0.03, 0.02],
    direct: 0.15,
    binary: 0.1,
    maxPairsPerDay: 4,
    matching: [],
    discount: 0.1,
    purchaseGenerations: [0.02],
    upgrade: 0.1,
    mutualSupport: 0.01,
    registration: 0,
    blurb: "One product, one position. The smallest way to hold a place in the network.",
    height: 0.58,
  },
  {
    id: "index",
    name: "Booster",
    finger: "Index finger",
    products: 3,
    pv: 75,
    amount: 76_800,
    sponsorship: [0.18, 0.03, 0.02, 0.02],
    direct: 0.18,
    binary: 0.15,
    maxPairsPerDay: 12,
    matching: [],
    discount: 0.15,
    purchaseGenerations: [0.025, 0.01, 0.005],
    upgrade: 0.15,
    mutualSupport: 0.02,
    registration: 0,
    blurb: "Three products. Enough stock to sell while you sponsor your first two people.",
    height: 0.84,
  },
  {
    id: "ring",
    name: "Premium",
    finger: "Ring finger",
    products: 5,
    pv: 125,
    amount: 128_000,
    sponsorship: [0.21, 0.03, 0.02, 0.02, 0.02],
    direct: 0.21,
    binary: 0.18,
    maxPairsPerDay: 36,
    matching: [0.02],
    discount: 0.2,
    purchaseGenerations: [0.03, 0.015, 0.01, 0.005, 0.005],
    upgrade: 0.2,
    mutualSupport: 0.03,
    registration: 0,
    blurb: "Five products, five generations of sponsorship, and the first package with a matching bonus.",
    height: 0.92,
  },
  {
    id: "middle",
    name: "Master",
    finger: "Middle finger",
    products: 16,
    pv: 400,
    amount: 409_600,
    sponsorship: [0.24, 0.03, 0.02, 0.02, 0.02, 0.01, 0.01],
    direct: 0.24,
    binary: 0.19,
    maxPairsPerDay: 108,
    matching: [0.02, 0.01],
    discount: 0.225,
    purchaseGenerations: [0.035, 0.02, 0.015, 0.01, 0.005, 0.005, 0.005],
    upgrade: 0.225,
    mutualSupport: 0.04,
    registration: 0,
    blurb: "Sixteen products. Stock for a shop counter, and sponsorship paid through seven generations.",
    height: 1,
  },
  {
    id: "thumb",
    name: "Infinity",
    finger: "Thumb",
    products: 64,
    pv: 1_000,
    amount: 1_000_000,
    sponsorship: [0.27, 0.04, 0.03, 0.02, 0.015, 0.01, 0.005, 0.005, 0.0025, 0.0025],
    direct: 0.27,
    binary: 0.2,
    maxPairsPerDay: 200,
    matching: [0.02, 0.02, 0.01],
    discount: 0.25,
    purchaseGenerations: [0.04, 0.025, 0.02, 0.015, 0.01, 0.0075, 0.005, 0.005, 0.005, 0.005],
    upgrade: 0.25,
    mutualSupport: 0.05,
    registration: 210,
    blurb: "Sixty-four products and every rate at its ceiling: ten generations of sponsorship, three of matching.",
    height: 0.66,
  },
];

/** Deepest generation the purchase bonus reaches. */
export const PURCHASE_GENERATIONS = 10;

/**
 * Auto Ship: the monthly maintenance. A member whose own product purchases
 * reach `minPv` in a calendar month is "maintained" that month, which unlocks
 * the generational purchase bonus and a Fast Shop window. An Auto Ship basket
 * is limited to `maxPv`.
 */
export const AUTOSHIP = { minPv: 50, maxPv: 100 };

/**
 * Fast Shop: for `hours` after the month's maintenance is reached, a member's
 * product discount goes up by `extra` on top of their package discount.
 * DHI has not published the extra; 5 points is a placeholder the office can
 * change in the admin console.
 */
export const FAST_SHOP = { hours: 24, extra: 0.05 };

/** Everything a package pays on the purchase bonus (Infinity: 13.75%). */
export const purchaseTotal = (p: Package) =>
  Math.round(p.purchaseGenerations.reduce((n, r) => n + r, 0) * 10_000) / 10_000;

/** Everything a package pays across its sponsorship generations (Starter: 20%). */
export const sponsorshipTotal = (p: Package) =>
  Math.round(p.sponsorship.reduce((n, r) => n + r, 0) * 10_000) / 10_000;

export const PACKAGE_BY_ID = Object.fromEntries(
  PACKAGES.map((p) => [p.id, p])
) as Record<PackageId, Package>;

/**
 * Generations are counted with the member as generation 1, so eight
 * generations is the member plus seven levels below: 2 + 4 + ... + 128 = 254
 * people, 255 positions in all. The binary bonus stops at generation 8.
 */
export const GENERATION_LIMIT = 8;
/** Levels below the member that still feed their binary legs. */
export const BINARY_DEPTH = GENERATION_LIMIT - 1;

/** Generations 2-8: the levels below you, each double the one above. */
export const GENERATIONS = Array.from({ length: BINARY_DEPTH }, (_, i) => ({
  level: i + 2,
  people: 2 ** (i + 1),
}));

export const NETWORK_BELOW = GENERATIONS.reduce((n, g) => n + g.people, 0); // 254
export const NETWORK_TOTAL = NETWORK_BELOW + 1; // 255 positions including you

/**
 * The Star bonus volume route: 127 positions a side at 25 PV each, i.e. the
 * same full structure as the 254 people, counted in PV instead.
 */
export const STAR_LEG_PV = (NETWORK_BELOW / 2) * PAIR_PV; // 3 175

/** Package ladder, weakest first. Awards ask for "at least" a package. */
export const PACKAGE_RANK: Record<PackageId, number> = {
  little: 1,
  index: 2,
  ring: 3,
  middle: 4,
  thumb: 5,
};

export type AwardId = "star" | "emerald" | "diamond" | "sapphire";

export type AwardRule = {
  id: AwardId;
  name: string;
  /** French display name, as used in the member portal. */
  nameFr: string;
  stone: string;
  /** Lowest package that qualifies; null means any package. */
  minPackage: PackageId | null;
  /** Active people required within the generation limit. */
  networkPeople: number;
  /**
   * PV accumulated on EACH leg. When set together with `networkPeople`, either
   * one qualifies: the people or the volume.
   */
  legPv: number;
  /** Cash part of the reward, credited to the wallet when the award unlocks. */
  cash: number;
  /** Personally sponsored members who must already hold this award. */
  sponsoredWith: { award: AwardId; count: number } | null;
  /** Group volume: own PV plus downline PV within the generation limit. */
  groupPv: number;
  reward: string[];
  requirement: string;
  detail: string;
};

export const AWARDS: AwardRule[] = [
  {
    id: "star",
    name: "Star",
    nameFr: "Star",
    stone: "#FFB627",
    minPackage: null,
    networkPeople: NETWORK_BELOW,
    legPv: STAR_LEG_PV,
    cash: 100_000,
    sponsoredWith: null,
    groupPv: 0,
    reward: ["1 ordinateur", "100 000 FCFA en espèces"],
    requirement: `${NETWORK_BELOW} people in your lineage, or ${STAR_LEG_PV.toLocaleString("en-US")} PV on each leg`,
    detail: `${NETWORK_BELOW} active people below you, or ${STAR_LEG_PV.toLocaleString("en-US")} PV accumulated on both your left and your right leg — whichever comes first, on any package. Reward: a computer and 100 000 FCFA in cash.`,
  },
  {
    id: "emerald",
    name: "Emerald",
    nameFr: "Émeraude",
    stone: "#12907A",
    minPackage: "ring",
    networkPeople: 0,
    legPv: 0,
    cash: 0,
    sponsoredWith: { award: "star", count: 1 },
    groupPv: 15_000,
    reward: ["Une moto"],
    requirement: "Hold Premium, sponsor 1 Star, accumulate 15 000 PV",
    detail: "Premium package or above, one personally sponsored member at Star, and 15 000 PV. Reward: a motorcycle.",
  },
  {
    id: "diamond",
    name: "Diamond",
    nameFr: "Diamond",
    stone: "#8FA3D9",
    minPackage: "middle",
    networkPeople: 0,
    legPv: 0,
    cash: 0,
    sponsoredWith: { award: "emerald", count: 2 },
    groupPv: 30_000,
    reward: ["Une voiture"],
    requirement: "Hold Master, sponsor 2 Emeralds, accumulate 30 000 PV",
    detail: "Master package or above, two personally sponsored members at Emerald, and 30 000 PV. Reward: a car.",
  },
  {
    id: "sapphire",
    name: "Sapphire",
    nameFr: "Sapphir",
    stone: "#7B4FD6",
    minPackage: "thumb",
    networkPeople: 0,
    legPv: 0,
    cash: 0,
    sponsoredWith: { award: "diamond", count: 4 },
    groupPv: 65_000,
    reward: ["Une maison"],
    requirement: "Hold Infinity, sponsor 4 Diamonds, accumulate 65 000 PV",
    detail: "Infinity package, four personally sponsored members at Diamond, and 65 000 PV. Reward: a house.",
  },
];

export const AWARD_BY_ID = Object.fromEntries(AWARDS.map((a) => [a.id, a])) as Record<
  AwardId,
  AwardRule
>;

/** Marketplace affiliate commission, in basis points of the sale (800 = 8%). */
export const AFFILIATE_BPS = 800;

/**
 * Fast Cumulation: unlocked once the structure is complete through the 8th
 * generation. The payout is not published; it stays 0 (qualification is
 * still recorded) until DHI sets it in the admin configuration.
 */
export const FAST_CUMULATION = { people: NETWORK_BELOW, amount: 0 };

/** Money helpers -------------------------------------------------------- */

export const pvToFcfa = (pv: number) => pv * PV_VALUE;

export const formatFcfa = (n: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 })
    .format(Math.round(n))
    .replace(/ | /g, " ") + " " + CURRENCY;

export const formatPct = (n: number) =>
  `${(n * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

/** How many 25-PV pairs the two legs make. The weaker leg decides. */
export function pairsFrom(leftPv: number, rightPv: number) {
  const pairs = Math.floor(Math.min(leftPv, rightPv) / PAIR_PV);
  const matchedPv = pairs * PAIR_PV;
  return {
    pairs,
    matchedPv,
    carryLeft: leftPv - matchedPv,
    carryRight: rightPv - matchedPv,
    weakerLeg: leftPv === rightPv ? "balanced" : leftPv < rightPv ? "left" : "right",
  } as const;
}

/**
 * Binary earnings for a package given both legs, for one day: pairs over the
 * package's daily ceiling are held on the legs, not paid and not lost.
 */
export function binaryEarnings(pkg: Package, leftPv: number, rightPv: number) {
  const p = pairsFrom(leftPv, rightPv);
  const perPair = pvToFcfa(PAIR_BALANCED_PV) * pkg.binary; // e.g. 25 000 x 18%
  const paidPairs = Math.min(p.pairs, pkg.maxPairsPerDay);
  return { ...p, perPair, paidPairs, heldPairs: p.pairs - paidPairs, total: perPair * paidPairs };
}

/** Direct sponsorship bonus (G1): your rate on the PV value of their package. */
export function directEarnings(sponsor: Package, recruit: Package) {
  const base = pvToFcfa(recruit.pv);
  return { base, rate: sponsor.direct, total: base * sponsor.direct };
}

/** Sponsorship commission for one generation; 0 past the package's depth. */
export function sponsorshipEarnings(earner: Package, recruit: Package, generation: number) {
  const base = pvToFcfa(recruit.pv);
  const rate = earner.sponsorship[generation - 1] ?? 0;
  return { base, rate, total: base * rate };
}

/**
 * The sponsor bonuses that feed the Mutual Support Bonus: the plan's
 * earnings, not award prizes, marketplace commissions or office adjustments.
 */
export const MUTUAL_SUPPORT_SOURCES = [
  "DIRECT_SPONSORSHIP",
  "INDIRECT_SPONSORSHIP",
  "BINARY",
  "MATCHING",
  "GENERATIONAL_PURCHASE",
  "UPGRADE",
] as const;

/** Upgrade bonus: the new pack's rate on the PV difference, paid to the sponsor. */
export function upgradeEarnings(from: Package, to: Package) {
  const pv = Math.max(0, to.pv - from.pv);
  return { pv, base: pvToFcfa(pv), rate: to.upgrade, total: pvToFcfa(pv) * to.upgrade };
}

/** Matching bonus: your rate on a binary bonus earned in your G1-G3. */
export function matchingEarnings(earner: Package, binaryBonus: number, generation: number) {
  const rate = earner.matching[generation - 1] ?? 0;
  return { rate, total: binaryBonus * rate };
}
