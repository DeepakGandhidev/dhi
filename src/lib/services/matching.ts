import type { ClientSession } from "mongoose";
import { Member, type MemberDoc } from "../models";
import { applyBps } from "../money";
import { formatFcfa, type PackageId } from "../plan";
import { notify } from "./notifications";
import type { Rules } from "./rules";
import { recordBonus } from "./wallet";

/** Matching bonus: the upline's rate on a binary bonus earned below them. */
export function matchingBonus(binaryAmount: number, matchingBps: number) {
  return applyBps(binaryAmount, matchingBps);
}

/**
 * When a member is paid a binary bonus, the people above them in the
 * sponsorship line earn a share of it: G1 is their sponsor, G2 the sponsor's
 * sponsor, G3 the one above. Only packages with a matching rate for that
 * generation are paid (Premium G1, Master G1-G2, Infinity G1-G3).
 *   G1 earns 100 000 FCFA of binary → an eligible sponsor gets 2% = 2 000 FCFA
 * The matching bonus is extra: nothing is taken from the binary bonus itself.
 */
export async function payMatchingBonuses(
  earner: string,
  binary: { amount: number; key: string; id: string },
  rules: Rules,
  session: ClientSession
) {
  if (binary.amount <= 0) return [];
  const deepest = Math.max(...Object.values(rules.packages).map((p) => p.matchingBps.length));
  const seen = new Set([earner]);
  let below = earner;
  const paid = [];

  for (let generation = 1; generation <= deepest; generation++) {
    const link = await Member.findOne({ memberCode: below })
      .select("sponsorCode fullName")
      .session(session)
      .lean<Pick<MemberDoc, "sponsorCode" | "fullName">>();
    const code = link?.sponsorCode;
    if (!code || seen.has(code)) break;
    seen.add(code);
    below = code;

    const upline = await Member.findOne({ memberCode: code })
      .select("memberCode packageId status")
      .session(session)
      .lean<Pick<MemberDoc, "memberCode" | "packageId" | "status">>();
    if (!upline) break;
    // Matching is reserved for members whose own package is confirmed.
    if (upline.status !== "active") continue;

    const pkg = rules.packages[upline.packageId as PackageId];
    const rateBps = pkg.matchingBps[generation - 1] ?? 0;
    if (rateBps === 0) continue;
    const amount = matchingBonus(binary.amount, rateBps);
    if (amount === 0) continue;

    const entry = await recordBonus(
      {
        member: upline.memberCode,
        type: "MATCHING",
        amount,
        rateBps,
        status: "approved",
        sourceType: "binary_match",
        sourceId: binary.id,
        fromMember: earner,
        generation,
        details: {
          generation,
          binaryBonus: binary.amount,
          binaryKey: binary.key,
          earnerPackage: upline.packageId,
          rulesVersion: rules.version,
        },
        description: `Bonus de correspondance G${generation} : ${rateBps / 100} % du bonus binaire de ${earner} (${formatFcfa(binary.amount)})`,
        key: `matching:${binary.key}:${generation}`,
      },
      session
    );
    if (entry) {
      paid.push(entry);
      await notify(
        session,
        upline.memberCode,
        "bonus_earned",
        `Bonus de correspondance (G${generation})`,
        `${rateBps / 100} % du bonus binaire de ${earner} : ${formatFcfa(amount)} crédités.`,
        "/dashboard/bonus?tab=matching"
      );
    }
  }
  return paid;
}
