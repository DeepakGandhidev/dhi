import { BinaryVolume, Member, type Leg, type MemberDoc } from "../models";

/**
 * The genealogy view: a window of the placement tree, a few levels deep,
 * starting at any member the viewer may see (themselves or their downline).
 * Each position carries its own left/right head count and cumulative PV, and
 * empty positions are returned too, so they can be offered for registration.
 */

export const GENEALOGY_LEVELS = 3; // levels shown below the top card: 1 + 2 + 4 + 8

export type GenealogyMember = {
  memberCode: string;
  fullName: string;
  packageId: string;
  status: string;
  sponsorCode: string | null;
  createdAt: string;
  left: number;
  right: number;
  pvLeft: number;
  pvRight: number;
};

/** One position in the window: a member, or an empty slot under `parent`. */
export type GenealogySlot =
  | { kind: "member"; member: GenealogyMember; children: GenealogySlot[] }
  | { kind: "empty"; parent: string; position: Leg }
  | { kind: "none" };

export type Genealogy = {
  root: GenealogySlot & { kind: "member" };
  /** The member above the top card, when the viewer may go up. */
  up: string | null;
  /** Bottom of the outermost left / right line below the top card. */
  bottomLeft: string | null;
  bottomRight: string | null;
  isViewer: boolean;
};

type Row = Pick<MemberDoc, "memberCode" | "fullName" | "packageId" | "status" | "sponsorCode" | "createdAt" | "depth" | "placementParent" | "position">;

const FIELDS = "memberCode fullName packageId status sponsorCode createdAt depth placementParent position lineage";

/** Is `code` the viewer or somewhere in the viewer's downline? */
async function visible(viewerCode: string, code: string) {
  if (code === viewerCode) return true;
  return Boolean(await Member.exists({ memberCode: code, "lineage.m": viewerCode }));
}

/** Follow one side down from `code` until the line ends. */
async function bottomOf(code: string, side: Leg) {
  let current = code;
  for (let i = 0; i < 500; i++) {
    const next = await Member.findOne({ placementParent: current, position: side })
      .select("memberCode")
      .lean<{ memberCode: string }>();
    if (!next) break;
    current = next.memberCode;
  }
  return current === code ? null : current;
}

export async function getGenealogy(viewerCode: string, rootCode: string): Promise<Genealogy | null> {
  if (!(await visible(viewerCode, rootCode))) return null;
  const root = await Member.findOne({ memberCode: rootCode }).select(FIELDS).lean<Row>();
  if (!root) return null;

  const below = await Member.find({ "lineage.m": rootCode, depth: { $lte: root.depth + GENEALOGY_LEVELS } })
    .select(FIELDS)
    .lean<Row[]>();
  const all = [root, ...below];
  const codes = all.map((m) => m.memberCode);

  // Head count on each leg of every member in the window, in one pass.
  const counts = await Member.aggregate<{ _id: { m: string; leg: Leg }; n: number }>([
    { $match: { "lineage.m": { $in: codes } } },
    { $unwind: "$lineage" },
    { $match: { "lineage.m": { $in: codes } } },
    { $group: { _id: { m: "$lineage.m", leg: "$lineage.leg" }, n: { $sum: 1 } } },
  ]);
  const volumes = await BinaryVolume.find({ member: { $in: codes } })
    .select("member totalLeft totalRight")
    .lean<{ member: string; totalLeft: number; totalRight: number }[]>();

  const count = (m: string, leg: Leg) => counts.find((c) => c._id.m === m && c._id.leg === leg)?.n ?? 0;
  const vol = new Map(volumes.map((v) => [v.member, v]));
  const childOf = new Map<string, Row>();
  for (const m of below) childOf.set(`${m.placementParent}:${m.position}`, m);

  const describe = (m: Row): GenealogyMember => ({
    memberCode: m.memberCode,
    fullName: m.fullName,
    packageId: m.packageId,
    status: m.status,
    sponsorCode: m.sponsorCode ?? null,
    createdAt: new Date(m.createdAt).toISOString(),
    left: count(m.memberCode, "left"),
    right: count(m.memberCode, "right"),
    pvLeft: vol.get(m.memberCode)?.totalLeft ?? 0,
    pvRight: vol.get(m.memberCode)?.totalRight ?? 0,
  });

  const build = (m: Row, level: number): GenealogySlot & { kind: "member" } => ({
    kind: "member",
    member: describe(m),
    children:
      level >= GENEALOGY_LEVELS
        ? []
        : (["left", "right"] as const).map((side): GenealogySlot => {
            const c = childOf.get(`${m.memberCode}:${side}`);
            return c ? build(c, level + 1) : { kind: "empty", parent: m.memberCode, position: side };
          }),
  });

  const [bottomLeft, bottomRight] = await Promise.all([bottomOf(rootCode, "left"), bottomOf(rootCode, "right")]);
  return {
    root: build(root, 0),
    up: rootCode !== viewerCode && root.placementParent ? root.placementParent : null,
    bottomLeft,
    bottomRight,
    isViewer: rootCode === viewerCode,
  };
}

/** Members of the viewer's downline whose code or name matches. */
export async function searchDownline(viewerCode: string, query: string) {
  const q = query.trim();
  if (q.length < 2) return [];
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  return Member.find({ "lineage.m": viewerCode, $or: [{ memberCode: re }, { fullName: re }] })
    .select("memberCode fullName packageId status")
    .sort({ depth: 1 })
    .limit(10)
    .lean<{ memberCode: string; fullName: string; packageId: string; status: string }[]>();
}
