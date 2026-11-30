import type { Metadata } from "next";
import Link from "next/link";
import { STOCKIST_LEVELS, STOCKIST_SUPPORT, formatFcfa } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Stockist plan",
  description:
    "The DHI stockist plan: run a DHI Stockist Centre where members collect what they buy. Five plans from 5 000 000 to 460 000 000 FCFA, 5 % to 14 % of the PV of every product handed over.",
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
              Grow your business, build your success. Open your own DHI Stockist Centre: members collect
              the products they bought online at your shop, and you earn a percentage of the PV of every
              product you hand over. Together, we go further.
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
                  <th style={num}>Commission on PV</th>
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
                    <td style={cell}>{l.renewal === null ? "Unlimited" : `After ${l.renewal * 100}% of capital moved`}</td>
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
            <h2 style={{ fontSize: "var(--t-l)", marginBottom: "0.4em" }}>Your Stockist Back Office</h2>
            <p>
              Buy a plan from your member area; as soon as DHI confirms the payment, your Stockist Back Office
              opens on your account, and the products DHI allocates to you are recorded in it.
            </p>
            <p>
              Members buy online with their own username, and their products stay linked to it. When one comes
              to your centre, you enter their username and see what they bought, already collected and can
              still collect. You validate what you hand over, their balance updates, and your commission is
              credited straight away. Every collection is recorded with the member, your centre, the
              quantities, the date and the time.
            </p>
            <p className="num" style={{ fontWeight: 700 }}>
              Member buys online → comes to your centre → you validate → you earn on the PV
            </p>
          </div>
          <div>
            <h2 style={{ fontSize: "var(--t-l)", marginBottom: "0.4em" }}>Capital renewal</h2>
            <p>
              Your contract runs until you have moved products worth 100% of your capital (Discovery), 150%
              (Essential) or 200% (Primo Shop); it is then renewed to open a new cycle. Super Shop and
              Wholesaler Shop are unlimited.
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
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link href="/dashboard/stockiste" className="btn btn--ink">
              Buy a stockist plan
            </Link>
            <Link href="/join" className="btn">
              Become a member
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
