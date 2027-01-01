/*
 * 舞台ごとの見た目。言葉と背景をデータで持ち、描画層はこれを読むだけにする。
 * 通れる・通れないの判定はドメインの venue が持つ
 */
import { Data } from "effect";
import type { Stage } from "../domain/stage";
import type { Rect } from "../domain/venue";
import type { Point } from "./projection";

/** 舞台の催しに合わせた言葉 */
export interface Wording {
  /** 催しの名前 (進行表の見出し) */
  readonly show: string;
  readonly showing: string;
  /** 催しが終わって帰り始めたことの知らせ */
  readonly dismissed: string;
  /** 帰り着いた人数の見出し */
  readonly arrived: string;
  readonly pathBlocked: string;
}

export interface Labeled {
  readonly rect: Rect;
  readonly label: string;
}

export interface Water extends Labeled {
  /** 波線を引く高さ (rect の上端から) */
  readonly ripples: ReadonlyArray<number>;
}

export interface Road {
  readonly name: string;
  readonly x: number;
  readonly width: number;
  /** 帰り道の矢印の向き */
  readonly heading: "north" | "south";
}

/** 水や谷を渡る通路の名札と、帰り道の向き。床は floors が描く */
export interface Crossing {
  readonly name: string;
  readonly rect: Rect;
  readonly heading: "west" | "east";
}

/** 地面と、観客が集まる場所の色。季節を表す */
export interface Palette {
  readonly ground: string;
  readonly gathering: string;
}

/** 南北に通る道と、その間に並ぶ家 */
export interface Town {
  readonly rect: Rect;
  readonly roads: ReadonlyArray<Road>;
}

export type Spectacle = Data.TaggedEnum<{
  None: {};
  Fireworks: { readonly bursts: ReadonlyArray<Point> };
  Eclipse: { readonly sun: Point };
}>;
export const Spectacle = Data.taggedEnum<Spectacle>();

export interface Scenery {
  readonly palette: Palette;
  readonly waters: ReadonlyArray<Water>;
  /** 水の上の通れる床 */
  readonly floors: ReadonlyArray<Rect>;
  readonly crossings: ReadonlyArray<Crossing>;
  /** 段を描く場所。段は南北に並ぶ */
  readonly stairs: ReadonlyArray<Rect>;
  /** 通れない屋台 */
  readonly stalls: ReadonlyArray<Rect>;
  /** 観客が集まる場所 */
  readonly gatherings: ReadonlyArray<Labeled>;
  readonly towns: ReadonlyArray<Town>;
  /** 帰りの出口になる建物 */
  readonly gates: ReadonlyArray<Labeled>;
  /** 催しの最中だけ見える演出 */
  readonly spectacle: Spectacle;
}

export interface Look {
  readonly wording: Wording;
  readonly scenery: Scenery;
}

/** 遊べる舞台 1 つ分。ルールと見た目 */
export interface Scenario {
  readonly stage: Stage;
  readonly look: Look;
}

export interface House {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly height: number;
  readonly tone: number;
}

const HOUSE_WIDTH = 3.5;
const ROW_DEPTH = 2.9;
const SIDE_GAP = 0.2;

type Span = readonly [from: number, to: number];

/** 道に挟まれた区画。家を建てられない細い隙間は除く */
const spansOf = ({ rect, roads }: Town): ReadonlyArray<Span> => {
  const sorted = [...roads].sort((a, b) => a.x - b.x);
  const froms = [rect.x, ...sorted.map((road) => road.x + road.width)];
  const tos = [...sorted.map((road) => road.x), rect.x + rect.width];
  return froms.map((from, i): Span => [from, tos[i] as number]).filter(([from, to]) => to - from > SIDE_GAP * 2);
};

export const housesOf = (town: Town): ReadonlyArray<House> => {
  const rows = Math.floor(town.rect.height / ROW_DEPTH);
  return spansOf(town).flatMap(([from, to]) => {
    const count = Math.max(1, Math.round((to - from) / HOUSE_WIDTH));
    const width = (to - from) / count;
    return Array.from({ length: count * rows }, (_, i) => {
      const x = from + (i % count) * width;
      const y = town.rect.y + 0.3 + Math.floor(i / count) * ROW_DEPTH;
      return {
        x0: x + SIDE_GAP,
        x1: x + width - SIDE_GAP,
        y0: y,
        y1: y + 2.5,
        height: 1 + (i % 3) * 0.3,
        tone: i % 4,
      };
    });
  });
};
