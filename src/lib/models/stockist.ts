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
  /** Catalogue price per unit, for the volume moved. */
  unitPrice: number;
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
  /** Catalogue value of the products handed over, in FCFA. */
  value: number;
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
    unitPrice: { type: Number, default: 0, min: 0 },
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
    value: { type: Number, default: 0, min: 0 },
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

/* ---- Allocations ------------------------------------------------------- */

/**
 * Products DHI allocates to a stockist against their capital, recorded by the
 * office. The stockist's stock is what was allocated minus what they handed
 * over to members.
 */
export type AllocationLine = { slug: string; name: string; qty: number; unitPrice: number };

export interface StockAllocationDoc {
  _id: mongoose.Types.ObjectId;
  member: string;
  lines: AllocationLine[];
  value: number;
  note?: string;
  createdBy: string;
  createdAt: Date;
}

const StockAllocationSchema = new Schema<StockAllocationDoc>(
  {
    member: { type: String, required: true, index: true },
    lines: {
      type: [
        new Schema<AllocationLine>(
          {
            slug: { type: String, required: true },
            name: { type: String, required: true },
            qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
            unitPrice: { type: Number, required: true, min: 0 },
          },
          { _id: false }
        ),
      ],
      required: true,
    },
    value: { type: Number, required: true, min: 0 },
    note: { type: String, maxlength: 300 },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const StockAllocation =
  (models.StockAllocation as mongoose.Model<StockAllocationDoc>) ||
  model<StockAllocationDoc>("StockAllocation", StockAllocationSchema);
