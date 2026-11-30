"use client";

import { useState } from "react";
import { EmptyState, Notice, ui } from "@/components/portal/ui";
import { formatDateTime, formatFcfa } from "@/lib/format";
import { STOCKIST_BY_ID, STOCKIST_LEVELS, type StockistLevelId } from "@/lib/plan";
import { adminFetch, useAdminData } from "./useAdmin";

type Line = { slug: string; name: string; qty: number; unitPrice: number };
type Account = {
  _id: string;
  member: string;
  fullName: string;
  level: StockistLevelId;
  capital: number;
  status: string;
  renewals: number;
  cycle: { destocked: number; limit: number | null };
};
type Move = { _id: string; member: string; lines: Line[]; value: number; note?: string; createdAt: string };
type Product = { slug: string; name: string; price: number; status: string };

/** Stockist accounts: open, deliver products, renew capital, confirm destocking. */
export function StockistsPanel({ onInspect }: { onInspect: (code: string) => void }) {
  const { data, error, loading, reload } = useAdminData<{ accounts: Account[]; pending: Move[] }>("/api/admin/stockists");
  const products = useAdminData<{ items: Product[] }>("/api/admin/products");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [open, setOpen] = useState({ member: "", capital: "" });
  const [deliver, setDeliver] = useState<{ member: string; qty: Record<string, number>; note: string } | null>(null);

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

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Déstockages à confirmer</h2>
        {!data || loading ? (
          <div className={ui.skeleton} style={{ height: 80 }} />
        ) : data.pending.length === 0 ? (
          <EmptyState icon="check">Aucun déstockage en attente.</EmptyState>
        ) : (
          <div className={ui.list}>
            {data.pending.map((m) => {
              const acc = data.accounts.find((a) => a.member === m.member);
              const rate = acc ? STOCKIST_BY_ID[acc.level].rate : 0;
              return (
                <div key={m._id} className={ui.row}>
                  <div>
                    <div className={ui.rowTitle}>
                      {formatFcfa(m.value)} — bonus {formatFcfa(Math.floor(m.value * rate))}
                    </div>
                    <div className={ui.rowMeta}>
                      <button className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`} onClick={() => onInspect(m.member)}>{m.member}</button>
                      <span>{acc?.fullName}</span>
                      <span>{m.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</span>
                      {m.note ? <span>« {m.note} »</span> : null}
                      <span>{formatDateTime(m.createdAt)}</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className={`${ui.btn} ${ui.btnSmall}`} onClick={() => act({ action: "confirm", id: m._id }, "Déstockage confirmé, bonus crédité.")}>
                      Confirmer
                    </button>
                    <button
                      className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`}
                      onClick={() => {
                        const note = window.prompt("Motif du refus :");
                        if (note !== null) act({ action: "reject", id: m._id, note }, "Déstockage refusé.");
                      }}
                    >
                      Refuser
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Ouvrir un compte stockiste</h2>
        <form
          className={ui.formGrid}
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", alignItems: "end" }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act({ action: "open", member: open.member, capital: capitalNum }, "Compte stockiste ouvert.")) setOpen({ member: "", capital: "" });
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
          <p className={ui.pageSub} style={{ margin: 0 }}>
            {levelPreview ? `Niveau ${levelPreview.nameFr} · ${levelPreview.categoryFr} · ${Math.round(levelPreview.rate * 1000) / 10} %` : `Minimum ${formatFcfa(STOCKIST_LEVELS[0].investment)}`}
          </p>
          <button className={`${ui.btn} ${ui.btnNavy}`} disabled={!levelPreview}>Ouvrir le compte</button>
        </form>
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Comptes stockistes</h2>
        {!data ? null : data.accounts.length === 0 ? (
          <EmptyState icon="box">Aucun compte stockiste.</EmptyState>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr><th>Membre</th><th>Niveau</th><th className={ui.num}>Capital</th><th>Cycle (déstocké / seuil)</th><th /></tr>
              </thead>
              <tbody>
                {data.accounts.map((a) => (
                  <tr key={a._id}>
                    <td><strong>{a.fullName}</strong><br /><span className="num">{a.member}</span></td>
                    <td>{STOCKIST_BY_ID[a.level].nameFr} · {STOCKIST_BY_ID[a.level].categoryFr}</td>
                    <td className={ui.num}>{formatFcfa(a.capital)}</td>
                    <td>{formatFcfa(a.cycle.destocked)} / {a.cycle.limit === null ? "illimité" : formatFcfa(a.cycle.limit)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className={`${ui.btn} ${ui.btnSmall}`} onClick={() => setDeliver({ member: a.member, qty: {}, note: "" })}>Livrer</button>{" "}
                      <button
                        className={`${ui.btn} ${ui.btnSmall} ${ui.btnGhost}`}
                        onClick={() => {
                          const v = window.prompt("Nouveau capital investi (FCFA) :", String(a.capital));
                          if (v) act({ action: "renew", member: a.member, capital: Number(v.replace(/\s/g, "")) }, "Capital renouvelé : nouveau cycle ouvert.");
                        }}
                      >
                        Renouveler
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {deliver ? (
        <section className={ui.card}>
          <h2 className={ui.sectionTitle}>Livraison de produits à {deliver.member}</h2>
          <form
            className={ui.formGrid}
            onSubmit={async (e) => {
              e.preventDefault();
              const lines = Object.entries(deliver.qty).filter(([, q]) => q > 0).map(([slug, qty]) => ({ slug, qty }));
              if (await act({ action: "deliver", member: deliver.member, lines, note: deliver.note }, "Livraison enregistrée dans le back office du stockiste.")) setDeliver(null);
            }}
          >
            <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
              {(products.data?.items ?? []).filter((p) => p.status === "active").map((p) => (
                <label key={p.slug} className={ui.field}>
                  <span>{p.name} <small>({formatFcfa(p.price)})</small></span>
                  <input
                    className={ui.input}
                    type="number"
                    min={0}
                    step={1}
                    value={deliver.qty[p.slug] ?? ""}
                    onChange={(e) => setDeliver({ ...deliver, qty: { ...deliver.qty, [p.slug]: Math.max(0, Math.floor(Number(e.target.value) || 0)) } })}
                  />
                </label>
              ))}
            </div>
            <label className={ui.field}>
              <span>Note (bon de livraison…)</span>
              <input className={ui.input} value={deliver.note} onChange={(e) => setDeliver({ ...deliver, note: e.target.value })} />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button className={`${ui.btn} ${ui.btnNavy}`}>Enregistrer la livraison</button>
              <button type="button" className={`${ui.btn} ${ui.btnGhost}`} onClick={() => setDeliver(null)}>Annuler</button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
