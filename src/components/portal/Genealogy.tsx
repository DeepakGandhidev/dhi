"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatNumber } from "@/lib/format";
import { PACKAGE_BY_ID, type PackageId } from "@/lib/plan";
import type { Genealogy as Data, GenealogySlot } from "@/lib/services/genealogy";
import { Icon } from "./Icon";
import s from "./Genealogy.module.css";

type Hit = { memberCode: string; fullName: string; packageId: string; status: string };

/**
 * The genealogy tree: one member on top, three levels below, each card with
 * its left/right head count and PV. Empty positions are open for
 * registration directly under that member. Any card re-centres the tree.
 */
export function Genealogy({ viewerCode }: { viewerCode: string }) {
  const [top, setTop] = useState(viewerCode);
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "error">("loading");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);

  const load = useCallback(async (code: string) => {
    setState("loading");
    try {
      const res = await fetch(`/api/member/network?tree=${encodeURIComponent(code)}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      setData((await res.json()) as Data);
      setTop(code);
      setState("idle");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    load(viewerCode);
  }, [load, viewerCode]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    const res = await fetch(`/api/member/network?search=${encodeURIComponent(q.trim())}`, { cache: "no-store" });
    setHits(res.ok ? ((await res.json()) as { results: Hit[] }).results : []);
  }

  // Lay the window out as rows: 1, 2, 4, 8 positions.
  const rows: GenealogySlot[][] = [];
  if (data) {
    let level: GenealogySlot[] = [data.root];
    while (level.length && rows.length < 4) {
      rows.push(level);
      level = level.flatMap((slot): GenealogySlot[] =>
        slot.kind === "member" && slot.children.length
          ? slot.children
          : [{ kind: "none" }, { kind: "none" }]
      );
    }
  }

  return (
    <div className={s.wrap}>
      <form className={s.search} onSubmit={search} role="search">
        <label className={s.searchLabel} htmlFor="genealogy-search">
          Rechercher (code ou nom)
        </label>
        <div className={s.searchRow}>
          <input
            id="genealogy-search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setHits(null);
            }}
            placeholder="DHI-… ou nom du membre"
            autoComplete="off"
          />
          <button type="submit" className={s.btn} aria-label="Rechercher">
            <Icon name="search" size={16} />
          </button>
        </div>
        {hits ? (
          hits.length ? (
            <ul className={s.hits}>
              {hits.map((h) => (
                <li key={h.memberCode}>
                  <button
                    type="button"
                    onClick={() => {
                      setHits(null);
                      setQ("");
                      load(h.memberCode);
                    }}
                  >
                    <strong>{h.fullName}</strong> <span className="num">{h.memberCode}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.note}>Aucun membre de votre réseau ne correspond.</p>
          )
        ) : null}
      </form>

      <div className={s.nav} aria-label="Aller à">
        <span className={s.navLabel}>Aller à :</span>
        <button type="button" className={s.btn} disabled={!data?.bottomLeft} onClick={() => data?.bottomLeft && load(data.bottomLeft)}>
          Tout en bas à gauche
        </button>
        <button type="button" className={s.btn} disabled={!data?.bottomRight} onClick={() => data?.bottomRight && load(data.bottomRight)}>
          Tout en bas à droite
        </button>
        <button type="button" className={s.btn} disabled={!data?.up} onClick={() => data?.up && load(data.up)}>
          Monter d&apos;un niveau
        </button>
        <button type="button" className={s.btn} disabled={top === viewerCode} onClick={() => load(viewerCode)}>
          Revenir à moi
        </button>
      </div>

      {state === "error" ? (
        <p className={s.note} data-error="true">
          Impossible de charger l&apos;arbre.{" "}
          <button type="button" className={s.link} onClick={() => load(top)}>
            Réessayer
          </button>
        </p>
      ) : null}

      <div className={s.scroller} data-loading={state === "loading"}>
        <div className={s.canvas}>
          {rows.map((row, depth) => (
            <div key={depth} className={s.row} style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
              {row.map((slot, i) => (
                <div key={i} className={s.cell} data-depth={depth}>
                  {depth > 0 && slot.kind !== "none" ? <span className={s.stem} aria-hidden="true" /> : null}
                  <Card slot={slot} isTop={depth === 0} viewerCode={viewerCode} onOpen={load} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Card({
  slot,
  isTop,
  viewerCode,
  onOpen,
}: {
  slot: GenealogySlot;
  isTop: boolean;
  viewerCode: string;
  onOpen: (code: string) => void;
}) {
  if (slot.kind === "none") return <div className={s.blank} />;
  if (slot.kind === "empty") {
    return (
      <Link
        href={`/join?ref=${encodeURIComponent(viewerCode)}&under=${encodeURIComponent(slot.parent)}&leg=${slot.position}`}
        className={s.empty}
      >
        <span className={s.avatar} aria-hidden="true">
          <Icon name="plus" size={16} />
        </span>
        <strong>Disponible</strong>
        <span>Cliquez pour inscrire</span>
        <span className={s.side}>{slot.position === "left" ? "Gauche" : "Droite"}</span>
      </Link>
    );
  }
  const m = slot.member;
  const isMe = m.memberCode === viewerCode;
  return (
    <button
      type="button"
      className={s.card}
      data-status={m.status}
      data-top={isTop}
      onClick={() => !isTop && onOpen(m.memberCode)}
      title={isTop ? undefined : `Afficher l'arbre de ${m.fullName}`}
    >
      <span className={s.avatar} aria-hidden="true">
        <Icon name="user" size={16} />
      </span>
      <strong className={s.name}>{isMe ? "Vous" : m.fullName}</strong>
      <span className={`${s.code} num`}>{m.memberCode}</span>
      <span className={s.pkg}>{PACKAGE_BY_ID[m.packageId as PackageId]?.name ?? m.packageId}</span>
      <span className={s.figLabel}>Équipe G | D</span>
      <span className={`${s.fig} num`}>
        {formatNumber(m.left)} | {formatNumber(m.right)}
      </span>
      <span className={s.figLabel}>PV G | D</span>
      <span className={`${s.fig} num`}>
        {formatNumber(m.pvLeft)} | {formatNumber(m.pvRight)}
      </span>
    </button>
  );
}
