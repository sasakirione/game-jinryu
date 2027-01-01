// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { intervalOf, PACES, paceLabel, TICK_MS } from "./pace";

const pace = Schema.Literals(PACES);
const ticksIn = (ms: number, of: (typeof PACES)[number]): number =>
  Option.match(intervalOf(of), { onNone: () => 0, onSome: (interval) => ms / interval });

describe("pace", () => {
  it("time-control-pause: 一時停止では時間を進める間隔が無い", () => {
    expect(intervalOf("paused")).toEqual(Option.none());
  });

  it("time-control-default-speed: 等速は 1 刻が 0.1 秒", () => {
    expect(TICK_MS).toBe(100);
    expect(intervalOf("normal")).toEqual(Option.some(TICK_MS));
  });

  it("time-control-fast-forward: 2 倍速と 4 倍速は同じ時間で 2 倍と 4 倍進む", () => {
    expect(ticksIn(1000, "double")).toBe(2 * ticksIn(1000, "normal"));
    expect(ticksIn(1000, "quadruple")).toBe(4 * ticksIn(1000, "normal"));
  });

  it("time-control-default-speed: 一時停止、等速、2 倍速、4 倍速の順に並び、名前が分かる", () => {
    expect(PACES.map(paceLabel)).toEqual(["一時停止", "等速", "2倍速", "4倍速"]);
  });

  it.prop("並びの後ろの速さほど、同じ時間で多く進む", { a: pace, b: pace }, ({ a, b }) => {
    expect(Math.sign(ticksIn(1000, a) - ticksIn(1000, b))).toBe(Math.sign(PACES.indexOf(a) - PACES.indexOf(b)));
  });
});
