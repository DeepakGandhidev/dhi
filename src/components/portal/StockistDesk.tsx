"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDateTime, formatFcfa, formatNumber } from "@/lib/format";
import { Icon } from "./Icon";
import { EmptyState, Notice, ui } from "./ui";

type Product = { slug: string; name: string; purchased: number; collected: number; remaining: number; pvUnit: number; inStock: number };
type Lookup = {
  member: { memberCode: string; fullName: string; phone: string; status: string };
  products: Product[];
  history: { _id: string; center: string; lines: { name: string; qty: number }[]; createdAt: string }[];
};

/**
 * The collection desk: enter a member's username, see what they bought,
 * already collected and can still collect, and validate what is handed over.
 */
export function StockistDesk({ rateBps, pvValue, disabled }: { rateBps: number; pvValue: number; disabled?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Lookup | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function lookup(code: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/member/stockist?member=${encodeURIComponent(code)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Recherche impossible.");
      setFound(data as Lookup);
      setQty({});
    } catch (err) {
      setFound(null);
      setMsg({ tone: "red", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([slug, n]) => ({ slug, qty: n }));
  const pv = found ? lines.reduce((n, l) => n + (found.products.find((p) => p.slug === l.slug)?.pvUnit ?? 0) * l.qty, 0) : 0;
  const estimate = Math.floor((Math.round(pv * pvValue) * rateBps) / 10_000);

  async function validate() {
    if (!found || lines.length === 0) return;
    const summary = lines.map((l) => `${l.qty} × ${found.products.find((p) => p.slug === l.slug)?.name}`).join(", ");
    if (!window.confirm(`Confirmer la remise à ${found.member.fullName} (${found.member.memberCode}) :\n${summary}`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/member/stockist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "collect", member: found.member.memberCode, lines }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Validation impossible.");
      await lookup(found.member.memberCode);
      setMsg({ tone: "green", text: `Remise enregistrée : ${summary}. Commission ${formatFcfa(data.commission)}.` });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ui.formGrid}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 3) lookup(q.trim());
        }}
        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        role="search"
      >
        <input
          className={ui.input}
          style={{ flex: "1 1 220px", minWidth: 0 }}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nom d'utilisateur du membre (DHI-…) ou téléphone"
          aria-label="Nom d'utilisateur du membre"
          autoComplete="off"
          disabled={disabled}
        />
        <button className={`${ui.btn} ${ui.btnNavy}`} disabled={busy || disabled}>
          <Icon name="search" size={16} /> Rechercher
        </button>
      </form>

      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      {found ? (
        <div className={ui.formGrid}>
          <dl className={ui.kv}>
            <dt>Membre</dt>
            <dd>{found.member.fullName}</dd>
            <dt>Nom d&apos;utilisateur</dt>
            <dd className="num">{found.member.memberCode}</dd>
            <dt>Téléphone</dt>
            <dd className="num">{found.member.phone}</dd>
          </dl>

          {found.products.length === 0 ? (
            <EmptyState icon="box">Ce membre n&apos;a aucun achat payé à retirer.</EmptyState>
          ) : (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th className={ui.num}>Achetés</th>
                    <th className={ui.num}>Déjà retirés</th>
                    <th className={ui.num}>À retirer</th>
                    <th className={ui.num}>Votre stock</th>
                    <th className={ui.num}>À remettre</th>
                  </tr>
                </thead>
                <tbody>
                  {found.products.map((p) => (
                    <tr key={p.slug}>
                      <td>{p.name}</td>
                      <td className={ui.num}>{formatNumber(p.purchased)}</td>
                      <td className={ui.num}>{formatNumber(p.collected)}</td>
                      <td className={ui.num}><strong>{formatNumber(p.remaining)}</strong></td>
                      <td className={ui.num}>{formatNumber(p.inStock)}</td>
                      <td className={ui.num}>
                        <input
                          className={ui.input}
                          style={{ width: 80, textAlign: "right" }}
                          type="number"
                          min={0}
                          max={Math.min(p.remaining, p.inStock)}
                          step={1}
                          disabled={Math.min(p.remaining, p.inStock) === 0 || disabled}
                          value={qty[p.slug] ?? ""}
                          aria-label={`Quantité de ${p.name} remise`}
                          onChange={(e) =>
                            setQty({ ...qty, [p.slug]: Math.min(p.remaining, p.inStock, Math.max(0, Math.floor(Number(e.target.value) || 0))) })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {found.products.some((p) => p.remaining > 0) ? (
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <button className={`${ui.btn} ${ui.btnNavy}`} disabled={busy || disabled || lines.length === 0} onClick={validate}>
                Valider la remise
              </button>
              {lines.length ? (
                <span className={ui.rowMeta}>
                  {formatNumber(Math.round(pv * 100) / 100)} PV · commission estimée {formatFcfa(estimate)}
                </span>
              ) : null}
            </div>
          ) : null}

          {found.history.length ? (
            <div>
              <h3 className={ui.sectionTitle}>Derniers retraits de ce membre</h3>
              <div className={ui.list}>
                {found.history.map((c) => (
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
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
