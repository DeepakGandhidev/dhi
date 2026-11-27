import { PACKAGES, PURCHASE_GENERATIONS, SPONSORSHIP_GENERATIONS, formatPct, purchaseTotal, sponsorshipTotal } from "@/lib/plan";
import styles from "./RateTable.module.css";

/**
 * Sponsorship commission by generation and package, exactly as DHI publishes
 * it. A dash means that package is not paid on that generation.
 */
export function SponsorshipTable() {
  const generations = Array.from({ length: SPONSORSHIP_GENERATIONS }, (_, i) => i + 1);
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.caption}>
          Sponsorship commission by generation. Your own package picks the column.
        </caption>
        <thead>
          <tr>
            <th scope="col" className={styles.corner}>
              <span>Generation</span>
            </th>
            {PACKAGES.map((p) => (
              <th key={p.id} scope="col" className={styles.pkgHead}>
                <span className={styles.pkgName}>{p.name}</span>
                <span className={styles.pkgFinger}>{formatPct(sponsorshipTotal(p))} in all</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {generations.map((g) => (
            <tr key={g}>
              <th scope="row" className={styles.rowHead}>
                <span className={styles.rowLabel}>G{g}</span>
                <span className={styles.rowNote}>
                  {g === 1 ? "people you introduced" : g === 2 ? "people they introduced" : `${g} steps down your line`}
                </span>
              </th>
              {PACKAGES.map((p) => (
                <td key={p.id} className={`${styles.cell} num`}>
                  {p.sponsorship[g - 1] ? formatPct(p.sponsorship[g - 1]) : "—"}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className={styles.rowHead}>
              <span className={styles.rowLabel}>Total</span>
              <span className={styles.rowNote}>across every generation</span>
            </th>
            {PACKAGES.map((p) => (
              <td key={p.id} className={`${styles.cell} num`}>
                <strong>{formatPct(sponsorshipTotal(p))}</strong>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Binary rate and daily ceiling, and the matching bonus, per package. */
export function BinaryMatchingTable() {
  const rows = [
    { label: "Binary rate", note: "on each matched pair", get: (p: (typeof PACKAGES)[number]) => formatPct(p.binary) },
    { label: "Maximum pairs per day", note: "the rest carries over", get: (p: (typeof PACKAGES)[number]) => `${p.maxPairsPerDay}` },
    { label: "Matching, G1", note: "of their binary bonus", get: (p: (typeof PACKAGES)[number]) => (p.matching[0] ? formatPct(p.matching[0]) : "—") },
    { label: "Matching, G2", note: "of their binary bonus", get: (p: (typeof PACKAGES)[number]) => (p.matching[1] ? formatPct(p.matching[1]) : "—") },
    { label: "Matching, G3", note: "of their binary bonus", get: (p: (typeof PACKAGES)[number]) => (p.matching[2] ? formatPct(p.matching[2]) : "—") },
  ];
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.caption}>Binary and matching bonus by package.</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.corner}>
              <span>What you get</span>
            </th>
            {PACKAGES.map((p) => (
              <th key={p.id} scope="col" className={styles.pkgHead}>
                <span className={styles.pkgName}>{p.name}</span>
                <span className={styles.pkgFinger}>{p.finger}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className={styles.rowHead}>
                <span className={styles.rowLabel}>{row.label}</span>
                <span className={styles.rowNote}>{row.note}</span>
              </th>
              {PACKAGES.map((p) => (
                <td key={p.id} className={`${styles.cell} num`}>
                  {row.get(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Generational purchase bonus by generation and package (needs an active Auto Ship). */
export function PurchaseGenerationTable() {
  const generations = Array.from({ length: PURCHASE_GENERATIONS }, (_, i) => i + 1);
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.caption}>
          Generational purchase bonus: a share of the PV value of your line&apos;s product purchases.
        </caption>
        <thead>
          <tr>
            <th scope="col" className={styles.corner}>
              <span>Generation</span>
            </th>
            {PACKAGES.map((p) => (
              <th key={p.id} scope="col" className={styles.pkgHead}>
                <span className={styles.pkgName}>{p.name}</span>
                <span className={styles.pkgFinger}>{formatPct(purchaseTotal(p))} in all</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {generations.map((g) => (
            <tr key={g}>
              <th scope="row" className={styles.rowHead}>
                <span className={styles.rowLabel}>G{g}</span>
              </th>
              {PACKAGES.map((p) => (
                <td key={p.id} className={`${styles.cell} num`}>
                  {p.purchaseGenerations[g - 1] ? formatPct(p.purchaseGenerations[g - 1]) : "—"}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className={styles.rowHead}>
              <span className={styles.rowLabel}>Total</span>
            </th>
            {PACKAGES.map((p) => (
              <td key={p.id} className={`${styles.cell} num`}>
                <strong>{formatPct(purchaseTotal(p))}</strong>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
