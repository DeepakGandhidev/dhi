import type { Metadata } from "next";
import Link from "next/link";
import { Awards } from "@/components/Awards";
import { Generations } from "@/components/Generations";
import { AWARD_BY_ID, NETWORK_BELOW, STAR_LEG_PV, formatFcfa } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Awards",
  description:
    "The DHI award program — the Star Bonus, then Silver to Shareholder — what each level asks for and what it rewards.",
};

export default function AwardsPage() {
  return (
    <>
      <section className="section section--tight">
        <div className="shell">
          <div style={{ maxWidth: "58ch" }}>
            <h1 style={{ fontSize: "var(--t-2xl)", fontStretch: "85%", lineHeight: 0.95, marginBottom: "0.35em" }}>
              The DHI award program
            </h1>
            <p className="lede">
              Reach excellence, achieve your greatest dreams. It starts with the Star Bonus, paid
              automatically at either of two marks: {NETWORK_BELOW} people in your downline, or{" "}
              {STAR_LEG_PV.toLocaleString("en-US")} PV on your left and on your right — a laptop and{" "}
              {formatFcfa(AWARD_BY_ID.star.cash)} in cash.
            </p>
            <p className="lede">
              From Silver to Manager, each level asks for a package, balanced PV on both legs, and
              one member who already holds the level below on your left and one on your right. From
              Divisional Manager on, your PV no longer has to balance between the two sides: you need
              the total, and two members holding the level below anywhere in your network.
            </p>
          </div>
        </div>
      </section>

      <section className="section section--tight">
        <div className="shell" style={{ maxWidth: "min(780px, 100% - 40px)" }}>
          <Awards />
        </div>
      </section>

      <section className="section" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <h2 style={{ fontSize: "var(--t-xl)", fontStretch: "90%", marginBottom: "0.5em" }}>
            What Star looks like
          </h2>
          <p className="lede" style={{ marginBottom: "clamp(26px, 4vw, 44px)" }}>
            Eight full generations, you included. Every position below is somebody being
            trained by the person above them.
          </p>
          <Generations />
          <div style={{ marginTop: 40 }}>
            <Link href="/join" className="btn btn--ink">
              Start at generation one
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
