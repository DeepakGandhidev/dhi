import type { Metadata } from "next";
import Link from "next/link";
import { BinaryCalculator } from "@/components/BinaryCalculator";
import { Generations } from "@/components/Generations";
import { Reveal } from "@/components/Reveal";
import { BinaryMatchingTable, PurchaseGenerationTable, SponsorshipTable } from "@/components/SponsorshipTable";
import {
  AUTOSHIP,
  AWARD_BY_ID,
  FAST_SHOP,
  PACKAGES,
  PACKAGE_BY_ID,
  STAR_LEG_PV,
  matchingEarnings,
  upgradeEarnings,
  sponsorshipEarnings,
  PAIR_PV,
  PAIR_BALANCED_PV,
  PV_VALUE,
  NETWORK_BELOW,
  NETWORK_TOTAL,
  formatFcfa,
  formatPct,
  pvToFcfa,
} from "@/lib/plan";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "The plan",
  description:
    "How DHI pays: sponsorship commission across up to ten generations, a 25 PV binary match with a daily ceiling, a matching bonus on your line's binary, the Star bonus, and personal purchase discounts.",
};

const SECTIONS = [
  { id: "direct", label: "Sponsorship" },
  { id: "binary", label: "Binary bonus" },
  { id: "matching", label: "Matching bonus" },
  { id: "generations", label: "Generations" },
  { id: "purchase", label: "Generational purchase" },
  { id: "autoship", label: "Auto Ship" },
  { id: "upgrade", label: "Upgrade bonus" },
  { id: "fastshop", label: "Fast Shop" },
  { id: "mutual", label: "Mutual Support" },
  { id: "star", label: "Star bonus" },
  { id: "fast", label: "Fast Cumulative" },
  { id: "discount", label: "Your discount" },
];

export default function PlanPage() {
  const maxDirect = Math.max(...PACKAGES.map((p) => p.direct));

  return (
    <>
      <section className="section section--tight" style={{ paddingBottom: 0 }}>
        <div className="shell">
          <div style={{ maxWidth: "62ch" }}>
            <h1 className={styles.title}>How the money moves</h1>
            <p className="lede">
              DHI pays on five things: who you and your line bring in, what your two legs
              match, what the people you sponsored earn on their own legs, how complete your
              structure is, and what you buy yourself. One point of volume is always{" "}
              <span className="num">{PV_VALUE} FCFA</span> — that conversion never changes,
              so every figure below can be checked with a calculator.
            </p>
            <nav className={styles.toc} aria-label="On this page">
              {SECTIONS.map((s) => (
                <a key={s.id} href={`#${s.id}`} className={styles.tocLink}>
                  {s.label}
                </a>
              ))}
            </nav>
          </div>
        </div>
      </section>

      {/* Direct sponsorship */}
      <section className="section section--tight" id="direct">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>Direct and indirect sponsorship</h2>
            <p className="lede">
              When someone you introduced joins, you earn a percentage of the PV value of the
              package they bought — that is generation 1. When they introduce someone, you are
              paid again on generation 2, and so on down your line. Your own package decides
              both the rates and how many generations deep you are paid.
            </p>
          </div>

          <Reveal className={styles.ladder}>
            {PACKAGES.map((p) => (
              <div className={styles.rung} key={p.id}>
                <span className={styles.rungName}>{p.name}</span>
                <div className={styles.rungTrack}>
                  <div
                    className={styles.rungFill}
                    style={{ width: `${(p.direct / maxDirect) * 100}%` }}
                  />
                </div>
                <span className={`${styles.rungPct} num`}>{formatPct(p.direct)}</span>
              </div>
            ))}
          </Reveal>

          <p style={{ marginTop: 26, fontSize: "var(--t-s)", color: "var(--text-muted)" }}>
            Worked through: you hold {PACKAGE_BY_ID.thumb.name} at{" "}
            {formatPct(PACKAGE_BY_ID.thumb.direct)} on generation 1. Someone you introduced joins on{" "}
            {PACKAGE_BY_ID.middle.name} ({PACKAGE_BY_ID.middle.pv} PV ={" "}
            <span className="num">{formatFcfa(pvToFcfa(PACKAGE_BY_ID.middle.pv))}</span>). Your
            direct bonus is{" "}
            <span className="num">
              {formatFcfa(sponsorshipEarnings(PACKAGE_BY_ID.thumb, PACKAGE_BY_ID.middle, 1).total)}
            </span>
            . If they then introduce another {PACKAGE_BY_ID.middle.name} member, that is your
            generation 2 at {formatPct(PACKAGE_BY_ID.thumb.sponsorship[1])}:{" "}
            <span className="num">
              {formatFcfa(sponsorshipEarnings(PACKAGE_BY_ID.thumb, PACKAGE_BY_ID.middle, 2).total)}
            </span>
            .
          </p>

          <div style={{ marginTop: "clamp(28px, 4vw, 48px)" }}>
            <SponsorshipTable />
          </div>
          <p style={{ marginTop: 18, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Generations here follow who introduced whom — not where people sit in the binary
            tree. A dash means that package is not paid on that generation.
          </p>
        </div>
      </section>

      {/* Binary */}
      <section className="section" id="binary" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The binary bonus</h2>
            <p className="lede">
              Your network has exactly two sides. Everybody you sponsor, and everybody they
              sponsor, lands on the left or the right. Volume only pays when it{" "}
              <em>matches</em> across the two.
            </p>
          </div>

          {/* The structure, drawn */}
          <div className={styles.tree} aria-hidden="true">
            <span className={styles.node}>You</span>
            <Rungs />
            <div className={`${styles.branch} ${styles.legRow}`}>
              <div className={styles.legCol}>
                <span className={`${styles.node} ${styles.nodeLeg}`}>Left leg</span>
                <div className={styles.pairRow}>
                  <span className={`${styles.node} ${styles.nodeDown}`}>A</span>
                  <span className={`${styles.node} ${styles.nodeDown}`}>B</span>
                </div>
              </div>
              <div className={styles.legCol}>
                <span className={`${styles.node} ${styles.nodeLeg}`}>Right leg</span>
                <div className={styles.pairRow}>
                  <span className={`${styles.node} ${styles.nodeDown}`}>C</span>
                  <span className={`${styles.node} ${styles.nodeDown}`}>D</span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: "grid", justifyItems: "center" }}>
            <div className={styles.matchBadge}>
              <span className={`${styles.matchSum} num`}>
                {PAIR_PV} PV left + {PAIR_PV} PV right = 1 pair = {PAIR_BALANCED_PV} balanced PV
              </span>
              <span className={styles.matchNote}>
                Bonus = balanced PV × {PV_VALUE} × your package rate. One pair is{" "}
                {formatFcfa(pvToFcfa(PAIR_BALANCED_PV))} of balanced volume.
              </span>
            </div>
          </div>

          <div style={{ marginTop: "clamp(36px, 5vw, 64px)" }}>
            <BinaryCalculator />
          </div>

          <p style={{ marginTop: 30, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Unmatched volume is not lost. If your left leg runs at{" "}
            <span className="num">100 PV</span> and your right at{" "}
            <span className="num">50 PV</span>, two pairs form and{" "}
            <span className="num">50 PV</span> stays on the left, waiting for the right side to
            catch up. This is why balancing the legs matters more than growing one of them.
          </p>

          <div style={{ marginTop: "clamp(28px, 4vw, 48px)" }}>
            <BinaryMatchingTable />
          </div>
          <p style={{ marginTop: 18, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Each package is paid up to a set number of pairs per day —{" "}
            {PACKAGES.map((p) => `${p.maxPairsPerDay} on ${p.name}`).join(", ")}. Pairs beyond
            that stay on your legs and are paid on the following days. These limits are
            theoretical maximums, not guaranteed earnings.
          </p>
        </div>
      </section>

      {/* Matching */}
      <section className="section section--tight" id="matching">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The matching bonus</h2>
            <p className="lede">
              Reserved for {PACKAGE_BY_ID.ring.name}, {PACKAGE_BY_ID.middle.name} and{" "}
              {PACKAGE_BY_ID.thumb.name}. When someone in your sponsorship line is paid a binary
              bonus, you receive a percentage of it on top — nothing is taken from theirs.
            </p>
          </div>
          <div className={styles.discountGrid}>
            {PACKAGES.filter((p) => p.matching.length > 0).map((p) => (
              <div className={styles.discountCell} key={p.id}>
                <span className={`${styles.discountPct} num`}>
                  {p.matching.map((r) => formatPct(r)).join(" · ")}
                </span>
                <span className={styles.discountName}>{p.name}</span>
                <span className={styles.discountNote}>
                  {p.matching.length === 1
                    ? "On generation 1"
                    : `On generations 1 to ${p.matching.length}`}
                </span>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 26, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Worked through: a member you introduced (your G1) receives a binary bonus of{" "}
            <span className="num">{formatFcfa(100_000)}</span>. At{" "}
            {formatPct(PACKAGE_BY_ID.ring.matching[0])}, your matching bonus is{" "}
            <span className="num">
              {formatFcfa(matchingEarnings(PACKAGE_BY_ID.ring, 100_000, 1).total)}
            </span>
            .
          </p>
        </div>
      </section>

      {/* Generations */}
      <section className="section" id="generations">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>How deep the bonus reaches</h2>
            <p className="lede">
              Two, four, eight, all the way to a hundred and twenty-eight. The binary bonus is
              paid through eight generations, you included — {NETWORK_BELOW} people below you, {NETWORK_TOTAL} positions
              counting your own.
            </p>
          </div>
          <Generations />
        </div>
      </section>

      {/* Generational purchase bonus */}
      <section className="section section--tight" id="purchase">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The generational purchase bonus</h2>
            <p className="lede">
              A commission on the product purchases made by your sponsorship line — only in a month where your own
              Auto Ship is active. Each purchase pays on its PV value: PV × {PV_VALUE} FCFA × your rate for that
              generation.
            </p>
          </div>
          <PurchaseGenerationTable />
          <p style={{ marginTop: 18, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Worked through: someone you introduced (your G1) buys{" "}
            <span className="num">60 PV</span> of products. On {PACKAGE_BY_ID.thumb.name} you earn{" "}
            {formatPct(PACKAGE_BY_ID.thumb.purchaseGenerations[0])} of{" "}
            <span className="num">{formatFcfa(pvToFcfa(60))}</span> ={" "}
            <span className="num">{formatFcfa(pvToFcfa(60) * PACKAGE_BY_ID.thumb.purchaseGenerations[0])}</span>.
          </p>
        </div>
      </section>

      {/* Auto Ship */}
      <section className="section section--tight" id="autoship" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>Auto Ship — the monthly maintenance</h2>
            <p className="lede">
              To receive the generational purchase bonus, your Auto Ship must be active every month: between{" "}
              <span className="num">{AUTOSHIP.minPv}</span> and <span className="num">{AUTOSHIP.maxPv} PV</span> of
              your own purchases. Set your Auto Ship basket once in your member area and order it each month in one
              click. Bonuses earned before your maintenance is reached are held, and paid the moment it is — or
              cancelled if the month ends without it.
            </p>
          </div>
        </div>
      </section>

      {/* Upgrade */}
      <section className="section section--tight" id="upgrade">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The upgrade bonus</h2>
            <p className="lede">
              The more you help the people you sponsored grow, the more you are rewarded. When someone you
              introduced moves up to a bigger pack, you earn a bonus on the difference in PV, at the rate of the
              pack they reached. They pay only the price difference.
            </p>
          </div>
          <div className={styles.discountGrid}>
            {PACKAGES.map((p) => (
              <div className={styles.discountCell} key={p.id}>
                <span className={`${styles.discountPct} num`}>{formatPct(p.upgrade)}</span>
                <span className={styles.discountName}>{p.name}</span>
                <span className={styles.discountNote}>of the PV difference</span>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 26, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Worked through: someone you sponsored moves from {PACKAGE_BY_ID.index.name} (
            {PACKAGE_BY_ID.index.pv} PV) to {PACKAGE_BY_ID.ring.name} ({PACKAGE_BY_ID.ring.pv} PV). The difference
            is {upgradeEarnings(PACKAGE_BY_ID.index, PACKAGE_BY_ID.ring).pv} PV ={" "}
            <span className="num">{formatFcfa(upgradeEarnings(PACKAGE_BY_ID.index, PACKAGE_BY_ID.ring).base)}</span>.
            At {formatPct(PACKAGE_BY_ID.ring.upgrade)}, your upgrade bonus is{" "}
            <span className="num">{formatFcfa(upgradeEarnings(PACKAGE_BY_ID.index, PACKAGE_BY_ID.ring).total)}</span>.
          </p>
        </div>
      </section>

      {/* Fast Shop */}
      <section className="section section--tight" id="fastshop" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>Fast Shop — 24 hours of exceptional prices</h2>
            <p className="lede">
              Once your monthly maintenance is reached, you get a {FAST_SHOP.hours}-hour window to buy products
              at even lower prices than your personal shopping discount. It rewards maintaining, builds loyalty and
              keeps the whole network buying at the end of every month.
            </p>
          </div>
        </div>
      </section>

      {/* Mutual Support */}
      <section className="section section--tight" id="mutual">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The Mutual Support Bonus — love &amp; teamwork</h2>
            <p className="lede">
              Together, we go further. Every time your sponsor is credited a bonus from the plan — sponsorship,
              binary, matching, generational purchase or upgrade — you earn a share of it, set by your own pack.
              Nothing is taken from your sponsor.
            </p>
          </div>
          <div className={styles.discountGrid}>
            {PACKAGES.map((p) => (
              <div className={styles.discountCell} key={p.id}>
                <span className={`${styles.discountPct} num`}>{formatPct(p.mutualSupport)}</span>
                <span className={styles.discountName}>{p.name}</span>
                <span className={styles.discountNote}>of your sponsor&apos;s bonuses</span>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 26, fontSize: "var(--t-s)", color: "var(--text-muted)", maxWidth: "62ch" }}>
            Worked through: your sponsor is credited a binary bonus of{" "}
            <span className="num">{formatFcfa(100_000)}</span>. On {PACKAGE_BY_ID.middle.name} you earn{" "}
            {formatPct(PACKAGE_BY_ID.middle.mutualSupport)}:{" "}
            <span className="num">{formatFcfa(100_000 * PACKAGE_BY_ID.middle.mutualSupport)}</span>.
          </p>
          <div className={styles.head} style={{ marginTop: "clamp(28px, 4vw, 48px)" }}>
            <h3 className={styles.h2} style={{ fontSize: "var(--t-l)" }}>Registration bonus</h3>
            <p className="lede">
              Holders of the {PACKAGE_BY_ID.thumb.name} pack receive{" "}
              <span className="num">{formatFcfa(PACKAGE_BY_ID.thumb.registration)}</span> for every person they
              register, paid once that person&apos;s pack is confirmed.
            </p>
          </div>
        </div>
      </section>

      {/* Star bonus */}
      <section className="section section--tight" id="star" style={{ background: "var(--paper-deep)" }}>
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>The Star bonus</h2>
            <p className="lede">
              Paid automatically the moment you reach either one of two marks:{" "}
              <span className="num">{NETWORK_BELOW}</span> people in your lineage, or{" "}
              <span className="num">{STAR_LEG_PV.toLocaleString("en-US")} PV</span> accumulated
              on your left and on your right. The reward is one computer and{" "}
              <span className="num">{formatFcfa(AWARD_BY_ID.star.cash)}</span> in cash.
            </p>
          </div>
          <Link href="/awards" className="btn btn--ghost">
            See every award
          </Link>
        </div>
      </section>

      {/* Fast Cumulative */}
      <section className="section section--tight" id="fast">
        <div className="shell">
          <div className={styles.fast}>
            <div>
              <div className={`${styles.fastNum} num`}>{NETWORK_BELOW}</div>
              <p className={styles.fastLabel}>people, and the Fast Cumulative unlocks.</p>
            </div>
            <div>
              <h2 className={styles.h2} style={{ color: "var(--paper)" }}>
                Fast Cumulative
              </h2>
              <p style={{ color: "#b9c0e6", fontSize: "var(--t-s)" }}>
                A milestone of its own, separate from the binary: the structure complete to the end of the eighth generation,{" "}
                {NETWORK_BELOW} positions below you, both legs carrying their share. It rewards
                finishing the shape rather than running one strong leg.
              </p>
              <p style={{ color: "#8189b8", fontSize: "var(--t-xs)", margin: 0 }}>
                Confirm the current Fast Cumulative amount with your sponsor or the DHI office
                before you plan around it.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Discount */}
      <section className="section section--tight" id="discount">
        <div className="shell">
          <div className={styles.head}>
            <h2 className={styles.h2}>What you pay for your own products</h2>
            <p className="lede">
              The personal purchase bonus: a reduction on everything you reorder, set by your
              package. It is the quietest part of the plan and the one active sellers feel
              most.
            </p>
          </div>
          <div className={styles.discountGrid}>
            {PACKAGES.map((p) => (
              <div className={styles.discountCell} key={p.id}>
                <span className={`${styles.discountPct} num`}>{formatPct(p.discount)}</span>
                <span className={styles.discountName}>{p.name}</span>
                <span className={styles.discountNote}>
                  Saves {formatFcfa(p.amount * p.discount)} on a {formatFcfa(p.amount)} reorder
                </span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 40 }}>
            <Link href="/join" className="btn btn--primary">
              Join DHI
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

/** The two connector lines from "You" down to the legs. */
function Rungs() {
  return (
    <svg
      viewBox="0 0 560 54"
      width="100%"
      style={{ maxWidth: 560, height: 54, display: "block" }}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M280 0 V34 M140 34 H420 M140 34 V54 M420 34 V54"
        stroke="var(--rule)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
