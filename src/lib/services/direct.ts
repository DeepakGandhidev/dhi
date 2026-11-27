import type { ClientSession } from "mongoose";
import { Member, type MemberDoc } from "../models";
import { applyBps, pvToFcfaExact } from "../money";
import { formatFcfa, type PackageId } from "../plan";
import { notify } from "./notifications";
import { getRules } from "./rules";
import { recordBonus } from "./wallet";

/**
 * Direct sponsorship bonus: the sponsor's package rate on the FCFA value of
 * the PV in the package their recruit bought.
 *   Premium sponsor, Booster recruit (75 PV): 75 × 500 × 21% = 7 875 FCFA
 */
export function directBonus(recruitPv: number, pvValue: number, sponsorDirectBps: number) {
  return applyBps(pvToFcfaExact(recruitPv, pvValue), sponsorDirectBps);
}

/**
 * Indirect sponsorship: the same package purchase also pays the sponsorship
 * line above the direct sponsor. G2 is the sponsor's sponsor, G3 the one above
 * that, and so on. Each upline is paid the rate their OWN package gives for
 * that generation, so a Starter (three generations) earns nothing from G4.
 *   Premium at G2, Booster recruit (75 PV): 75 × 500 × 3% = 1 125 FCFA
 * This follows who introduced whom, not where anyone sits in the binary tree.
 */
export async function payGenerationBonuses(
  recruit: Pick<MemberDoc, "memberCode" | "fullName" | "packageId">,
  directSponsor: string,
  orderId: string,
  session: ClientSession
) {
  const rules = await getRules(session);
  const recruitPkg = rules.packages[recruit.packageId as PackageId];
  const deepest = Math.max(...Object.values(rules.packages).map((p) => p.generationBps.length)) + 1;
  const seen = new Set([recruit.memberCode, directSponsor]);
  let below = directSponsor;
  const paid = [];

  for (let generation = 2; generation <= deepest; generation++) {
    const link = await Member.findOne({ memberCode: below })
      .select("sponsorCode")
      .session(session)
      .lean<Pick<MemberDoc, "sponsorCode">>();
    const code = link?.sponsorCode;
    if (!code || seen.has(code)) break;
    seen.add(code);
    below = code;

    const upline = await Member.findOne({ memberCode: code })
      .select("memberCode packageId status")
      .session(session)
      .lean<Pick<MemberDoc, "memberCode" | "packageId" | "status">>();
    if (!upline) break;
    if (upline.status === "suspended") continue;

    const pkg = rules.packages[upline.packageId as PackageId];
    const rateBps = pkg.generationBps[generation - 2] ?? 0;
    if (rateBps === 0) continue;
    const amount = directBonus(recruitPkg.pv, rules.pvValue, rateBps);
    if (amount === 0) continue;
    const active = upline.status === "active";

    const entry = await recordBonus(
      {
        member: upline.memberCode,
        type: "INDIRECT_SPONSORSHIP",
        amount,
        pv: recruitPkg.pv,
        rateBps,
        status: active ? "approved" : "pending",
        sourceType: "member",
        sourceId: recruit.memberCode,
        fromMember: recruit.memberCode,
        generation,
        details: {
          order: orderId,
          generation,
          recruitPackage: recruit.packageId,
          recruitPv: recruitPkg.pv,
          pvValue: rules.pvValue,
          earnerPackage: upline.packageId,
          pendingReason: active ? null : "sponsor_inactive",
          rulesVersion: rules.version,
        },
        description: `Parrainage indirect G${generation} : ${recruit.fullName} (${recruitPkg.name}, ${recruitPkg.pv} PV) à ${rateBps / 100} %`,
        key: `indirect:${recruit.memberCode}:${generation}`,
      },
      session
    );
    if (entry) {
      paid.push(entry);
      await notify(
        session,
        upline.memberCode,
        "bonus_earned",
        `Bonus de parrainage indirect (G${generation})`,
        `${recruit.fullName} a activé son pack ${recruitPkg.name} dans votre ${generation}e génération : ${formatFcfa(amount)}${active ? "" : " (en attente de l'activation de votre pack)"}.`,
        "/dashboard/bonus?tab=direct"
      );
    }
  }
  return paid;
}

/**
 * Pays the sponsor when a recruit's package is confirmed. A sponsor whose own
 * package is not yet confirmed earns it as pending; activation approves it.
 */
export async function payDirectBonus(
  recruit: Pick<MemberDoc, "memberCode" | "fullName" | "packageId" | "sponsorCode">,
  orderId: string,
  session: ClientSession
) {
  if (!recruit.sponsorCode) return null;
  const rules = await getRules(session);
  const sponsor = await Member.findOne({ memberCode: recruit.sponsorCode })
    .select("memberCode packageId status")
    .session(session)
    .lean<Pick<MemberDoc, "memberCode" | "packageId" | "status">>();
  if (!sponsor || sponsor.status === "suspended") return null;

  const sponsorPkg = rules.packages[sponsor.packageId as PackageId];
  const recruitPkg = rules.packages[recruit.packageId as PackageId];
  const amount = directBonus(recruitPkg.pv, rules.pvValue, sponsorPkg.directBps);
  const active = sponsor.status === "active";

  const entry = await recordBonus(
    {
      member: sponsor.memberCode,
      type: "DIRECT_SPONSORSHIP",
      amount,
      pv: recruitPkg.pv,
      rateBps: sponsorPkg.directBps,
      status: active ? "approved" : "pending",
      sourceType: "member",
      sourceId: recruit.memberCode,
      fromMember: recruit.memberCode,
      generation: null,
      details: {
        order: orderId,
        recruitPackage: recruit.packageId,
        recruitPv: recruitPkg.pv,
        pvValue: rules.pvValue,
        sponsorPackage: sponsor.packageId,
        pendingReason: active ? null : "sponsor_inactive",
        rulesVersion: rules.version,
      },
      description: `Parrainage direct de ${recruit.fullName} (${recruitPkg.name}, ${recruitPkg.pv} PV) à ${sponsorPkg.directBps / 100} %`,
      key: `direct:${recruit.memberCode}`,
    },
    session
  );

  await payGenerationBonuses(recruit, sponsor.memberCode, orderId, session);

  // Registration bonus ("bonus de saisie"): a flat amount per person
  // registered, for sponsors whose pack carries one (Infinity: 210 FCFA).
  // Paid on the recruit's confirmed package, so an abandoned sign-up pays nothing.
  if (sponsorPkg.registrationBonus > 0) {
    const reg = await recordBonus(
      {
        member: sponsor.memberCode,
        type: "REGISTRATION",
        amount: sponsorPkg.registrationBonus,
        status: active ? "approved" : "pending",
        sourceType: "member",
        sourceId: recruit.memberCode,
        fromMember: recruit.memberCode,
        generation: 1,
        details: {
          order: orderId,
          sponsorPackage: sponsor.packageId,
          pendingReason: active ? null : "sponsor_inactive",
          rulesVersion: rules.version,
        },
        description: `Bonus de saisie : enregistrement de ${recruit.fullName}`,
        key: `registration:${recruit.memberCode}`,
      },
      session
    );
    if (reg) {
      await notify(
        session,
        sponsor.memberCode,
        "bonus_earned",
        "Bonus de saisie",
        `${recruit.fullName} est enregistré : ${formatFcfa(sponsorPkg.registrationBonus)}.`,
        "/dashboard/bonus?tab=other"
      );
    }
  }

  if (entry) {
    await notify(
      session,
      sponsor.memberCode,
      "bonus_earned",
      "Bonus de parrainage direct",
      `${recruit.fullName} a activé son pack ${recruitPkg.name} : ${formatFcfa(amount)}${active ? "" : " (en attente de l'activation de votre pack)"}.`,
      "/dashboard/bonus?tab=direct"
    );
  }
  return entry;
}
