"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatFcfa } from "@/lib/format";
import { STOCKIST_LEVELS, type StockistLevelId } from "@/lib/plan";
import { Notice, ui } from "./ui";

/** Buys a Stockist Plan, or renews the capital of an existing centre. */
export function StockistBuy({
  renewal = false,
  current,
  center: center0 = "",
  city: city0 = "",
}: {
  renewal?: boolean;
  current?: StockistLevelId;
  center?: string;
  city?: string;
}) {
  const router = useRouter();
  const [level, setLevel] = useState<StockistLevelId>(current ?? "team");
  const [center, setCenter] = useState(center0);
  const [city, setCity] = useState(city0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/member/stockist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "buy", level, center, city }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Demande impossible.");
      setMsg({ tone: "green", text: `Commande ${data.number} créée : ${formatFcfa(data.total)} à régler auprès de DHI.` });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={ui.formGrid} onSubmit={submit}>
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <label className={ui.field}>
        <span>{renewal ? "Niveau du nouveau cycle" : "Plan stockiste"}</span>
        <select className={ui.input} value={level} onChange={(e) => setLevel(e.target.value as StockistLevelId)}>
          {STOCKIST_LEVELS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nameFr} · {l.categoryFr} — {formatFcfa(l.investment)} · {Math.round(l.rate * 1000) / 10} %
            </option>
          ))}
        </select>
      </label>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <label className={ui.field}>
          <span>Nom du Centre Stockiste</span>
          <input className={ui.input} value={center} onChange={(e) => setCenter(e.target.value)} placeholder="Ex. DHI Centre Akpakpa" required minLength={2} maxLength={80} />
        </label>
        <label className={ui.field}>
          <span>Ville</span>
          <input className={ui.input} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ex. Cotonou" maxLength={60} />
        </label>
      </div>
      <button className={`${ui.btn} ${ui.btnNavy}`} disabled={busy}>
        {busy ? "Envoi…" : renewal ? "Renouveler mon capital" : "Acheter ce plan"}
      </button>
    </form>
  );
}
