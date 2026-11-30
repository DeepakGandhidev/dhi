import mongoose, { Schema, models, model } from "mongoose";
import type { StockistLevelId } from "../plan";

/* ---- Stockist accounts ---------------------------------------------------- */

/**
 * One stockist account per member. `cycleStart` marks the last capital
 * renewal: destocking is measured from there against the renewal threshold.
 */
export interface StockistDoc {
  member: string;
  level: StockistLevelId;
  /** FCFA invested for the current cycle. */
  capital: number;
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
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    cycleStart: { type: Date, required: true },
    renewals: { type: Number, default: 0 },
    createdBy: { type: String, default: "admin" },
  },
  { timestamps: true }
);

export const Stockist =
  (models.Stockist as mongoose.Model<StockistDoc>) || model<StockistDoc>("Stockist", StockistSchema);

/**
 * Stock movements, append-only. "delivery": DHI hands products to the
 * stockist (recorded by the office). "destock": the stockist records products
 * that left their stock; it earns the level's bonus once the office confirms it.
 */
export type StockistLine = { slug: string; name: string; qty: number; unitPrice: number };

export interface StockMovementDoc {
  member: string;
  kind: "delivery" | "destock";
  lines: StockistLine[];
  /** Sum of qty × unitPrice, in FCFA. */
  value: number;
  note?: string;
  /** For destocking: pending until the office confirms it, or rejected. */
  status: "recorded" | "pending" | "confirmed" | "rejected";
  bonusId?: string | null;
  createdBy: string;
  createdAt: Date;
}

const LineSchema = new Schema<StockistLine>(
  {
    slug: { type: String, required: true },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    unitPrice: { type: Number, required: true, min: 0, validate: Number.isInteger },
  },
  { _id: false }
);

const StockMovementSchema = new Schema<StockMovementDoc>(
  {
    member: { type: String, required: true },
    kind: { type: String, enum: ["delivery", "destock"], required: true },
    lines: { type: [LineSchema], required: true },
    value: { type: Number, required: true, min: 0, validate: Number.isInteger },
    note: { type: String, maxlength: 300 },
    status: { type: String, enum: ["recorded", "pending", "confirmed", "rejected"], required: true },
    bonusId: { type: String, default: null },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
StockMovementSchema.index({ member: 1, createdAt: -1 });
StockMovementSchema.index({ kind: 1, status: 1, createdAt: -1 });

export const StockMovement =
  (models.StockMovement as mongoose.Model<StockMovementDoc>) ||
  model<StockMovementDoc>("StockMovement", StockMovementSchema);
