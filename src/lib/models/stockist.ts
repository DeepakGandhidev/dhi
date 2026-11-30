import mongoose, { Schema, models, model } from "mongoose";
import type { StockistLevelId } from "../plan";

/* ---- Stockist accounts ---------------------------------------------------- */

/**
 * One stockist account per member: their Stockist Centre. `cycleStart` marks
 * the last capital renewal; commissions are measured from there against the
 * renewal threshold.
 */
export interface StockistDoc {
  member: string;
  level: StockistLevelId;
  /** FCFA invested for the current cycle. */
  capital: number;
  /** Name of the Stockist Centre, shown to members and on every collection. */
  center: string;
  city: string;
  status: "active" | "suspended";
  cycleStart: Date;
  renewals: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const StockistSchema = new Schema<StockistDoc>(
  {
    member: { type: String, required: true, unique: true },
    level: { type: String, enum: ["team", "city", "region", "country", "subregion"], required: true },
    capital: { type: Number, required: true, min: 0, validate: Number.isInteger },
    center: { type: String, required: true, trim: true, maxlength: 80 },
    city: { type: String, default: "", trim: true, maxlength: 60 },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    cycleStart: { type: Date, required: true },
    renewals: { type: Number, default: 0 },
    createdBy: { type: String, default: "admin" },
  },
  { timestamps: true }
);

export const Stockist =
  (models.Stockist as mongoose.Model<StockistDoc>) || model<StockistDoc>("Stockist", StockistSchema);

/* ---- Collections ------------------------------------------------------- */

/**
 * Products a member collected at a Stockist Centre, append-only. Each line
 * points at the paid order it comes out of, so every unit is traceable from
 * purchase to hand-over: member, centre, quantity, date and time.
 */
export type CollectionLine = {
  order: string;
  orderNumber: string;
  slug: string;
  name: string;
  qty: number;
  pv: number;
};

export interface CollectionDoc {
  _id: mongoose.Types.ObjectId;
  /** The stockist's member code. */
  stockist: string;
  center: string;
  /** The member who collected. */
  member: string;
  memberName: string;
  lines: CollectionLine[];
  pv: number;
  /** Stockist commission on this collection, in FCFA. */
  commission: number;
  rateBps: number;
  bonusId?: string | null;
  createdBy: string;
  createdAt: Date;
}

const CollectionLineSchema = new Schema<CollectionLine>(
  {
    order: { type: String, required: true },
    orderNumber: { type: String, required: true },
    slug: { type: String, required: true },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    pv: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const CollectionSchema = new Schema<CollectionDoc>(
  {
    stockist: { type: String, required: true },
    center: { type: String, required: true },
    member: { type: String, required: true },
    memberName: { type: String, default: "" },
    lines: { type: [CollectionLineSchema], required: true },
    pv: { type: Number, required: true, min: 0 },
    commission: { type: Number, required: true, min: 0, validate: Number.isInteger },
    rateBps: { type: Number, required: true },
    bonusId: { type: String, default: null },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
CollectionSchema.index({ stockist: 1, createdAt: -1 });
CollectionSchema.index({ member: 1, createdAt: -1 });

export const Collection =
  (models.Collection as mongoose.Model<CollectionDoc>) ||
  model<CollectionDoc>("Collection", CollectionSchema);
