"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { formatFcfa, formatPv } from "@/lib/format";
import { Notice, ui } from "./ui";

type Product = { id: string; name: string; pv: number; price: number };
type Line = { product: string; qty: number };

/**
 * Edits the saved Auto Ship basket and places this month's order from it.
 * The PV total is shown live; the server re-checks it against the limits.
 */
export function AutoShipManager({
  products,
  initial,
  minPv,
  maxPv,
}: {
  products: Product[];
  initial: { items: Line[]; address: string; city: string; notes: string; paymentMethod: string; saved: boolean };
  minPv: number;
  maxPv: number;
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(initial.items);
  const [address, setAddress] = useState(initial.address);
  const [city, setCity] = useState(initial.city);
  const [notes, setNotes] = useState(initial.notes);
  const [paymentMethod, setPaymentMethod] = useState(initial.paymentMethod);
  const [pick, setPick] = useState(products[0]?.id ?? "");
  const [saved, setSaved] = useState(initial.saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const pv = lines.reduce((n, l) => n + (byId.get(l.product)?.pv ?? 0) * l.qty, 0);
  const price = lines.reduce((n, l) => n + (byId.get(l.product)?.price ?? 0) * l.qty, 0);
  const inRange = pv >= minPv && pv <= maxPv;

  const setQty = (product: string, qty: number) => {
    setSaved(false);
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.product !== product) : ls.map((l) => (l.product === product ? { ...l, qty } : l))));
  };
  const add = () => {
    if (!pick) return;
    setSaved(false);
    setLines((ls) => (ls.some((l) => l.product === pick) ? ls.map((l) => (l.product === pick ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { product: pick, qty: 1 }]));
  };

  async function call(method: "PUT" | "POST") {
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const res = await fetch("/api/member/autoship", {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify({ items: lines, address, city, notes, paymentMethod }) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? {});
        setMessage({ tone: "red", text: data.error ?? "Action refusée." });
        return;
      }
      if (method === "PUT") {
        setSaved(true);
        setMessage({ tone: "green", text: "Auto Ship enregistré." });
      } else {
        setMessage({
          tone: "green",
          text: `Commande ${data.order.number} passée : ${formatFcfa(data.order.total)} pour ${formatPv(data.order.pvTotal)}. Elle compte pour votre Auto Ship dès que le paiement est confirmé.`,
        });
      }
      router.refresh();
    } catch {
      setMessage({ tone: "red", text: "Connexion impossible. Réessayez." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ui.formGrid}>
      {lines.length === 0 ? (
        <Notice>Votre panier Auto Ship est vide. Ajoutez des produits pour {minPv} à {maxPv} PV.</Notice>
      ) : (
        <div className={ui.list}>
          {lines.map((l) => {
            const p = byId.get(l.product);
            if (!p) return null;
            return (
              <div key={l.product} className={ui.row}>
                <div>
                  <div className={ui.rowTitle}>{p.name}</div>
                  <div className={ui.rowMeta}>
                    <span>{formatPv(p.pv)} · {formatFcfa(p.price)}</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button type="button" className={`${ui.btn} ${ui.btnGhost}`} onClick={() => setQty(l.product, l.qty - 1)} aria-label={`Retirer un ${p.name}`}>−</button>
                  <span className="num" style={{ minWidth: 24, textAlign: "center" }}>{l.qty}</span>
                  <button type="button" className={`${ui.btn} ${ui.btnGhost}`} onClick={() => setQty(l.product, l.qty + 1)} aria-label={`Ajouter un ${p.name}`}>+</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className={ui.field} style={{ flex: "1 1 240px" }}>
          <span>Ajouter un produit</span>
          <select className={ui.input} value={pick} onChange={(e) => setPick(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {formatPv(p.pv)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`${ui.btn} ${ui.btnGhost}`} onClick={add}>Ajouter</button>
      </div>

      <Notice tone={inRange ? "green" : "gold"}>
        Total : <strong className="num">{formatPv(pv)}</strong> · {formatFcfa(price)} au prix public.{" "}
        {inRange ? "Dans la fourchette Auto Ship." : `Il faut entre ${minPv} et ${maxPv} PV.`}
      </Notice>
      {errors.items ? <Notice tone="red">{errors.items}</Notice> : null}

      <div className={ui.grid2}>
        <label className={ui.field}>
          <span>Adresse de livraison</span>
          <input className={ui.input} value={address} onChange={(e) => { setAddress(e.target.value); setSaved(false); }} aria-invalid={Boolean(errors.address)} />
          {errors.address ? <p className={ui.fieldError}>{errors.address}</p> : null}
        </label>
        <label className={ui.field}>
          <span>Ville</span>
          <input className={ui.input} value={city} onChange={(e) => { setCity(e.target.value); setSaved(false); }} aria-invalid={Boolean(errors.city)} />
          {errors.city ? <p className={ui.fieldError}>{errors.city}</p> : null}
        </label>
        <label className={ui.field}>
          <span>Mode de paiement</span>
          <select className={ui.input} value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); setSaved(false); }}>
            <option value="mobile_money">Mobile Money</option>
            <option value="bank_transfer">Virement bancaire</option>
            <option value="cash_on_delivery">Paiement à la livraison</option>
          </select>
        </label>
        <label className={ui.field}>
          <span>Instructions (facultatif)</span>
          <input className={ui.input} value={notes} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} />
        </label>
      </div>

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className={`${ui.btn} ${ui.btnNavy}`} disabled={busy || !inRange} onClick={() => call("PUT")}>
          Enregistrer mon Auto Ship
        </button>
        <button type="button" className={`${ui.btn} ${ui.btnGold}`} disabled={busy || !saved} onClick={() => call("POST")}>
          Commander mon Auto Ship du mois
        </button>
      </div>
      {!saved && lines.length > 0 ? <small className={ui.rowMeta}>Enregistrez vos changements avant de commander.</small> : null}
    </div>
  );
}
