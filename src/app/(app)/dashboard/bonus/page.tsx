import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { BonusEntry, type BonusType } from "@/lib/models";
import { getBinaryState } from "@/lib/services/binary";
import { calculateMemberAwards } from "@/lib/services/awards";
import { getRules } from "@/lib/services/rules";
import { t } from "@/i18n/fr";
import { formatBps, formatDate, formatFcfa, formatNumber, formatPv, formatSignedFcfa } from "@/lib/format";
import type { PackageId } from "@/lib/plan";
import { applyBps } from "@/lib/money";
import { EmptyState, Notice, PageHead, Pager, ProgressBar, StatCard, StatusPill, ui } from "@/components/portal/ui";

export const metadata: Metadata = { title: "Bonus" };
export const dynamic = "force-dynamic";

const TABS = [
  { id: "direct", label: "Parrainage", types: ["DIRECT_SPONSORSHIP", "INDIRECT_SPONSORSHIP"] },
  { id: "binary", label: "Bonus binaire", types: ["BINARY"] },
  { id: "matching", label: "Bonus de correspondance", types: ["MATCHING"] },
  { id: "purchase", label: "Bonus générationnel", types: ["GENERATIONAL_PURCHASE"] },
  { id: "upgrade", label: "Bonus upgrade", types: ["UPGRADE"] },
  { id: "mutual", label: "Bonus d'entraide", types: ["MUTUAL_SUPPORT"] },
  { id: "star", label: "Star Bonus", types: ["AWARD"] },
  { id: "affiliate", label: "Commissions marketplace", types: ["AFFILIATE_COMMISSION"] },
  { id: "stockist", label: "Bonus stockiste", types: ["STOCKIST"] },
  { id: "other", label: "Autres bonus", types: ["REGISTRATION", "ADJUSTMENT"] },
] as const satisfies readonly { id: string; label: string; types: readonly BonusType[] }[];

type Search = Promise<Record<string, string | undefined>>;

export default async function BonusPage({ searchParams }: { searchParams: Search }) {
  const me = await currentMember();
  if (!me) redirect("/login");
  const sp = await searchParams;
  const tab = TABS.find((x) => x.id === sp.tab) ?? TABS[0];
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 15;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const filter = { member: me.memberCode, type: { $in: [...tab.types] } };

  const [rules, items, total, totals, month] = await Promise.all([
    getRules(),
    BonusEntry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * perPage).limit(perPage).lean(),
    BonusEntry.countDocuments(filter),
    BonusEntry.aggregate([{ $match: filter }, { $group: { _id: "$status", total: { $sum: "$amount" }, n: { $sum: 1 } } }]),
    BonusEntry.aggregate([
      { $match: { ...filter, status: { $ne: "reversed" }, createdAt: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: "$amount" }, n: { $sum: 1 } } },
    ]),
  ]);
  const sum = (s: string) => totals.find((x) => x._id === s)?.total ?? 0;
  const pkg = rules.packages[me.packageId as PackageId];

  const extra =
    tab.id === "binary" ? await getBinaryState(me.memberCode) : null;
  const star =
    tab.id === "star"
      ? (await calculateMemberAwards(me.memberCode))?.awards.find((a) => a.award === "star") ?? null
      : null;
  const starPeople = star?.requirements.find((r) => r.kind === "network");
  const starLegs = star?.requirements.find((r) => r.kind === "legs");

  return (
    <div className={ui.page}>
      <PageHead title={t.nav.bonus} sub="Chaque montant est calculé par DHI et enregistré avec son origine." />

      <nav className={ui.tabs} aria-label="Types de bonus">
        {TABS.map((x) => (
          <Link key={x.id} href={`/dashboard/bonus?tab=${x.id}`} className={ui.tab} data-active={x.id === tab.id}>
            {x.label}
          </Link>
        ))}
      </nav>

      <div className={ui.grid4}>
        <StatCard icon="gift" label="Total crédité" value={formatFcfa(sum("approved"))} hint={`${totals.reduce((n, x) => n + x.n, 0)} opérations`} />
        <StatCard icon="refresh" label="En attente" value={formatFcfa(sum("pending"))} tone="gold" />
        <StatCard icon="chart" label="Ce mois-ci" value={formatFcfa(month[0]?.total ?? 0)} hint={`${month[0]?.n ?? 0} opérations`} tone="blue" />
        <StatCard icon="close" label="Annulé" value={formatFcfa(sum("reversed"))} tone="navy" />
      </div>

      {/* How this bonus is calculated */}
      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Calcul</h2>
        {tab.id === "direct" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Pour chaque personne que vous parrainez personnellement, vous recevez{" "}
            <strong>{formatBps(pkg.directBps)}</strong> (votre pack {pkg.name}) de la valeur PV de son
            pack, au moment où son paiement est confirmé. Exemple : un pack{" "}
            {rules.packages.index.name} ({rules.packages.index.pv} PV ={" "}
            {formatFcfa(rules.packages.index.pv * rules.pvValue)}) vous rapporte{" "}
            {formatFcfa(applyBps(rules.packages.index.pv * rules.pvValue, pkg.directBps))}.{" "}
            {pkg.generationBps.length ? (
              <>
                Votre pack est aussi payé sur les générations suivantes de votre lignée de
                parrainage :{" "}
                <strong>{pkg.generationBps.map((bps, i) => `G${i + 2} ${formatBps(bps)}`).join(" · ")}</strong>.
              </>
            ) : null}
          </p>
        ) : tab.id === "purchase" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Une commission sur les achats de produits de votre lignée de parrainage, uniquement si votre{" "}
            <Link href="/dashboard/autoship" className={ui.sectionLink}>Auto Ship</Link> est actif ce mois-ci (
            {rules.autoship.minPv} PV d&apos;achats personnels minimum). Votre pack {pkg.name} :{" "}
            <strong>{pkg.purchaseGenerationBps.map((bps, i) => `G${i + 1} ${formatBps(bps)}`).join(" · ")}</strong>.
            Calcul : PV de l&apos;achat × {rules.pvValue} × votre taux. Sans Auto Ship, le bonus reste en attente
            jusqu&apos;à la fin du mois, puis il est annulé.
          </p>
        ) : tab.id === "upgrade" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Quand un membre que vous avez parrainé passe à un pack supérieur, vous recevez un bonus sur la différence
            de PV, au taux du pack atteint :{" "}
            {(["little", "index", "ring", "middle", "thumb"] as const)
              .map((id) => `${rules.packages[id].name} ${formatBps(rules.packages[id].upgradeBps)}`)
              .join(" · ")}
            . Exemple : {rules.packages.index.name} → {rules.packages.ring.name}, {rules.packages.ring.pv - rules.packages.index.pv} PV
            de différence × {rules.pvValue} × {formatBps(rules.packages.ring.upgradeBps)} ={" "}
            {formatFcfa(applyBps((rules.packages.ring.pv - rules.packages.index.pv) * rules.pvValue, rules.packages.ring.upgradeBps))}.
          </p>
        ) : tab.id === "mutual" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Amour &amp; travail d&apos;équipe : chaque fois que votre parrain est crédité d&apos;un bonus du plan
            (parrainage, binaire, correspondance, générationnel, upgrade), vous recevez{" "}
            <strong>{formatBps(pkg.mutualSupportBps)}</strong> de ce bonus avec votre pack {pkg.name}. Rien n&apos;est
            retiré à votre parrain. Exemple : votre parrain reçoit {formatFcfa(100_000)}, vous recevez{" "}
            {formatFcfa(applyBps(100_000, pkg.mutualSupportBps))}.
          </p>
        ) : tab.id === "matching" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            {pkg.matchingBps.length ? (
              <>
                Chaque fois qu&apos;un membre de votre lignée de parrainage reçoit un bonus binaire,
                vous recevez un pourcentage de ce bonus :{" "}
                <strong>{pkg.matchingBps.map((bps, i) => `G${i + 1} ${formatBps(bps)}`).join(" · ")}</strong>{" "}
                (votre pack {pkg.name}). Exemple : un filleul direct reçoit{" "}
                {formatFcfa(100_000)} de bonus binaire, vous recevez{" "}
                {formatFcfa(applyBps(100_000, pkg.matchingBps[0]))}.
              </>
            ) : (
              <>
                Le bonus de correspondance est réservé aux packs {rules.packages.ring.name},{" "}
                {rules.packages.middle.name} et {rules.packages.thumb.name}. Votre pack {pkg.name}{" "}
                n&apos;y donne pas droit.
              </>
            )}
          </p>
        ) : tab.id === "binary" && extra ? (
          <div className={ui.formGrid}>
            <div className={ui.grid4}>
              <StatCard icon="network" label="PV gauche (report)" value={formatPv(extra.carryLeft)} hint={`Cumul ${formatNumber(extra.totalLeft)}`} />
              <StatCard icon="network" label="PV droite (report)" value={formatPv(extra.carryRight)} hint={`Cumul ${formatNumber(extra.totalRight)}`} tone="blue" />
              <StatCard icon="check" label="PV appariés" value={formatPv(extra.matchedPv)} hint={`${extra.pairs} paires`} tone="gold" />
              <StatCard icon="pv" label="Pourcentage" value={formatBps(pkg.binaryBps)} hint={`${formatFcfa(applyBps(rules.pairPv * 2 * rules.pvValue, pkg.binaryBps))} par paire`} tone="purple" />
            </div>
            <p className={ui.pageSub} style={{ margin: 0 }}>
              {rules.pairPv} PV à gauche + {rules.pairPv} PV à droite = 1 paire = {rules.pairPv * 2} PV
              équilibrés. Bonus = PV équilibrés × {rules.pvValue} × {formatBps(pkg.binaryBps)}. Seules les paires
              complètes sont payées ; le volume non apparié reste en report sur sa branche. Seul le
              volume des {rules.generationLimit} premières générations compte. Votre pack {pkg.name}{" "}
              est payé sur {pkg.maxPairsPerDay} paires par jour au maximum ; les paires au-delà
              restent en report et sont payées les jours suivants.
            </p>
          </div>
        ) : tab.id === "star" && star ? (
          <div className={ui.formGrid}>
            {starPeople && starPeople.kind === "network" ? (
              <ProgressBar
                label="Personnes dans votre lignée (8 générations)"
                value={`${formatNumber(starPeople.current)} / ${formatNumber(starPeople.required)}`}
                ratio={starPeople.ratio}
                tone="purple"
              />
            ) : null}
            {starLegs && starLegs.kind === "legs" ? (
              <ProgressBar
                label="ou PV cumulés sur chaque branche (branche la plus faible)"
                value={`${formatNumber(starLegs.current)} / ${formatNumber(starLegs.required)} PV`}
                ratio={starLegs.ratio}
              />
            ) : null}
            {star.unlockedAt ? (
              <Notice tone="green" icon="check" title="Star Bonus débloqué">
                Atteint le {formatDate(star.unlockedAt)}. Récompense : {star.reward.join(" + ")}.
              </Notice>
            ) : (
              <p className={ui.pageSub} style={{ margin: 0 }}>
                Le Star Bonus est versé automatiquement dès que vous remplissez l&apos;une des deux
                conditions : {formatNumber(starPeople?.required ?? 254)} personnes dans votre lignée, ou{" "}
                {formatNumber(starLegs?.required ?? 3175)} PV cumulés à gauche et à droite. Récompense :{" "}
                {star.reward.join(" + ")}.
              </p>
            )}
          </div>
        ) : tab.id === "stockist" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Le bonus de votre niveau stockiste sur les produits déstockés, en attente jusqu&apos;à la confirmation de DHI.{" "}
            <Link href="/dashboard/stockiste" className={ui.sectionLink}>Mon back office stockiste</Link>
          </p>
        ) : tab.id === "affiliate" ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Partagez un produit de la marketplace avec votre lien. Vous touchez{" "}
            <strong>{formatBps(rules.affiliateBps)}</strong> du montant payé (taux propre à certains
            produits). La commission est <em>en attente</em> dès le paiement, puis{" "}
            <em>créditée</em> à la livraison ; elle est annulée si la commande est remboursée.{" "}
            <Link href="/dashboard/affiliation" className={ui.sectionLink}>Mes performances</Link>
          </p>
        ) : (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Bonus de saisie ({formatFcfa(rules.packages.thumb.registrationBonus)} par personne enregistrée, pack{" "}
            {rules.packages.thumb.name}) et ajustements effectués par DHI,
            chacun avec son motif.
          </p>
        )}
      </section>

      {/* History */}
      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Historique</h2>
        {items.length === 0 ? (
          <EmptyState icon="gift">{t.empty.bonuses}</EmptyState>
        ) : (
          <div className={ui.list}>
            {items.map((b) => {
              const d = b.details as Record<string, number | string | null>;
              return (
                <div key={String(b._id)} className={ui.row}>
                  <div>
                    <div className={ui.rowTitle}>{b.description}</div>
                    <div className={ui.rowMeta}>
                      <span>{formatDate(b.createdAt)}</span>
                      <StatusPill status={b.status} />
                      {b.rateBps ? <span>{formatBps(b.rateBps)}</span> : null}
                      {b.type === "BINARY" ? (
                        <span>
                          G {d.leftBefore} / D {d.rightBefore} PV → {d.pairs} paire(s) = {d.balancedPv ?? Number(d.matchedPv) * 2} PV équilibrés → report G {d.carryLeftAfter} / D {d.carryRightAfter}
                        </span>
                      ) : null}
                      {b.type === "BINARY" && Number(d.pairsHeldByCap) > 0 ? (
                        <span>Plafond journalier : {d.pairsHeldByCap} paire(s) en report</span>
                      ) : null}
                      {b.type === "MATCHING" ? (
                        <span>
                          G{d.generation} · {formatFcfa(Number(d.binaryBonus))} × {formatBps(b.rateBps)}
                        </span>
                      ) : null}
                      {b.type === "DIRECT_SPONSORSHIP" || b.type === "INDIRECT_SPONSORSHIP" ? (
                        <span>
                          {d.recruitPv} PV × {formatFcfa(Number(d.pvValue))} × {formatBps(b.rateBps)}
                        </span>
                      ) : null}
                      {b.status === "pending" && d.pendingReason === "sponsor_inactive" ? <span>Crédité à l&apos;activation de votre pack</span> : null}
                      {b.status === "pending" && d.pendingReason === "order_undelivered" ? <span>Crédité à la livraison</span> : null}
                      {b.status === "pending" && d.pendingReason === "autoship_inactive" ? <span>Crédité si votre Auto Ship est validé ce mois-ci</span> : null}
                    </div>
                  </div>
                  <div className={`${ui.rowAmount} ${b.status === "reversed" ? ui.neg : ui.pos}`}>
                    {formatSignedFcfa(b.status === "reversed" ? -b.amount : b.amount)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Pager page={page} total={total} perPage={perPage} href={(p) => `/dashboard/bonus?tab=${tab.id}&page=${p}`} />
      </section>
    </div>
  );
}
