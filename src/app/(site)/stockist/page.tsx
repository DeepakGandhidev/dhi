import type { Metadata } from "next";
import Link from "next/link";
import { STOCKIST_LEVELS, STOCKIST_SUPPORT, formatFcfa } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Stockist plan",
  description:
    "The DHI stockist plan: five levels from 5 000 000 to 460 000 000 FCFA, a 5 % to 14 % bonus on destocked products, capital renewal and high-level support.",
};

const cell: React.CSSProperties = { padding: "12px 14px", borderTop: "1px solid var(--rule, #e3e6f0)", textAlign: "left" };
const num: React.CSSProperties = { ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

export default function StockistPage() {
  return (
    <>
      <section className="section section--tight">
        <div className="shell">
          <div style={{ maxWidth: "60ch" }}>
            <h1 style={{ fontSize: "var(--t-2xl)", fontStretch: "85%", lineHeight: 0.95, marginBottom: "0.35em" }}>
              Stockist plan
            </h1>
            <p className="lede">
              Grow your business, build your success. Invest in DHI stock, run your own DHI shop, and
              earn the bonus of your level on every product you destock. Together, we go further.
            </p>
          </div>
        </div>
      </section>

      <section className="section section--tight" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <h2 style={{ fontSize: "var(--t-xl)", fontStretch: "90%", marginBottom: "0.4em" }}>The five stockist levels</h2>
          <p className="lede">The more you invest, the more you grow.</p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
              <thead>
                <tr>
                  <th style={cell}>Level</th>
                  <th style={cell}>Category</th>
                  <th style={num}>Investment</th>
                  <th style={num}>Bonus</th>
                  <th style={cell}>Capital renewal</th>
                </tr>
              </thead>
              <tbody>
                {STOCKIST_LEVELS.map((l) => (
                  <tr key={l.id}>
                    <td style={cell}><strong>{l.name}</strong></td>
                    <td style={cell}>{l.category}</td>
                    <td style={num} className="num">{formatFcfa(l.investment)}</td>
                    <td style={num} className="num">{Math.round(l.rate * 1000) / 10}%</td>
                    <td style={cell}>{l.renewal === null ? "Unlimited" : `${l.renewal * 100}% of capital`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section section--tight">
        <div className="shell" style={{ display: "grid", gap: "clamp(24px, 4vw, 48px)", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <div>
            <h2 style={{ fontSize: "var(--t-l)", marginBottom: "0.4em" }}>Stockist account and back office</h2>
            <p>
              Every investor gets a personal stockist account with a dedicated back office. The products
              DHI delivers to you and every destocking you make are recorded and tracked there.
            </p>
            <p>
              The bonus of your level is applied to the products effectively destocked and recorded in your
              back office, once DHI confirms them.
            </p>
            <p className="num" style={{ fontWeight: 700 }}>
              Investment → Stockist account → Product destocking → Back office → Bonus
            </p>
          </div>
          <div>
            <h2 style={{ fontSize: "var(--t-l)", marginBottom: "0.4em" }}>Capital renewal</h2>
            <p>
              Discovery, Essential and Primo Shop destock up to 100%, 150% and 200% of their capital; at that
              threshold the capital is renewed to open a new cycle. Super Shop and Wholesaler Shop have no
              threshold.
            </p>
          </div>
        </div>
      </section>

      <section className="section section--tight" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <h2 style={{ fontSize: "var(--t-xl)", fontStretch: "90%", marginBottom: "0.4em" }}>High-level support</h2>
          <p className="lede">
            From {formatFcfa(STOCKIST_SUPPORT.from)}, a complete package to develop your business centre:
          </p>
          <ul style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", padding: 0, listStyle: "none" }}>
            {STOCKIST_SUPPORT.items.map((i) => (
              <li key={i} style={{ padding: "14px 16px", borderRadius: 14, background: "var(--paper, #fff)", fontWeight: 600 }}>
                {i}
              </li>
            ))}
          </ul>
          <p style={{ marginTop: 24 }}>
            <strong>Health · Wellness · Prosperity.</strong> DHI International, your partner in success.
          </p>
          <Link href="/join" className="btn btn--ink">
            Become a member
          </Link>
        </div>
      </section>
    </>
  );
}
