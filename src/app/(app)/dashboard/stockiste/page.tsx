import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { stockistOverview } from "@/lib/services/stockist";
import { formatBps, formatDateTime, formatFcfa, formatNumber } from "@/lib/format";
import { STOCKIST_LEVELS, STOCKIST_SUPPORT } from "@/lib/plan";
import { DestockForm } from "@/components/portal/DestockForm";
import { EmptyState, Notice, PageHead, ProgressBar, StatCard, StatusPill, ui } from "@/components/portal/ui";

export const metadata: Metadata = { title: "Stockiste" };
export const dynamic = "force-dynamic";

const MOVE = { delivery: "Livraison DHI", destock: "Déstockage" } as const;
const STATUS = { recorded: "Enregistrée", pending: "En attente", confirmed: "Confirmé", rejected: "Refusé" } as const;

export default async function StockistPage() {
  const me = await currentMember();
  if (!me) redirect("/login");
  const o = await stockistOverview(me.memberCode);

  if (!o) {
    return (
      <div className={ui.page}>
        <PageHead title="Compte stockiste" sub="Investissez, déstockez les produits DHI et touchez le bonus de votre niveau." />
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Les 5 niveaux stockiste</h2>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Niveau</th><th>Catégorie</th><th className={ui.num}>Investissement</th><th className={ui.num}>Bonus</th><th>Renouvellement</th></tr>
              </thead>
              <tbody>
                {STOCKIST_LEVELS.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.nameFr}</strong></td>
                    <td>{l.categoryFr}</td>
                    <td className={ui.num}>{formatFcfa(l.investment)}</td>
                    <td className={ui.num}>{Math.round(l.rate * 1000) / 10} %</td>
                    <td>{l.renewal === null ? "Illimité" : `${l.renewal * 100} % du capital`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={ui.pageSub}>
            À partir de {formatFcfa(STOCKIST_SUPPORT.from)} : {STOCKIST_SUPPORT.itemsFr.join(", ").toLowerCase()}.
          </p>
        </section>
        <EmptyState icon="box" action={<Link href="/stockist" className={`${ui.btn} ${ui.btnNavy}`}>Voir le plan stockiste</Link>}>
          Vous n&apos;avez pas encore de compte stockiste. Contactez le bureau DHI pour investir : votre compte et votre back
          office seront ouverts ici dès la réception de votre investissement.
        </EmptyState>
      </div>
    );
  }

  const { account, level, cycle } = o;
  return (
    <div className={ui.page}>
      <PageHead
        title={`Stockiste ${level.nameFr} · ${level.categoryFr}`}
        sub={`Capital ${formatFcfa(account.capital)} · bonus ${formatBps(o.rateBps)} sur les produits déstockés, confirmés par DHI.`}
      />
      {account.status !== "active" ? <Notice tone="red">Votre compte stockiste est suspendu. Contactez le bureau DHI.</Notice> : null}

      <div className={ui.grid4}>
        <StatCard icon="box" label="Valeur du stock" value={formatFcfa(o.stockValue)} hint={`${o.stock.reduce((n, h) => n + h.qty, 0)} articles`} tone="blue" />
        <StatCard icon="truck" label="Déstocké confirmé" value={formatFcfa(o.destockConfirmed)} hint={`${formatFcfa(o.destockPending)} en attente`} tone="navy" />
        <StatCard icon="gift" label="Bonus stockiste crédité" value={formatFcfa(o.bonusConfirmed)} hint={`${formatFcfa(o.bonusPending)} en attente`} tone="green" />
        <StatCard icon="refresh" label="Renouvellements" value={formatNumber(account.renewals)} hint={`Cycle depuis le ${formatDateTime(account.cycleStart)}`} tone="gold" />
      </div>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Seuil de renouvellement du capital</h2>
        {cycle.limit === null ? (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Catégorie {level.categoryFr} : déstockage illimité. {formatFcfa(cycle.destocked)} déstockés sur ce cycle.
          </p>
        ) : (
          <>
            <ProgressBar
              label={`${(level.renewal ?? 0) * 100} % du capital`}
              value={`${formatFcfa(cycle.destocked)} / ${formatFcfa(cycle.limit)}`}
              ratio={cycle.limit ? cycle.destocked / cycle.limit : 1}
              tone={cycle.remaining === 0 ? "gold" : "green"}
            />
            <p className={ui.pageSub} style={{ margin: 0 }}>
              {cycle.remaining === 0
                ? "Seuil atteint : renouvelez votre capital auprès de DHI pour continuer à déstocker."
                : `Encore ${formatFcfa(cycle.remaining ?? 0)} à déstocker avant le renouvellement du capital.`}
            </p>
          </>
        )}
      </section>

      <div className={ui.grid2}>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Mon stock</h2>
          {o.stock.length ? (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead><tr><th>Produit</th><th className={ui.num}>Quantité</th><th className={ui.num}>Prix</th></tr></thead>
                <tbody>
                  {o.stock.map((h) => (
                    <tr key={h.slug}>
                      <td>{h.name}</td>
                      <td className={ui.num}>{formatNumber(h.qty)}</td>
                      <td className={ui.num}>{formatFcfa(h.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon="box">Aucun produit en stock. Les livraisons de DHI apparaissent ici.</EmptyState>
          )}
        </section>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Enregistrer un déstockage</h2>
          <DestockForm stock={o.stock} rateBps={o.rateBps} disabled={account.status !== "active" || cycle.remaining === 0} />
        </section>
      </div>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Back office : mouvements</h2>
        {o.movements.length ? (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead><tr><th>Date</th><th>Opération</th><th>Produits</th><th className={ui.num}>Valeur</th><th>Statut</th></tr></thead>
              <tbody>
                {o.movements.map((m) => (
                  <tr key={m._id}>
                    <td>{formatDateTime(m.createdAt)}</td>
                    <td>{MOVE[m.kind]}</td>
                    <td>{m.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}{m.note ? <><br /><small>{m.note}</small></> : null}</td>
                    <td className={ui.num}>{formatFcfa(m.value)}</td>
                    <td>{m.kind === "destock" ? <StatusPill status={m.status === "confirmed" ? "approved" : m.status === "rejected" ? "reversed" : "pending"} label={STATUS[m.status]} /> : STATUS[m.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="receipt">Aucun mouvement pour l&apos;instant.</EmptyState>
        )}
      </section>
    </div>
  );
}
