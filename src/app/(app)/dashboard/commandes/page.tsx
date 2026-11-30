import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { Order } from "@/lib/models";
import { t } from "@/i18n/fr";
import { formatDate, formatDateTime, formatFcfa, formatNumber, formatPv } from "@/lib/format";
import { STOCKIST_BY_ID } from "@/lib/plan";
import { listCenters, memberCollections } from "@/lib/services/stockist";
import { EmptyState, PageHead, Pager, StatusPill, ui } from "@/components/portal/ui";

export const metadata: Metadata = { title: "Mes commandes" };
export const dynamic = "force-dynamic";

const PAYMENT: Record<string, string> = {
  mobile_money: "Mobile Money",
  cash_on_delivery: "Paiement à la livraison",
  bank_transfer: "Virement",
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await currentMember();
  if (!me) redirect("/login");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const filter = { buyer: me.memberCode };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 10).limit(10).lean(),
    Order.countDocuments(filter),
  ]);
  const [mine, centers] = page === 1 ? await Promise.all([memberCollections(me.memberCode), listCenters()]) : [null, []];
  const toCollect = mine?.products.reduce((n, p) => n + p.remaining, 0) ?? 0;

  return (
    <div className={ui.page}>
      <PageHead
        title={t.nav.orders}
        action={
          <Link href="/marketplace" className={ui.btn}>
            {t.nav.marketplace}
          </Link>
        }
      />
      {mine && (mine.products.length || mine.history.length) ? (
        <section className={ui.card} id="retrait">
          <h2 className={ui.sectionTitle}>
            <span>Mes produits à retirer</span>
            <span className={ui.rowMeta}>{formatNumber(toCollect)} article{toCollect > 1 ? "s" : ""} disponible{toCollect > 1 ? "s" : ""}</span>
          </h2>
          <p className={ui.pageSub} style={{ marginTop: 0 }}>
            Vos achats payés restent liés à votre nom d&apos;utilisateur <strong className="num">{me.memberCode}</strong>.
            Donnez-le dans n&apos;importe quel Centre Stockiste DHI pour retirer vos produits.
          </p>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Produit</th><th className={ui.num}>Achetés</th><th className={ui.num}>Retirés</th><th className={ui.num}>À retirer</th></tr>
              </thead>
              <tbody>
                {mine.products.map((p) => (
                  <tr key={p.slug}>
                    <td>{p.name}</td>
                    <td className={ui.num}>{formatNumber(p.purchased)}</td>
                    <td className={ui.num}>{formatNumber(p.collected)}</td>
                    <td className={ui.num}><strong>{formatNumber(p.remaining)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mine.history.length ? (
            <>
              <h3 className={ui.sectionTitle} style={{ marginTop: 18 }}>Retraits</h3>
              <div className={ui.list}>
                {mine.history.map((c) => (
                  <div key={c._id} className={ui.row}>
                    <div>
                      <div className={ui.rowTitle}>{c.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</div>
                      <div className={ui.rowMeta}>
                        <span>{c.center}</span>
                        <span>{formatDateTime(c.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {page === 1 && centers.length ? (
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Centres Stockistes</h2>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead><tr><th>Centre</th><th>Ville</th><th>Catégorie</th><th>Contact</th></tr></thead>
              <tbody>
                {centers.map((c) => (
                  <tr key={c.member}>
                    <td><strong>{c.center}</strong></td>
                    <td>{c.city}</td>
                    <td>{STOCKIST_BY_ID[c.level]?.categoryFr}</td>
                    <td>{c.name}{c.phone ? <><br /><a href={`tel:${c.phone}`} className="num">{c.phone}</a></> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {orders.length === 0 ? (
        <section className={ui.card}>
          <EmptyState icon="receipt">{t.empty.orders}</EmptyState>
        </section>
      ) : (
        orders.map((o) => (
          <section key={String(o._id)} className={ui.card}>
            <h2 className={ui.sectionTitle}>
              <span>
                {o.number} {o.kind === "package" ? "· Pack" : o.kind === "upgrade" ? "· Changement de pack" : o.kind === "stockist" ? "· Plan stockiste" : ""}
              </span>
              <span style={{ display: "flex", gap: 6 }}>
                <StatusPill status={o.status} />
                <StatusPill status={o.paymentStatus} label={o.paymentStatus === "pending" ? "Paiement en attente" : undefined} />
              </span>
            </h2>
            <div className={ui.list}>
              {o.items.map((l) => (
                <div key={l.slug} className={ui.row}>
                  <div>
                    <div className={ui.rowTitle}>
                      {l.product ? <Link href={`/marketplace/${l.slug}`}>{l.name}</Link> : l.name}
                    </div>
                    <div className={ui.rowMeta}>
                      <span>
                        {l.qty} × {formatFcfa(l.unitPrice)}
                      </span>
                      {l.discount ? <span>Remise −{formatFcfa(l.discount)}</span> : null}
                      {l.pv ? <span>{formatPv(l.pv)}</span> : null}
                      {l.product && l.collected ? <span>{l.collected} / {l.qty} retiré{l.collected > 1 ? "s" : ""}</span> : null}
                    </div>
                  </div>
                  <div className={ui.rowAmount}>{formatFcfa(l.lineTotal)}</div>
                </div>
              ))}
            </div>
            <dl className={ui.kv} style={{ marginTop: 14 }}>
              <dt>Date</dt>
              <dd>{formatDate(o.createdAt)}</dd>
              <dt>Paiement</dt>
              <dd>
                {PAYMENT[o.paymentMethod]}
                {o.paymentRef ? ` · ${o.paymentRef}` : ""}
              </dd>
              {o.shipping ? (
                <>
                  <dt>Livraison</dt>
                  <dd>
                    {o.shipping.address}, {o.shipping.city}
                  </dd>
                </>
              ) : null}
              {o.stockist ? (
                <>
                  <dt>Centre</dt>
                  <dd>
                    {o.stockist.center}
                    {o.stockist.city ? `, ${o.stockist.city}` : ""} · {STOCKIST_BY_ID[o.stockist.level as keyof typeof STOCKIST_BY_ID]?.nameFr}
                    {o.stockist.renewal ? " (renouvellement)" : ""}
                  </dd>
                </>
              ) : null}
              <dt>Total</dt>
              <dd>{formatFcfa(o.total)}</dd>
            </dl>
          </section>
        ))
      )}
      <Pager page={page} total={total} perPage={10} href={(p) => `/dashboard/commandes?page=${p}`} />
    </div>
  );
}
