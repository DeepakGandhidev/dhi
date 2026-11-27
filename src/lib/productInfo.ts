/**
 * Role and benefits of each DHI product, shown on /produits and the
 * marketplace product pages.
 *
 * Written from DHI's packaging where we have it (ingredients and stated
 * uses), in cautious "helps / supports" language: food supplements may not
 * claim to cure or treat a disease, even where a box says so. Products with
 * no packaging yet have no entry and show their name, content and PV only.
 * Check against DHI's product sheets; edit them here.
 */
export type ProductInfo = { role: string; benefits: [string, string, string] };

export const PRODUCT_INFO: Record<string, ProductInfo> = {
  cleaner: {
    role: "Pâte dentifrice naturelle à l’ail, la menthe, la propolis et le ganoderma.",
    benefits: ["Nettoie en douceur", "Aide à protéger les gencives", "Pour une haleine fraîche"],
  },
  "moving-coffee": {
    role: "Café sans caféine aux 52 ingrédients naturels, dont ganoderma et ginseng.",
    benefits: ["Pour une énergie naturelle et durable", "Soutient la concentration", "Accompagne le système immunitaire"],
  },
  "colon-cleaner": {
    role: "Formule de nettoyage et de confort du côlon.",
    benefits: ["Favorise un transit régulier", "Aide l’organisme à éliminer", "Procure une sensation de légèreté"],
  },
  "active-cellular": {
    role: "Formule de nutrition et de régénération cellulaire.",
    benefits: ["Soutient le renouvellement des cellules", "Apporte des antioxydants", "Contribue à la vitalité générale"],
  },
  vitality: {
    role: "Poudre de super-aliments : ganoderma, crinière de lion, spiruline, algue bleue AFA et algues marines.",
    benefits: ["Énergie et vitalité", "Soutient l’immunité", "Apporte protéines, minéraux et oligo-éléments"],
  },
  "vita-heart": {
    role: "Formule d’accompagnement du cœur et de la circulation.",
    benefits: ["Soutient la fonction cardiovasculaire", "Favorise une bonne circulation", "À associer à une hygiène de vie saine"],
  },
  "d-young": {
    role: "Beauté et jeunesse : vitamine C, collagène marin et acide hyaluronique.",
    benefits: ["Pour une peau plus ferme et éclatante", "Hydratation en profondeur", "Protection antioxydante"],
  },
  "eagle-eyes": {
    role: "Soutien et protection des yeux, aux extraits de myrtille et de souci.",
    benefits: ["Contribue à la santé des yeux", "Aide à protéger la rétine", "Réduit la sensation de fatigue oculaire"],
  },
  erecmax: {
    role: "Formule de vitalité masculine.",
    benefits: ["Soutient la vitalité et l’énergie", "Accompagne le bien-être masculin", "À associer à une hygiène de vie saine"],
  },
  hemato: {
    role: "Complément naturel de soutien du sang, pensé pour les personnes drépanocytaires.",
    benefits: ["Soutient la formation des globules rouges", "Aide à lutter contre la fatigue", "Favorise une bonne oxygénation du sang"],
  },
  "hemo-digesti": {
    role: "Formule de confort digestif et veineux.",
    benefits: ["Soutient le confort digestif", "Favorise un transit régulier", "Accompagne le confort veineux"],
  },
  palucure: {
    role: "Thé naturel à l’artemisia et au kinkeliba.",
    benefits: ["Renforce le système immunitaire", "Soulage les troubles digestifs", "Aide à détoxifier l’organisme"],
  },
  "anti-anemie": {
    role: "Poudre micro-moléculaire au fer bisglycinate, vitamines B9, B12 et C, et zinc.",
    benefits: ["Contribue au taux d’hémoglobine", "Aide à réduire la fatigue", "Soutient le système immunitaire"],
  },
  "the-ventre-reduit": {
    role: "Infusion minceur de plantes sélectionnées.",
    benefits: ["Aide à réduire les ballonnements", "Favorise la digestion et l’élimination", "Accompagne un ventre plus plat"],
  },
  "the-cholesterol": {
    role: "Infusion de plantes pour le cœur et le cholestérol.",
    benefits: ["Aide à maintenir un taux de cholestérol sain", "Favorise la santé cardiovasculaire", "Améliore la circulation sanguine"],
  },
  "active-life": {
    role: "Calcium, magnésium, zinc et vitamine D3.",
    benefits: ["Pour des os solides", "Contribue à l’énergie musculaire", "Soutient l’immunité"],
  },
  "kidneys-protect": {
    role: "Formule naturelle de soutien de la santé des reins.",
    benefits: ["Entretient les reins", "Aide l’élimination", "Tonifie les reins"],
  },
  "mind-plus": {
    role: "Poudre micro-moléculaire pour le cerveau et le système nerveux : crinière de lion, ganoderma, AFA.",
    benefits: ["Soutient la mémoire et la concentration", "Aide à réduire le stress", "Soutient le système nerveux"],
  },
  nasale: {
    role: "Dispersive oro pour le confort respiratoire.",
    benefits: ["Aide à mieux respirer", "Accompagne les voies respiratoires", "Formule naturelle"],
  },
  "base-forte": {
    role: "Dispersive oro pour le confort gastrique.",
    benefits: ["Aide à protéger la muqueuse gastrique", "Accompagne la cicatrisation", "Action antibactérienne"],
  },
  "cellule-beta": {
    role: "Dispersive oro pour l’équilibre de la glycémie.",
    benefits: ["Aide à réguler la glycémie", "Soutient le pancréas", "Améliore la sensibilité à l’insuline"],
  },
  "sino-rhinite": {
    role: "Solution nasale à inhaler, aux extraits de plantes, pour la sinusite et le rhume.",
    benefits: ["Aide à décongestionner le nez", "Réduit l’inflammation des sinus", "Facilite la respiration"],
  },
  fertiking: {
    role: "Formule de soutien de la fertilité masculine.",
    benefits: ["Accompagne la fertilité masculine", "Soutient la vitalité", "À associer à une hygiène de vie saine"],
  },
  fertiqueen: {
    role: "Formule de soutien de la fertilité féminine.",
    benefits: ["Accompagne la fertilité féminine", "Soutient l’équilibre hormonal", "À associer à une hygiène de vie saine"],
  },
  "prosta-easy": {
    role: "Formule de confort de la prostate.",
    benefits: ["Accompagne le confort urinaire", "Soutient la santé de la prostate", "À associer à une hygiène de vie saine"],
  },
};

export const PRODUCT_DISCLAIMER =
  "Compléments alimentaires : ils ne remplacent ni une alimentation variée et équilibrée, ni un traitement médical. Demandez conseil à un professionnel de santé en cas de maladie, de grossesse ou de traitement en cours.";
