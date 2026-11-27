"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatFcfa, formatPv } from "@/lib/format";
import { Notice, ui } from "./ui";

type Option = { to: string; name: string; pv: number; price: number };

/** Lists the packs above the member's and opens an upgrade order for one. */
export function UpgradeCard({ options, pending }: { options: Option[]; pending: { number: string; total: number; to: string } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  if (pending) {
    return (
      <Notice tone="gold" title="Changement de pack en attente">
        Commande {pending.number} : passage au pack {pending.to}, {formatFcfa(pending.total)} à régler. Votre nouveau
        pack est activé dès que DHI confirme le paiement.
      </Notice>
    );
  }
  if (options.length === 0) return <Notice tone="green">Vous détenez déjà le pack le plus élevé.</Notice>;

  async function upgrade(o: Option) {
    if (!window.confirm(`Passer au pack ${o.name} pour ${formatFcfa(o.price)} ?`)) return;
    setBusy(o.to);
    setMessage(null);
    try {
      const res = await fetch("/api/member/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: o.to }),
      });
      const data = await res.json();
      if (!res.ok) setMessage({ tone: "red", text: data.error ?? "Demande refusée." });
      else {
        setMessage({ tone: "green", text: `Commande ${data.order.number} créée : ${formatFcfa(data.order.total)} à régler.` });
        router.refresh();
      }
    } catch {
      setMessage({ tone: "red", text: "Connexion impossible. Réessayez." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={ui.formGrid}>
      <div className={ui.list}>
        {options.map((o) => (
          <div key={o.to} className={ui.row}>
            <div>
              <div className={ui.rowTitle}>Pack {o.name}</div>
              <div className={ui.rowMeta}>
                <span>+{formatPv(o.pv)}</span>
                <span>Vous payez la différence : {formatFcfa(o.price)}</span>
              </div>
            </div>
            <button type="button" className={`${ui.btn} ${ui.btnGold}`} disabled={busy !== null} onClick={() => upgrade(o)}>
              {busy === o.to ? "…" : "Choisir"}
            </button>
          </div>
        ))}
      </div>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </div>
  );
}
