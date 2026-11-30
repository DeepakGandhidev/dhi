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
 * Stockist plan. An investor buys stock for the amount of their level; the
 * level's rate is paid on the products they destock, as recorded in their
 * back office. Levels and categories go together, smallest first. The
 * renewal threshold is how much they may destock, as a multiple of their
 * capital, before the capital has to be renewed; null means unlimited.
 */
export type StockistLevelId = "team" | "city" | "region" | "country" | "subregion";
export type StockistLevel = {
  id: StockistLevelId;
  name: string;
  nameFr: string;
  category: string;
  categoryFr: string;
  investment: number;
  rate: number;
  renewal: number | null;
};
export const STOCKIST_LEVELS: StockistLevel[] = [
  { id: "team", name: "Team", nameFr: "Équipe", category: "Discovery", categoryFr: "Découverte", investment: 5_000_000, rate: 0.05, renewal: 1 },
  { id: "city", name: "City", nameFr: "Ville", category: "Essential", categoryFr: "Essentiel", investment: 15_000_000, rate: 0.07, renewal: 1.5 },
  { id: "region", name: "Region", nameFr: "Région", category: "Primo Shop", categoryFr: "Primo Shop", investment: 50_000_000, rate: 0.09, renewal: 2 },
  { id: "country", name: "Country", nameFr: "Pays", category: "Super Shop", categoryFr: "Super Shop", investment: 150_000_000, rate: 0.12, renewal: null },
  { id: "subregion", name: "Sub-region", nameFr: "Sous-région", category: "Wholesaler Shop", categoryFr: "Wholesaler Shop", investment: 460_000_000, rate: 0.14, renewal: null },
];
export const STOCKIST_BY_ID = Object.fromEntries(STOCKIST_LEVELS.map((l) => [l.id, l])) as Record<StockistLevelId, StockistLevel>;
/** From this investment, DHI provides the full support package. */
export const STOCKIST_SUPPORT = {
  from: 15_000_000,
  items: ["Service vehicle", "DHI gadgets: bag, thermos and pen", "Promotional banner (kakemono)", "DHI cap", "Flowers", "Dedicated trainer"],
  itemsFr: ["Véhicule de service", "Gadgets DHI : sac, thermos et stylo", "Kakémono", "Casquette DHI", "Fleurs", "Formateur dédié"],
};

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

export const AWARD_IDS = [
  "star",
  "silver",
  "platinum",
  "gold",
  "emerald",
  "sapphire",
  "diamond",
  "manager",
  "divisional_manager",
  "protocol",
  "president",
  "shareholder",
] as const;
export type AwardId = (typeof AWARD_IDS)[number];

export type AwardTone = "gold" | "green" | "blue" | "purple";

export type AwardRule = {
  id: AwardId;
  name: string;
  /** French display name, as used in the member portal. */
  nameFr: string;
  /** The distinction line from DHI's award program. */
  distinction: string;
  stone: string;
  tone: AwardTone;
  /** Lowest package that qualifies; null means any package. */
  minPackage: PackageId | null;
  /** Active people required within the generation limit. */
  networkPeople: number;
  /**
   * PV accumulated on EACH leg (left and right, balanced). When set together
   * with `networkPeople`, either one qualifies: the people or the volume.
   */
  legPv: number;
  /** PV accumulated on both legs together, without balancing them. */
  totalPv: number;
  /**
   * Members in the downline who must already hold an award. "each_leg": at
   * least `count` on the left AND `count` on the right. "downline": `count`
   * anywhere below, on either side.
   */
  holders: { award: AwardId; count: number; scope: "each_leg" | "downline" } | null;
  /** Cash credited to the wallet automatically when the award unlocks. */
  cash: number;
  /** Value of the reward in FCFA, shown to members; paid by DHI, not credited. */
  value: number;
  reward: string[];
  requirement: string;
  detail: string;
};

const fmt = (n: number) => n.toLocaleString("en-US");

type Ladder = Pick<AwardRule, "id" | "name" | "nameFr" | "distinction" | "stone" | "tone" | "minPackage" | "value" | "reward"> & {
  legPv?: number;
  totalPv?: number;
  holders: AwardRule["holders"];
  rewardEn: string;
};

/** DHI award program, after the Star Bonus: balanced legs up to Manager, total PV from Divisional Manager on. */
const LADDER: Ladder[] = [
  { id: "silver", name: "Silver", nameFr: "Silver", distinction: "Excellence Distinction", stone: "#A9B4C2", tone: "blue", minPackage: "ring", legPv: 10_000, holders: { award: "star", count: 1, scope: "each_leg" }, value: 600_000, reward: ["Une moto (600 000 FCFA)"], rewardEn: "a motorcycle (600,000 FCFA)" },
  { id: "platinum", name: "Platinum", nameFr: "Platinum", distinction: "Prestige Distinction", stone: "#7F8FA6", tone: "blue", minPackage: "index", legPv: 50_000, holders: { award: "silver", count: 1, scope: "each_leg" }, value: 7_000_000, reward: ["Une voiture (7 000 000 FCFA)"], rewardEn: "a car (7,000,000 FCFA)" },
  { id: "gold", name: "Gold", nameFr: "Gold", distinction: "Excellence Distinction", stone: "#E0A526", tone: "gold", minPackage: "middle", legPv: 90_000, holders: { award: "platinum", count: 1, scope: "each_leg" }, value: 15_000_000, reward: ["Un terrain d'une valeur de 15 000 000 FCFA"], rewardEn: "land valued at 15,000,000 FCFA" },
  { id: "emerald", name: "Emerald", nameFr: "Émeraude", distinction: "Prestige Distinction", stone: "#12907A", tone: "green", minPackage: "thumb", legPv: 150_000, holders: { award: "gold", count: 1, scope: "each_leg" }, value: 20_000_000, reward: ["Chèque de 20 000 000 FCFA"], rewardEn: "a 20,000,000 FCFA cheque" },
  { id: "sapphire", name: "Sapphire", nameFr: "Saphir", distinction: "Prestige Distinction", stone: "#3557C9", tone: "blue", minPackage: "thumb", legPv: 500_000, holders: { award: "emerald", count: 1, scope: "each_leg" }, value: 25_000_000, reward: ["Une voiture de luxe (25 000 000 FCFA)"], rewardEn: "a luxury car (25,000,000 FCFA)" },
  { id: "diamond", name: "Diamond", nameFr: "Diamant", distinction: "Supreme Distinction", stone: "#8FC3E6", tone: "blue", minPackage: "thumb", legPv: 1_000_000, holders: { award: "sapphire", count: 1, scope: "each_leg" }, value: 35_000_000, reward: ["Une maison (35 000 000 FCFA)"], rewardEn: "a house (35,000,000 FCFA)" },
  { id: "manager", name: "Manager", nameFr: "Manager", distinction: "Excellence Distinction", stone: "#1F2A5C", tone: "purple", minPackage: "thumb", legPv: 2_000_000, holders: { award: "diamond", count: 1, scope: "each_leg" }, value: 50_000_000, reward: ["Chèque de 50 000 000 FCFA"], rewardEn: "a 50,000,000 FCFA cheque" },
  { id: "divisional_manager", name: "Divisional Manager", nameFr: "Divisional Manager", distinction: "Excellence Distinction", stone: "#5B3FB8", tone: "purple", minPackage: "thumb", totalPv: 5_000_000, holders: { award: "manager", count: 2, scope: "downline" }, value: 100_000_000, reward: ["Bien locatif ou chèque de 100 000 000 FCFA"], rewardEn: "a rental property or a 100,000,000 FCFA cheque" },
  { id: "protocol", name: "Protocol", nameFr: "Protocol", distinction: "Supreme Distinction", stone: "#7B4FD6", tone: "purple", minPackage: "thumb", totalPv: 8_000_000, holders: { award: "divisional_manager", count: 2, scope: "downline" }, value: 0, reward: ["Maison ou appartement meublé"], rewardEn: "a furnished house or apartment" },
  { id: "president", name: "President", nameFr: "Président", distinction: "Excellence Distinction", stone: "#B8862B", tone: "gold", minPackage: "thumb", totalPv: 15_000_000, holders: { award: "protocol", count: 2, scope: "downline" }, value: 450_000_000, reward: ["Chèque de 450 000 000 FCFA"], rewardEn: "a 450,000,000 FCFA cheque" },
  { id: "shareholder", name: "Shareholder", nameFr: "Actionnaire", distinction: "Supreme Distinction", stone: "#171A3A", tone: "gold", minPackage: null, totalPv: 100_000_000, holders: { award: "president", count: 2, scope: "downline" }, value: 1_000_000_000, reward: ["Chèque de 1 000 000 000 FCFA", "10 actions dans tous les projets de l'entreprise"], rewardEn: "a 1,000,000,000 FCFA cheque plus 10 shares in all company projects" },
];

const AWARD_NAME = (id: AwardId) => (id === "star" ? "Star" : LADDER.find((l) => l.id === id)!.name);

export const AWARDS: AwardRule[] = [
  {
    id: "star",
    name: "Star",
    nameFr: "Star",
    distinction: "Star Bonus",
    stone: "#FFB627",
    tone: "gold",
    minPackage: null,
    networkPeople: NETWORK_BELOW,
    legPv: STAR_LEG_PV,
    totalPv: 0,
    holders: null,
    cash: 100_000,
    value: 0,
    reward: ["1 ordinateur portable", "100 000 FCFA en espèces"],
    requirement: `${NETWORK_BELOW} people in your downline, or ${fmt(STAR_LEG_PV)} PV on each leg`,
    detail: `${NETWORK_BELOW} people below you, or ${fmt(STAR_LEG_PV)} PV accumulated on both your left and your right leg — whichever comes first, on any package. Reward: a laptop and 100 000 FCFA in cash.`,
  },
  ...LADDER.map((l): AwardRule => {
    const pkg = l.minPackage ? PACKAGE_BY_ID[l.minPackage].name : null;
    const h = l.holders!;
    const who =
      h.scope === "each_leg"
        ? `${h.count} ${AWARD_NAME(h.award)} on the left and ${h.count} on the right`
        : `${h.count} ${AWARD_NAME(h.award)}s in your downline`;
    const volume = l.legPv ? `${fmt(l.legPv)} PV × 2 (left and right)` : `${fmt(l.totalPv!)} PV accumulated`;
    return {
      id: l.id,
      name: l.name,
      nameFr: l.nameFr,
      distinction: l.distinction,
      stone: l.stone,
      tone: l.tone,
      minPackage: l.minPackage,
      networkPeople: 0,
      legPv: l.legPv ?? 0,
      totalPv: l.totalPv ?? 0,
      holders: l.holders,
      cash: 0,
      value: l.value,
      reward: l.reward,
      requirement: `${pkg ? `Hold ${pkg}, ` : ""}${volume}, ${who}`,
      detail: `${pkg ? `${pkg} package. ` : ""}${volume}${l.legPv ? "" : " — the two sides no longer need to balance"}, and ${who}. Reward: ${l.rewardEn}.`,
    };
  }),
];

export const AWARD_BY_ID = Object.fromEntries(AWARDS.map((a) => [a.id, a])) as Record<
  AwardId,
  AwardRule
>;

/** Marketplace affiliate commission, in basis points of the sale (800 = 8%). */
export const AFFILIATE_BPS = 800;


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
