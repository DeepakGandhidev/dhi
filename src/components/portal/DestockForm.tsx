"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatFcfa } from "@/lib/format";
import { applyBps } from "@/lib/money";
import { Notice, ui } from "./ui";

type Holding = { slug: string; name: string; qty: number; unitPrice: number };

/** The stockist records products that left their stock; DHI confirms it before the bonus is paid. */
export function DestockForm({ stock, rateBps, disabled }: { stock: Holding[]; rateBps: number; disabled: boolean }) {
  const router = useRouter();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const lines = stock.filter((h) => (qty[h.slug] ?? 0) > 0).map((h) => ({ slug: h.slug, qty: qty[h.slug] }));
  const value = stock.reduce((n, h) => n + (qty[h.slug] ?? 0) * h.unitPrice, 0);

  if (stock.length === 0) return <p className={ui.pageSub} style={{ margin: 0 }}>Rien à déstocker pour l&apos;instant.</p>;

  return (
    <form
      className={ui.formGrid}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const res = await fetch("/api/member/stockist", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lines, note }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? "Enregistrement impossible.");
          setMsg({ tone: "green", text: `Déstockage de ${formatFcfa(data.value)} enregistré. Bonus de ${formatFcfa(data.bonus)} en attente de confirmation par DHI.` });
          setQty({});
          setNote("");
          router.refresh();
        } catch (err) {
          setMsg({ tone: "red", text: (err as Error).message });
        } finally {
          setBusy(false);
        }
      }}
    >
      {stock.map((h) => (
        <label key={h.slug} className={ui.field}>
          <span>
            {h.name} <small>({h.qty} en stock · {formatFcfa(h.unitPrice)})</small>
          </span>
          <input
            className={ui.input}
            type="number"
            min={0}
            max={h.qty}
            step={1}
            inputMode="numeric"
            value={qty[h.slug] ?? ""}
            onChange={(e) => setQty({ ...qty, [h.slug]: Math.max(0, Math.min(h.qty, Math.floor(Number(e.target.value) || 0))) })}
            disabled={disabled}
          />
        </label>
      ))}
      <label className={ui.field}>
        <span>Note (client, facture…)</span>
        <input className={ui.input} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} disabled={disabled} />
      </label>
      <p className={ui.pageSub} style={{ margin: 0 }}>
        Valeur : <strong>{formatFcfa(value)}</strong> · bonus estimé : <strong>{formatFcfa(applyBps(value, rateBps))}</strong>
      </p>
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <button className={`${ui.btn} ${ui.btnNavy}`} disabled={disabled || busy || lines.length === 0}>
        {busy ? "Enregistrement…" : "Enregistrer le déstockage"}
      </button>
    </form>
  );
}
