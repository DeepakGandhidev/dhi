import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { pendingStockistOrder, stockistOverview } from "@/lib/services/stockist";
import { getRules } from "@/lib/services/rules";
import { formatBps, formatDate, formatDateTime, formatFcfa, formatNumber } from "@/lib/format";
import { STOCKIST_BY_ID, STOCKIST_LEVELS, STOCKIST_SUPPORT } from "@/lib/plan";
import { StockistBuy } from "@/components/portal/StockistBuy";
import { StockistDesk } from "@/components/portal/StockistDesk";
import { Notice, PageHead, ProgressBar, StatCard, EmptyState, ui } from "@/components/portal/ui";

export const metadata: Metadata = { title: "Stockiste" };
export const dynamic = "force-dynamic";

function PendingNotice({ pending }: { pending: Awaited<ReturnType<typeof pendingStockistOrder>> }) {
  if (!pending) return null;
  const level = STOCKIST_BY_ID[pending.level as keyof typeof STOCKIST_BY_ID];
  return (
    <Notice tone="gold">
      Commande {pending.number} : {pending.renewal ? "renouvellement du capital" : `plan ${level?.nameFr ?? ""}`},{" "}
      {formatFcfa(pending.total)} en attente de paiement. Réglez-la auprès du bureau DHI ; votre back office{" "}
      {pending.renewal ? "repart sur un nouveau cycle" : "s'ouvre"} automatiquement dès la confirmation.
    </Notice>
  );
}

export default async function StockistPage() {
  const me = await currentMember();
  if (!me) redirect("/login");
  const [o, pending, rules] = await Promise.all([stockistOverview(me.memberCode), pendingStockistOrder(me.memberCode), getRules()]);

  if (!o) {
    return (
      <div className={ui.page}>
        <PageHead title="Devenir stockiste" sub="Ouvrez un Centre Stockiste DHI : les membres y retirent leurs produits et vous touchez un pourcentage sur leur PV." />
        <PendingNotice pending={pending} />
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Les 5 plans stockiste</h2>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Niveau</th><th>Catégorie</th><th className={ui.num}>Investissement</th><th className={ui.num}>Commission sur le PV</th><th>Renouvellement</th></tr>
              </thead>
              <tbody>
                {STOCKIST_LEVELS.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.nameFr}</strong></td>
                    <td>{l.categoryFr}</td>
                    <td className={ui.num}>{formatFcfa(l.investment)}</td>
                    <td className={ui.num}>{Math.round(l.rate * 1000) / 10} %</td>
                    <td>{l.renewal === null ? "Illimité" : `Après ${l.renewal * 100} % du capital écoulé`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={ui.pageSub}>
            À partir de {formatFcfa(STOCKIST_SUPPORT.from)} : {STOCKIST_SUPPORT.itemsFr.join(", ").toLowerCase()}.
          </p>
        </section>
        <div className={ui.grid2}>
          <section className={ui.card}>
            <h2 className={ui.sectionTitle}>Comment ça marche</h2>
            <ol className={ui.pageSub} style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
              <li>Vous achetez un plan ; dès le paiement confirmé, votre back office stockiste s&apos;ouvre ici et DHI y enregistre les produits qui vous sont alloués.</li>
              <li>Un membre achète ses produits en ligne avec son nom d&apos;utilisateur.</li>
              <li>Il vient à votre centre : vous saisissez son nom d&apos;utilisateur et voyez ce qu&apos;il a acheté, déjà retiré et peut encore retirer.</li>
              <li>Vous validez les produits remis depuis votre stock ; son solde se met à jour et vous touchez votre pourcentage sur leur PV.</li>
              <li>Quand vous avez écoulé l&apos;équivalent de votre capital (150 % en Ville, 200 % en Région), le contrat se renouvelle.</li>
            </ol>
            <p className={ui.pageSub} style={{ marginBottom: 0 }}>
              <Link href="/stockist">Voir le plan stockiste complet</Link>
            </p>
          </section>
          <section className={ui.card}>
            <h2 className={ui.sectionTitle}>Acheter un plan stockiste</h2>
            {pending ? (
              <p className={ui.pageSub} style={{ margin: 0 }}>Votre demande attend son paiement.</p>
            ) : me.status !== "active" ? (
              <p className={ui.pageSub} style={{ margin: 0 }}>Votre pack doit d&apos;abord être confirmé.</p>
            ) : (
              <StockistBuy />
            )}
          </section>
        </div>
      </div>
    );
  }

  const { account, level, cycle, totals } = o;
  const active = account.status === "active";
  return (
    <div className={ui.page}>
      <PageHead
        title={account.center}
        sub={`Centre Stockiste ${level.nameFr} · ${level.categoryFr}${account.city ? ` · ${account.city}` : ""} — ${formatBps(o.rateBps)} sur le PV des produits remis.`}
      />
      {!active ? <Notice tone="red">Votre Centre Stockiste est suspendu. Contactez le bureau DHI.</Notice> : null}
      <PendingNotice pending={pending} />
      {cycle.renewalDue ? (
        <Notice tone="gold">
          Contrat terminé : vous avez écoulé {formatFcfa(cycle.limit ?? 0)} de produits. Renouvelez votre capital ci-dessous
          pour continuer à servir les membres.
        </Notice>
      ) : null}

      <div className={ui.grid4}>
        <StatCard icon="gift" label="Commissions stockiste" value={formatFcfa(totals.commission)} hint={`${formatFcfa(cycle.earned)} sur ce cycle`} tone="green" />
        <StatCard icon="box" label="Produits remis" value={formatNumber(totals.units)} hint={`${formatNumber(totals.pv)} PV`} tone="blue" />
        <StatCard icon="users" label="Membres servis" value={formatNumber(totals.members)} hint={`${formatNumber(totals.collections)} retrait${totals.collections > 1 ? "s" : ""}`} tone="navy" />
        <StatCard icon="layers" label="Valeur du stock" value={formatFcfa(o.stockValue)} hint={`${formatNumber(o.stock.reduce((n, h) => n + Math.max(0, h.qty), 0))} articles en stock`} tone="gold" />
      </div>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Retrait de produits</h2>
        <StockistDesk rateBps={o.rateBps} pvValue={rules.pvValue} disabled={!active || cycle.renewalDue} />
      </section>

      <div className={ui.grid2}>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Contrat et renouvellement</h2>
          <dl className={ui.kv}>
            <dt>Plan</dt>
            <dd>{level.nameFr} · {level.categoryFr}</dd>
            <dt>Capital investi</dt>
            <dd>{formatFcfa(account.capital)}</dd>
            <dt>Commission</dt>
            <dd>{formatBps(o.rateBps)} du PV</dd>
            <dt>Ouvert le</dt>
            <dd>{formatDate(account.createdAt)}</dd>
            <dt>Cycle en cours depuis</dt>
            <dd>{formatDate(account.cycleStart)}{account.renewals ? ` · ${account.renewals} renouvellement${account.renewals > 1 ? "s" : ""}` : ""}</dd>
          </dl>
          <div style={{ marginTop: 14 }}>
            {cycle.limit === null ? (
              <p className={ui.pageSub} style={{ margin: 0 }}>
                Plan {level.categoryFr} : illimité, sans renouvellement. {formatFcfa(cycle.moved)} de produits écoulés.
              </p>
            ) : (
              <>
                <ProgressBar
                  label={`Produits écoulés · contrat à ${(level.renewal ?? 0) * 100} % du capital`}
                  value={`${formatFcfa(cycle.moved)} / ${formatFcfa(cycle.limit)}`}
                  ratio={cycle.limit ? cycle.moved / cycle.limit : 1}
                  tone={cycle.renewalDue ? "gold" : "green"}
                />
                <p className={ui.pageSub} style={{ margin: 0 }}>
                  {cycle.renewalDue
                    ? "Contrat terminé : renouvelez votre capital."
                    : `Encore ${formatFcfa(cycle.remaining ?? 0)} de produits à écouler avant le renouvellement.`}
                </p>
              </>
            )}
          </div>
        </section>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>{cycle.limit === null ? "Changer de plan" : "Renouveler le capital"}</h2>
          {pending ? (
            <p className={ui.pageSub} style={{ margin: 0 }}>Une demande attend son paiement.</p>
          ) : (
            <StockistBuy renewal current={account.level} center={account.center} city={account.city} />
          )}
        </section>
      </div>

      <div className={ui.grid2}>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Mon stock</h2>
          {o.stock.length ? (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead><tr><th>Produit</th><th className={ui.num}>Alloués</th><th className={ui.num}>Remis</th><th className={ui.num}>En stock</th></tr></thead>
                <tbody>
                  {o.stock.map((h) => (
                    <tr key={h.slug}>
                      <td>{h.name}</td>
                      <td className={ui.num}>{formatNumber(h.allocated)}</td>
                      <td className={ui.num}>{formatNumber(h.handedOver)}</td>
                      <td className={ui.num}><strong>{formatNumber(Math.max(0, h.qty))}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon="box">DHI n&apos;a pas encore enregistré de produits alloués à votre centre.</EmptyState>
          )}
        </section>
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Produits alloués par DHI</h2>
          {o.allocations.length ? (
            <div className={ui.list}>
              {o.allocations.map((a) => (
                <div key={a._id} className={ui.row}>
                  <div>
                    <div className={ui.rowTitle}>{a.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</div>
                    <div className={ui.rowMeta}>
                      <span>{formatDateTime(a.createdAt)}</span>
                      {a.note ? <span>{a.note}</span> : null}
                    </div>
                  </div>
                  <div className={ui.rowAmount}>{formatFcfa(a.value)}</div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon="truck">Aucune allocation pour l&apos;instant.</EmptyState>
          )}
        </section>
      </div>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Historique des retraits</h2>
        {o.history.length ? (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Date et heure</th><th>Membre</th><th>Produits remis</th><th className={ui.num}>Valeur</th><th className={ui.num}>PV</th><th className={ui.num}>Commission</th></tr>
              </thead>
              <tbody>
                {o.history.map((c) => (
                  <tr key={c._id}>
                    <td>{formatDateTime(c.createdAt)}</td>
                    <td>{c.memberName}<br /><span className="num">{c.member}</span></td>
                    <td>{c.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</td>
                    <td className={ui.num}>{formatFcfa(c.value)}</td>
                    <td className={ui.num}>{formatNumber(c.pv)}</td>
                    <td className={ui.num}>{formatFcfa(c.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="receipt">Aucun retrait pour l&apos;instant. Recherchez un membre ci-dessus pour lui remettre ses produits.</EmptyState>
        )}
      </section>
    </div>
  );
}
