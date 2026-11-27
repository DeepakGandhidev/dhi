import mongoose from "mongoose";
import { AutoShip, Member, Product, type AutoShipDoc, type MemberDoc } from "../models";
import { placeOrder, priceItems } from "./orders";
import { getRules } from "./rules";
import { BusinessError } from "./tx";

/**
 * The member's saved Auto Ship basket. It must carry between the Auto Ship
 * minimum and maximum PV (50 to 100 by default), so ordering it once a month
 * is always enough to meet the maintenance and never more than the plan asks.
 */

export async function getAutoShip(memberCode: string) {
  const doc = await AutoShip.findOne({ member: memberCode }).lean<AutoShipDoc>();
  const items = doc?.items ?? [];
  const products = items.length
    ? await Product.find({ _id: { $in: items.map((i) => i.product) } })
        .select("name slug pv price status images")
        .lean()
    : [];
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const lines = items
    .map((i) => ({ ...i, p: byId.get(String(i.product)) }))
    .filter((l) => l.p)
    .map((l) => ({
      product: String(l.product),
      name: l.p!.name,
      slug: l.p!.slug,
      pv: l.p!.pv,
      price: l.p!.price,
      qty: l.qty,
      available: l.p!.status === "active",
    }));
  return {
    items: lines,
    pv: lines.reduce((n, l) => n + l.pv * l.qty, 0),
    shipping: doc?.shipping ?? null,
    paymentMethod: doc?.paymentMethod ?? "mobile_money",
  };
}

export async function saveAutoShip(
  memberCode: string,
  input: {
    items: { product: string; qty: number }[];
    shipping: { address: string; city: string; notes?: string };
    paymentMethod: AutoShipDoc["paymentMethod"];
  }
) {
  const rules = await getRules();
  const errors: Record<string, string> = {};
  const items = input.items
    .filter((i) => mongoose.isValidObjectId(i.product))
    .map((i) => ({ product: new mongoose.Types.ObjectId(i.product), qty: Math.max(1, Math.min(99, Math.floor(i.qty))) }));
  const products = await Product.find({ _id: { $in: items.map((i) => i.product) }, status: "active" })
    .select("pv")
    .lean();
  const pvOf = new Map(products.map((p) => [String(p._id), p.pv]));
  const kept = items.filter((i) => pvOf.has(String(i.product)));
  const pv = kept.reduce((n, i) => n + (pvOf.get(String(i.product)) ?? 0) * i.qty, 0);

  if (kept.length === 0) errors.items = "Ajoutez au moins un produit.";
  else if (pv < rules.autoship.minPv) errors.items = `Votre Auto Ship fait ${pv} PV : il en faut au moins ${rules.autoship.minPv}.`;
  else if (pv > rules.autoship.maxPv) errors.items = `Votre Auto Ship fait ${pv} PV : le maximum est ${rules.autoship.maxPv}.`;
  if (input.shipping.address.trim().length < 4) errors.address = "Indiquez l'adresse de livraison.";
  if (input.shipping.city.trim().length < 2) errors.city = "Indiquez la ville.";
  if (Object.keys(errors).length) throw new BusinessError("Vérifiez votre Auto Ship.", 422, undefined, errors);

  await AutoShip.updateOne(
    { member: memberCode },
    {
      $set: {
        items: kept,
        shipping: {
          address: input.shipping.address.trim().slice(0, 200),
          city: input.shipping.city.trim().slice(0, 80),
          notes: input.shipping.notes?.trim().slice(0, 300) || undefined,
        },
        paymentMethod: input.paymentMethod,
      },
    },
    { upsert: true }
  );
  return getAutoShip(memberCode);
}

/** Places this month's Auto Ship order from the saved basket. */
export async function orderAutoShip(memberCode: string) {
  const me = await Member.findOne({ memberCode }).lean<MemberDoc>();
  if (!me) throw new BusinessError("Membre introuvable.", 404);
  const doc = await AutoShip.findOne({ member: memberCode }).lean<AutoShipDoc>();
  if (!doc || doc.items.length === 0 || !doc.shipping) {
    throw new BusinessError("Enregistrez d'abord votre Auto Ship.", 409);
  }
  const rules = await getRules();
  const priced = await priceItems(doc.items, me);
  if (priced.pvTotal < rules.autoship.minPv || priced.pvTotal > rules.autoship.maxPv) {
    throw new BusinessError(
      `Votre Auto Ship fait ${priced.pvTotal} PV : il doit être entre ${rules.autoship.minPv} et ${rules.autoship.maxPv} PV.`,
      409
    );
  }
  return placeOrder({
    cartOwner: `m:${memberCode}`,
    buyer: me,
    shipping: { ...doc.shipping, notes: [doc.shipping.notes, "Auto Ship"].filter(Boolean).join(" · ") },
    paymentMethod: doc.paymentMethod,
    items: doc.items,
  });
}
