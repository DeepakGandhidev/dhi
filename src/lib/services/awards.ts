import type { ClientSession } from "mongoose";
import { BinaryVolume, Member, MemberAward, type MemberDoc } from "../models";
import { AWARD_BY_ID, PACKAGE_BY_ID, PACKAGE_RANK, formatFcfa, type AwardId, type PackageId } from "../plan";
import { recordBonus } from "./wallet";
import { downlineFilter } from "./network";
import { notify } from "./notifications";
import { getRules, type AwardThresholds, type Rules } from "./rules";

/**
 * The awards engine. Each award is a set of independent requirements; each
 * one is reported with its own current/required figures, and nothing is
 * averaged. An award unlocks when every requirement is met, and once
 * unlocked it is recorded and never re-evaluated away.
 */

export type Requirement =
  | { kind: "package"; met: boolean; current: PackageId; required: PackageId }
  | { kind: "network"; met: boolean; current: number; required: number; ratio: number; either?: boolean }
  /** PV accumulated on the weaker leg, against the figure needed on each leg. */
  | { kind: "legs"; met: boolean; current: number; required: number; ratio: number; either?: boolean }
  /**
   * Award holders below the member. For "each_leg", `current` is the weaker
   * side's count and `left`/`right` give both.
   */
  | {
      kind: "holders";
      met: boolean;
      award: AwardId;
      scope: "each_leg" | "downline";
      current: number;
      required: number;
      ratio: number;
      left: number;
      right: number;
    }
  /** PV on both legs together, unbalanced. */
  | { kind: "pv"; met: boolean; current: number; required: number; ratio: number };

export type AwardStatus = "unlocked" | "eligible" | "in_progress" | "locked";

export type AwardResult = {
  award: AwardId;
  eligible: boolean;
  status: AwardStatus;
  unlockedAt: Date | null;
  requirements: Requirement[];
  missingRequirements: string[];
  reward: string[];
};

export type AwardInputs = {
  packageId: PackageId;
  /** Only members with a confirmed package can unlock an award. */
  active: boolean;
  activeNetwork: number;
  /** Lifetime PV on the weaker of the two legs. */
  weakerLegPv: number;
  /** Lifetime PV on both legs together. */
  totalLegPv: number;
  /** For each award, how many members on the left / right leg hold it. */
  holdersLeft: Partial<Record<AwardId, number>>;
  holdersRight: Partial<Record<AwardId, number>>;
  unlocked: Partial<Record<AwardId, Date>>;
};

const ratio = (current: number, required: number) =>
  required <= 0 ? 1 : Math.min(1, Math.max(0, current / required));

const fr = (n: number) => n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ");

/** Pure: evaluates one award against a member's figures. */
export function evaluateAward(t: AwardThresholds, input: AwardInputs): AwardResult {
  const requirements: Requirement[] = [];
  const missing: string[] = [];

  if (t.minPackage) {
    const met = PACKAGE_RANK[input.packageId] >= PACKAGE_RANK[t.minPackage];
    requirements.push({ kind: "package", met, current: input.packageId, required: t.minPackage });
    if (!met) missing.push(`Détenir le pack ${PACKAGE_BY_ID[t.minPackage].name} ou supérieur`);
  }
  // People and leg volume are two routes to the same award: either is enough.
  const either = t.networkPeople > 0 && t.legPv > 0;
  if (t.networkPeople > 0) {
    const met = input.activeNetwork >= t.networkPeople;
    requirements.push({
      kind: "network",
      met,
      current: input.activeNetwork,
      required: t.networkPeople,
      ratio: ratio(input.activeNetwork, t.networkPeople),
      ...(either ? { either } : {}),
    });
    if (!met && !either)
      missing.push(`${fr(t.networkPeople - input.activeNetwork)} personnes actives de plus dans votre réseau`);
  }
  if (t.legPv > 0) {
    const met = input.weakerLegPv >= t.legPv;
    requirements.push({
      kind: "legs",
      met,
      current: input.weakerLegPv,
      required: t.legPv,
      ratio: ratio(input.weakerLegPv, t.legPv),
      ...(either ? { either } : {}),
    });
    if (!met && !either)
      missing.push(`${fr(t.legPv - input.weakerLegPv)} PV de plus sur votre jambe la plus faible`);
  }
  if (either && input.activeNetwork < t.networkPeople && input.weakerLegPv < t.legPv) {
    missing.push(
      `${fr(t.networkPeople - input.activeNetwork)} personnes actives de plus, ou ${fr(t.legPv - input.weakerLegPv)} PV de plus sur votre jambe la plus faible`
    );
  }
  if (t.holders) {
    const h = t.holders;
    const left = input.holdersLeft[h.award] ?? 0;
    const right = input.holdersRight[h.award] ?? 0;
    const current = h.scope === "each_leg" ? Math.min(left, right) : left + right;
    const met = current >= h.count;
    requirements.push({
      kind: "holders",
      met,
      award: h.award,
      scope: h.scope,
      current,
      required: h.count,
      ratio: ratio(current, h.count),
      left,
      right,
    });
    if (!met) {
      const name = AWARD_BY_ID[h.award].nameFr;
      if (h.scope === "each_leg") {
        const need = [left < h.count ? "à gauche" : null, right < h.count ? "à droite" : null].filter(Boolean).join(" et ");
        missing.push(`${h.count} ${name} qualifié${h.count > 1 ? "s" : ""} ${need}`);
      } else {
        const n = h.count - current;
        missing.push(`${n} ${name} de plus dans votre réseau`);
      }
    }
  }
  if (t.totalPv > 0) {
    const met = input.totalLegPv >= t.totalPv;
    requirements.push({
      kind: "pv",
      met,
      current: input.totalLegPv,
      required: t.totalPv,
      ratio: ratio(input.totalLegPv, t.totalPv),
    });
    if (!met) missing.push(`Cumuler ${fr(t.totalPv - input.totalLegPv)} PV supplémentaires`);
  }

  const isEither = (r: Requirement) => "either" in r && r.either === true;
  const alternatives = requirements.filter(isEither);
  const eligible =
    requirements.filter((r) => !isEither(r)).every((r) => r.met) &&
    (alternatives.length === 0 || alternatives.some((r) => r.met));
  const unlockedAt = input.unlocked[t.id] ?? null;
  const packageBlocked = requirements.some((r) => r.kind === "package" && !r.met);
  const anyProgress = requirements.some((r) =>
    r.kind === "package" ? r.met : r.current > 0
  );
  const status: AwardStatus = unlockedAt
    ? "unlocked"
    : eligible
      ? "eligible"
      : packageBlocked
        ? "locked"
        : anyProgress
          ? "in_progress"
          : "locked";

  return {
    award: t.id,
    eligible,
    status,
    unlockedAt,
    requirements,
    missingRequirements: unlockedAt ? [] : missing,
    reward: t.reward,
  };
}

/** Gathers a member's figures from the database. */
export async function loadAwardInputs(
  memberCode: string,
  session?: ClientSession,
  rules?: Rules
): Promise<AwardInputs | null> {
  rules ??= await getRules(session);
  const member = await Member.findOne({ memberCode })
    .select("memberCode depth packageId status")
    .session(session ?? null)
    .lean<Pick<MemberDoc, "memberCode" | "depth" | "packageId" | "status">>();
  if (!member) return null;

  const activeNetwork = await Member.countDocuments(
    downlineFilter(member, { levels: rules.binaryDepth, activeOnly: true })
  ).session(session ?? null);
  const legs = await BinaryVolume.findOne({ member: memberCode })
    .select("totalLeft totalRight")
    .session(session ?? null)
    .lean<{ totalLeft: number; totalRight: number }>();

  // Award holders on each side of the placement tree, at any depth.
  const holdersOn = async (leg: "left" | "right") => {
    const codes = (
      await Member.find(downlineFilter(member, { leg }))
        .select("memberCode")
        .session(session ?? null)
        .lean<{ memberCode: string }[]>()
    ).map((m) => m.memberCode);
    if (codes.length === 0) return {};
    const rows = await MemberAward.aggregate<{ _id: AwardId; n: number }>([
      { $match: { member: { $in: codes } } },
      { $group: { _id: "$award", n: { $sum: 1 } } },
    ]).session(session ?? null);
    return Object.fromEntries(rows.map((r) => [r._id, r.n])) as Partial<Record<AwardId, number>>;
  };
  const [holdersLeft, holdersRight] = await Promise.all([holdersOn("left"), holdersOn("right")]);
  const own = await MemberAward.find({ member: memberCode })
    .session(session ?? null)
    .lean();

  return {
    packageId: member.packageId as PackageId,
    active: member.status === "active",
    activeNetwork,
    weakerLegPv: Math.max(0, Math.min(legs?.totalLeft ?? 0, legs?.totalRight ?? 0)),
    totalLegPv: Math.max(0, (legs?.totalLeft ?? 0) + (legs?.totalRight ?? 0)),
    holdersLeft,
    holdersRight,
    unlocked: Object.fromEntries(own.map((a) => [a.award, a.unlockedAt])),
  };
}

export async function calculateMemberAwards(memberCode: string, session?: ClientSession) {
  const rules = await getRules(session);
  const input = await loadAwardInputs(memberCode, session, rules);
  if (!input) return null;
  return {
    inputs: input,
    awards: rules.awards.map((t) => evaluateAward(t, input)),
  };
}

/** The member's grade: their highest unlocked award, or null. */
export function gradeOf(awards: AwardResult[]): AwardId | null {
  return [...awards].reverse().find((a) => a.status === "unlocked")?.award ?? null;
}

/**
 * Unlocks every award the member now qualifies for. An unlock can qualify
 * the members above for the next award up, so they are evaluated next.
 */
export async function evaluateAndUnlock(
  memberCode: string,
  session: ClientSession,
  hops = 0
): Promise<AwardId[]> {
  const result = await calculateMemberAwards(memberCode, session);
  if (!result || !result.inputs.active) return [];
  const rules = await getRules(session);
  const unlocked: AwardId[] = [];

  for (const a of result.awards) {
    if (a.status !== "eligible") continue;
    const existing = await MemberAward.findOne({ member: memberCode, award: a.award }).session(session);
    if (existing) continue;
    await MemberAward.create(
      [
        {
          member: memberCode,
          award: a.award,
          evidence: { ...result.inputs, requirements: a.requirements },
        },
      ],
      { session }
    );
    unlocked.push(a.award);
    // The cash part of a reward is paid straight to the wallet, once.
    const cash = rules.awards.find((t) => t.id === a.award)?.cash ?? 0;
    if (cash > 0) {
      await recordBonus(
        {
          member: memberCode,
          type: "AWARD",
          amount: cash,
          status: "approved",
          sourceType: "milestone",
          sourceId: `${memberCode}:${a.award}`,
          details: { award: a.award, requirements: a.requirements, rulesVersion: rules.version },
          description: `Bonus ${AWARD_BY_ID[a.award].nameFr} : ${formatFcfa(cash)} en espèces`,
          key: `award:${memberCode}:${a.award}`,
        },
        session
      );
    }
    await notify(
      session,
      memberCode,
      "award_unlocked",
      `Award ${AWARD_BY_ID[a.award].nameFr} débloqué !`,
      `Récompense : ${a.reward.join(", ")}.${cash > 0 ? ` Les ${formatFcfa(cash)} sont crédités sur votre portefeuille.` : ""} L'équipe DHI vous contactera pour la remise.`,
      "/dashboard/awards"
    );
  }

  if (unlocked.length > 0 && hops < 12) {
    // Higher awards count holders on each side of the placement tree, so
    // every member above this one may now qualify, nearest first.
    const me = await Member.findOne({ memberCode })
      .select("lineage")
      .session(session)
      .lean<{ lineage: { m: string }[] }>();
    for (const step of [...(me?.lineage ?? [])].reverse()) {
      await evaluateAndUnlock(step.m, session, hops + 1);
    }
  }
  return unlocked;
}
