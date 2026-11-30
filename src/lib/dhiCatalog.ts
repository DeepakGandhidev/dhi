import { Category, Counter, Product } from "./models";
import { PRODUCT_INFO } from "./productInfo";

/**
 * DHI's own product range, from the official 30-product price list.
 * Loaded into the database on first use (missing products only, matched by
 * slug), so a deployment brings them in without touching the database by
 * hand. Anything edited in /admin afterwards is never overwritten.
 */

export const DHI_CATEGORIES = [
  ["complements-alimentaires", "Compléments alimentaires"],
  ["thes-et-cafe", "Thés et café"],
  ["soins", "Soins et gels"],
] as const;

type CategorySlug = (typeof DHI_CATEGORIES)[number][0];
export type ImageKind = "bottle" | "box" | "pouch" | "tube";

export type DhiProduct = {
  n: number;
  slug: string;
  name: string;
  price: number; // FCFA
  pv: number; // steps of 0.5
  /** Quantity / content, as on the price list. */
  size: string;
  category: CategorySlug;
  image: ImageKind;
  /** A real packshot exists at public/products/<slug>.jpg. */
  photo: boolean;
};

const slugify = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\+/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const P = (
  n: number,
  name: string,
  price: number,
  pv: number,
  size: string,
  opts: { category?: CategorySlug; image?: ImageKind; slug?: string; photo?: boolean } = {}
): DhiProduct => ({
  n,
  name,
  price,
  pv,
  size,
  category: opts.category ?? "complements-alimentaires",
  image: opts.image ?? (/sachet/.test(size) ? "box" : /ml/.test(size) ? "bottle" : "bottle"),
  // Products already in the store keep their slug, so orders and reviews stay attached.
  slug: opts.slug ?? slugify(name),
  photo: opts.photo ?? false,
});

const TEA = { category: "thes-et-cafe" as const, image: "box" as const };

/** The official 30-product price list. */
export const DHI_PRODUCTS: DhiProduct[] = [
  P(1, "Cleaner", 2_000, 1.5, "100 grammes", { category: "soins", image: "tube", photo: true }),
  P(2, "Inner Purity", 13_000, 10, "60 gélules"),
  P(3, "Aqua 14", 13_000, 10, "150 ml", { photo: true }),
  P(4, "NaturaGuard+", 20_000, 10, "30 gélules", { photo: true }),
  P(5, "Moving Coffee", 12_000, 10, "15 sachets", { ...TEA, image: "pouch", photo: true }),
  P(6, "Colon Cleaner", 10_000, 10, "150 grammes", { image: "box", photo: true }),
  P(7, "Active Cellular", 25_000, 15, "15 sachets", { photo: true }),
  P(8, "Vitality", 35_000, 30, "30 sachets", { photo: true }),
  P(9, "Vita-Heart", 25_600, 25, "60 gélules", { photo: true }),
  P(10, "D-Young", 15_000, 12, "60 gélules", { photo: true }),
  P(11, "MDS Care", 20_000, 15, "60 gélules", { photo: true }),
  P(12, "Eagle Eyes", 25_000, 15, "60 gélules", { photo: true }),
  P(13, "Erecmax", 15_000, 12, "60 gélules", { photo: true }),
  P(14, "Stability", 15_000, 12, "60 gélules", { photo: true }),
  P(15, "Hemato+", 18_000, 13, "30 gélules", { slug: "hemato", photo: true }),
  P(16, "Hemodigesti", 12_000, 10, "30 gélules", { slug: "hemo-digesti", photo: true }),
  P(17, "Palu-Cure", 5_000, 3, "10 sachets", { ...TEA, slug: "palucure", photo: true }),
  P(18, "Anti-Anémie", 5_000, 3, "10 sachets", { image: "box", photo: true }),
  P(19, "Thé Ventre Réduit", 5_000, 3, "12 sachets", { ...TEA, photo: true }),
  P(20, "Thé Cholestérol", 5_000, 3, "12 sachets", { ...TEA, photo: true }),
  P(21, "Active Life", 10_000, 8, "60 gélules", { photo: true }),
  P(22, "Kidney Protect", 20_000, 10, "400 ml", { slug: "kidneys-protect", photo: true }),
  P(23, "Mind Plus", 20_000, 10, "20 sachets", { image: "box", photo: true }),
  P(24, "Nasale+", 30_000, 20, "20 sachets", { image: "box", slug: "nasale", photo: true }),
  P(25, "Base Forte", 30_000, 20, "20 sachets", { image: "box", photo: true }),
  P(26, "Cellule Beta+", 30_000, 20, "20 sachets", { image: "box", slug: "cellule-beta", photo: true }),
  P(27, "Sino Rhinite", 15_000, 10, "100 ml", { photo: true }),
  P(28, "FertiKing", 15_000, 10, "60 gélules", { photo: true }),
  P(29, "Fertiqueen", 15_000, 10, "60 gélules", { photo: true }),
  P(30, "Prosta Easy", 15_000, 12, "60 gélules", { photo: true }),
];

/**
 * Bumped whenever DHI publishes a new price list. Each version is applied to
 * the database once: names, prices, PV, contents and photos are brought in
 * line with the list, and DHI products that are no longer on it are hidden
 * (set to draft, never deleted, so past orders keep their lines). Admin edits
 * made after a version is applied are kept until the next version.
 */
export const DHI_CATALOG_VERSION = 2;

export const productImagePath = (slug: string) => {
  const p = DHI_PRODUCTS.find((x) => x.slug === slug);
  return p?.photo ? `/products/${slug}.jpg` : `/products/${slug}.svg`;
};

const STOCK = 100;
const PLACEHOLDER = "Produit Divine Health International.";

const characteristics = (p: DhiProduct) => [
  ...(PRODUCT_INFO[p.slug]?.benefits ?? []),
  `Contenance : ${p.size}`,
  `${String(p.pv).replace(".", ",")} PV par unité`,
];

/** Applies the current price list once (see DHI_CATALOG_VERSION). */
async function applyPriceList() {
  const applied = await Counter.findById("dhi-catalog-version").lean();
  if ((applied?.seq ?? 1) >= DHI_CATALOG_VERSION) return false;

  for (const p of DHI_PRODUCTS) {
    await Product.updateOne(
      { slug: p.slug },
      {
        $set: {
          name: p.name,
          category: p.category,
          price: p.price,
          pv: p.pv,
          summary: PRODUCT_INFO[p.slug]?.role ?? PLACEHOLDER,
          characteristics: characteristics(p),
          images: [productImagePath(p.slug)],
          status: "active",
        },
      }
    );
  }
  const current = DHI_PRODUCTS.map((p) => p.slug);
  await Product.updateMany(
    { slug: { $nin: current }, demo: { $ne: true }, status: "active", createdAt: { $lt: new Date(Date.UTC(2026, 0, 2)) } },
    { $set: { status: "draft" } }
  );
  await Counter.updateOne({ _id: "dhi-catalog-version" }, { $set: { seq: DHI_CATALOG_VERSION } }, { upsert: true });
  return true;
}

/** Adds any DHI category or product that is not in the database yet. */
export async function seedDhiCatalog() {
  for (const [i, [slug, name]] of DHI_CATEGORIES.entries()) {
    await Category.updateOne({ slug }, { $setOnInsert: { slug, name, order: i - 10, demo: false } }, { upsert: true });
  }
  for (const p of DHI_PRODUCTS) {
    await Product.updateOne(
      { slug: p.slug },
      {
        $setOnInsert: {
          slug: p.slug,
          name: p.name,
          category: p.category,
          summary: PRODUCT_INFO[p.slug]?.role ?? PLACEHOLDER,
          description: "",
          images: [productImagePath(p.slug)],
          price: p.price,
          stock: STOCK,
          pv: p.pv,
          affiliateBps: null,
          characteristics: characteristics(p),
          delivery: "Livraison à Lomé sous 48 h, autres villes sous 5 jours ouvrés.",
          warranty: "",
          returns: "Retour accepté sous 7 jours si le produit n'a pas été ouvert.",
          status: "active",
          demo: false,
          // Keeps the price-list order under "Nouveautés": n° 1 first.
          createdAt: new Date(Date.UTC(2026, 0, 1) + (100 - p.n) * 1000),
          updatedAt: new Date(),
        },
      },
      { upsert: true, timestamps: false }
    );
  }
  await applyPriceList();

  // New packshots: replace the drawn placeholder, never a photo the office uploaded.
  for (const p of DHI_PRODUCTS) {
    if (!p.photo) continue;
    await Product.updateOne(
      { slug: p.slug, images: [`/products/${p.slug}.svg`] },
      { $set: { images: [productImagePath(p.slug)] } }
    );
  }

  // Products loaded before descriptions existed: fill in the untouched placeholder only.
  for (const p of DHI_PRODUCTS) {
    const info = PRODUCT_INFO[p.slug];
    if (!info) continue;
    await Product.updateOne(
      { slug: p.slug, summary: PLACEHOLDER },
      { $set: { summary: info.role, characteristics: characteristics(p) } }
    );
  }
}
