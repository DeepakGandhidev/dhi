"use client";

import { useState } from "react";
import { EmptyState, Notice, StatusPill, ui } from "@/components/portal/ui";
import { formatDateTime, formatFcfa, formatNumber } from "@/lib/format";
import { STOCKIST_BY_ID, STOCKIST_LEVELS, type StockistLevelId } from "@/lib/plan";
import { adminFetch, useAdminData } from "./useAdmin";

type Account = {
  _id: string;
  member: string;
  fullName: string;
  level: StockistLevelId;
  capital: number;
  center: string;
  city: string;
  status: "active" | "suspended";
  renewals: number;
  cycle: { earned: number; limit: number | null; renewalDue: boolean };
  collections: number;
  pv: number;
  commission: number;
};
type Row = {
  _id: string;
  stockist: string;
  center: string;
  member: string;
  memberName: string;
  lines: { name: string; qty: number; orderNumber: string }[];
  pv: number;
  commission: number;
  createdAt: string;
};

/**
 * Stockist Centres. Plans bought on the site open by themselves once their
 * payment is confirmed in Orders; this tab opens one paid outside the site,
 * renews capital, suspends a centre and shows every collection.
 */
export function StockistsPanel({ onInspect }: { onInspect: (code: string) => void }) {
  const { data, error, loading, reload } = useAdminData<{ accounts: Account[]; recent: Row[] }>("/api/admin/stockists");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [open, setOpen] = useState({ member: "", capital: "", center: "", city: "" });

  async function act(body: Record<string, unknown>, ok: string) {
    setMsg(null);
    try {
      await adminFetch("/api/admin/stockists", { method: "POST", body });
      setMsg({ tone: "green", text: ok });
      reload();
      return true;
    } catch (e) {
      setMsg({ tone: "red", text: (e as Error).message });
      return false;
    }
  }

  const capitalNum = Number(open.capital.replace(/\s/g, ""));
  const levelPreview = [...STOCKIST_LEVELS].reverse().find((l) => capitalNum >= l.investment);

  return (
    <div className={ui.page} style={{ padding: 0 }}>
      {msg || error ? <Notice tone={msg?.tone ?? "red"}>{msg?.text ?? error}</Notice> : null}
      <Notice>
        Un plan acheté sur le site apparaît dans Commandes. Dès que vous confirmez son paiement, le Centre Stockiste et
        son back office s&apos;ouvrent automatiquement.
      </Notice>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Centres Stockistes</h2>
        {!data || loading ? (
          <div className={ui.skeleton} style={{ height: 80 }} />
        ) : data.accounts.length === 0 ? (
          <EmptyState icon="box">Aucun Centre Stockiste.</EmptyState>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Centre</th>
                  <th>Plan</th>
                  <th className={ui.num}>Capital</th>
                  <th>Commissions (cycle / seuil)</th>
                  <th className={ui.num}>Retraits</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((a) => (
                  <tr key={a._id}>
                    <td>
                      <strong>{a.center}</strong>{a.city ? ` · ${a.city}` : ""}
                      <br />
                      <button className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`} onClick={() => onInspect(a.member)}>{a.member}</button>{" "}
                      {a.fullName}
                      {a.status !== "active" ? <> <StatusPill status="suspended" /></> : null}
                    </td>
                    <td>{STOCKIST_BY_ID[a.level].nameFr} · {STOCKIST_BY_ID[a.level].categoryFr}</td>
                    <td className={ui.num}>{formatFcfa(a.capital)}</td>
                    <td>
                      {formatFcfa(a.cycle.earned)} / {a.cycle.limit === null ? "illimité" : formatFcfa(a.cycle.limit)}
                      {a.cycle.renewalDue ? <><br /><strong>Renouvellement dû</strong></> : null}
                    </td>
                    <td className={ui.num}>
                      {formatNumber(a.collections)}
                      <br />
                      <small>{formatFcfa(a.commission)}</small>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button
                        className={`${ui.btn} ${ui.btnSmall}`}
                        onClick={() => {
                          const v = window.prompt("Nouveau capital investi (FCFA) :", String(a.capital));
                          if (v) act({ action: "renew", member: a.member, capital: Number(v.replace(/\s/g, "")) }, "Capital renouvelé : nouveau cycle ouvert.");
                        }}
                      >
                        Renouveler
                      </button>{" "}
                      {a.status === "active" ? (
                        <button
                          className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`}
                          onClick={() => window.confirm(`Suspendre ${a.center} ?`) && act({ action: "suspend", member: a.member }, "Centre suspendu.")}
                        >
                          Suspendre
                        </button>
                      ) : (
                        <button className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`} onClick={() => act({ action: "activate", member: a.member }, "Centre réactivé.")}>
                          Réactiver
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Derniers retraits</h2>
        {!data ? null : data.recent.length === 0 ? (
          <EmptyState icon="receipt">Aucun retrait enregistré.</EmptyState>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Date et heure</th><th>Centre</th><th>Membre</th><th>Produits</th><th className={ui.num}>PV</th><th className={ui.num}>Commission</th></tr>
              </thead>
              <tbody>
                {data.recent.map((r) => (
                  <tr key={r._id}>
                    <td>{formatDateTime(r.createdAt)}</td>
                    <td>{r.center}<br /><span className="num">{r.stockist}</span></td>
                    <td>{r.memberName}<br /><span className="num">{r.member}</span></td>
                    <td>{r.lines.map((l) => `${l.qty} × ${l.name} (${l.orderNumber})`).join(", ")}</td>
                    <td className={ui.num}>{formatNumber(r.pv)}</td>
                    <td className={ui.num}>{formatFcfa(r.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Ouvrir un centre payé hors du site</h2>
        <form
          className={ui.formGrid}
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", alignItems: "end" }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act({ action: "open", member: open.member, capital: capitalNum, center: open.center, city: open.city }, "Centre Stockiste ouvert."))
              setOpen({ member: "", capital: "", center: "", city: "" });
          }}
        >
          <label className={ui.field}>
            <span>Code membre</span>
            <input className={ui.input} value={open.member} onChange={(e) => setOpen({ ...open, member: e.target.value })} placeholder="DHI-…" required />
          </label>
          <label className={ui.field}>
            <span>Investissement (FCFA)</span>
            <input className={ui.input} inputMode="numeric" value={open.capital} onChange={(e) => setOpen({ ...open, capital: e.target.value })} placeholder="5 000 000" required />
          </label>
          <label className={ui.field}>
            <span>Nom du centre</span>
            <input className={ui.input} value={open.center} onChange={(e) => setOpen({ ...open, center: e.target.value })} required />
          </label>
          <label className={ui.field}>
            <span>Ville</span>
            <input className={ui.input} value={open.city} onChange={(e) => setOpen({ ...open, city: e.target.value })} />
          </label>
          <p className={ui.pageSub} style={{ margin: 0 }}>
            {levelPreview ? `Plan ${levelPreview.nameFr} · ${levelPreview.categoryFr} · ${Math.round(levelPreview.rate * 1000) / 10} %` : `Minimum ${formatFcfa(STOCKIST_LEVELS[0].investment)}`}
          </p>
          <button className={`${ui.btn} ${ui.btnNavy}`} disabled={!levelPreview}>Ouvrir le centre</button>
        </form>
      </section>
    </div>
  );
}
