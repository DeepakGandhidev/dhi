import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { BonusEntry, Product } from "@/lib/models";
import { getAutoShip } from "@/lib/services/autoship";
import { expireHeldPurchaseBonuses, maintenanceStatus } from "@/lib/services/maintenance";
import { getRules } from "@/lib/services/rules";
import { formatBps, formatDateTime, formatFcfa, formatPv } from "@/lib/format";
import type { PackageId } from "@/lib/plan";
import { AutoShipManager } from "@/components/portal/AutoShipManager";
import { Notice, PageHead, ProgressBar, StatCard, ui } from "@/components/portal/ui";

export const metadata: Metadata = { title: "Auto Ship" };
export const dynamic = "force-dynamic";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

export default async function AutoShipPage() {
  const me = await currentMember();
  if (!me) redirect("/login");
  await expireHeldPurchaseBonuses(new Date(), me.memberCode).catch((err) => console.error("[autoship] expiry", err));

  const [rules, status, autoship, products, held] = await Promise.all([
    getRules(),
    maintenanceStatus(me.memberCode),
    getAutoShip(me.memberCode),
    Product.find({ status: "active", pv: { $gt: 0 } }).sort({ name: 1 }).select("name pv price").lean(),
    BonusEntry.aggregate([
      { $match: { member: me.memberCode, type: "GENERATIONAL_PURCHASE", status: "pending" } },
      { $group: { _id: null, total: { $sum: "$amount" }, n: { $sum: 1 } } },
    ]),
  ]);
  const pkg = rules.packages[me.packageId as PackageId];
  const heldTotal = held[0]?.total ?? 0;

  return (
    <div className={ui.page}>
      <PageHead
        title="Auto Ship"
        sub={`Maintenance obligatoire : ${status.minPv} à ${status.maxPv} PV d'achats personnels par mois pour recevoir le bonus générationnel.`}
      />

      <div className={ui.grid4}>
        <StatCard icon="pv" label={`PV de ${monthName(status.month)}`} value={formatPv(status.pv)} hint={`Minimum ${status.minPv} PV`} tone={status.qualified ? "green" : "gold"} />
        <StatCard icon={status.qualified ? "check" : "lock"} label="Auto Ship du mois" value={status.qualified ? "Validé" : "À valider"} hint={status.qualifiedAt ? `le ${formatDateTime(status.qualifiedAt)}` : `Encore ${formatPv(Math.max(0, status.minPv - status.pv))}`} tone={status.qualified ? "green" : "navy"} />
        <StatCard icon="gift" label="Bonus générationnel en attente" value={formatFcfa(heldTotal)} hint={status.qualified ? "Crédité" : "Crédité dès que l'Auto Ship est validé"} tone="gold" />
        <StatCard icon="truck" label="Fast Shop" value={status.fastShopOpen ? `+${formatBps(status.fastShopExtraBps)}` : "Fermé"} hint={status.fastShopOpen && status.fastShopUntil ? `jusqu'au ${formatDateTime(status.fastShopUntil)}` : `${status.fastShopHours} h après votre Auto Ship`} tone="purple" />
      </div>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Ce mois-ci</h2>
        <ProgressBar label={`Achats personnels de ${monthName(status.month)}`} value={`${formatPv(status.pv)} / ${status.minPv} PV`} ratio={Math.min(1, status.pv / status.minPv)} tone={status.qualified ? "green" : "gold"} />
        {status.qualified ? (
          <Notice tone="green" icon="check" title="Auto Ship validé">
            Votre bonus générationnel est actif jusqu&apos;à la fin du mois.
            {status.fastShopOpen && status.fastShopUntil
              ? ` Fast Shop ouvert : ${formatBps(status.fastShopExtraBps)} de remise en plus de votre remise ${pkg.name} jusqu'au ${formatDateTime(status.fastShopUntil)}.`
              : ""}
          </Notice>
        ) : (
          <p className={ui.pageSub} style={{ margin: 0 }}>
            Tant que vos achats du mois n&apos;atteignent pas {status.minPv} PV, les bonus générationnels sont mis en
            attente. Ils sont crédités dès que vous atteignez le minimum, et annulés si le mois se termine sans.
            Seuls les achats dont le paiement est confirmé comptent.
          </p>
        )}
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Mon bonus générationnel ({pkg.name})</h2>
        <p className={ui.pageSub} style={{ marginTop: 0 }}>
          Une commission sur les achats de produits de votre lignée de parrainage, uniquement si votre Auto Ship est
          actif :{" "}
          <strong>{pkg.purchaseGenerationBps.map((bps, i) => `G${i + 1} ${formatBps(bps)}`).join(" · ")}</strong>.
          Calcul : PV de l&apos;achat × {rules.pvValue} FCFA × votre taux.{" "}
          <Link href="/dashboard/bonus?tab=purchase" className={ui.sectionLink}>Mes bonus générationnels</Link>
        </p>
      </section>

      <section className={ui.card}>
        <h2 className={ui.sectionTitle}>Mon panier Auto Ship</h2>
        <AutoShipManager
          products={products.map((p) => ({ id: String(p._id), name: p.name, pv: p.pv, price: p.price }))}
          initial={{
            items: autoship.items.map((i) => ({ product: i.product, qty: i.qty })),
            address: autoship.shipping?.address ?? "",
            city: autoship.shipping?.city ?? me.city ?? "",
            notes: autoship.shipping?.notes ?? "",
            paymentMethod: autoship.paymentMethod,
            saved: autoship.items.length > 0,
          }}
          minPv={status.minPv}
          maxPv={status.maxPv}
        />
      </section>
    </div>
  );
}
