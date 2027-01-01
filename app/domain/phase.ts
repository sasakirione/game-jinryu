/* 混み方の相。層流 → 止まっては進む波 → 乱流の順に移る (HELBING07) */
import { occupiedBy, type Person } from "./crowd";
import { type Cell, type Grid, xOf, yOf } from "./grid";
import { pressureOf, type Velocity } from "./hazard";

export type Phase = "free" | "wave" | "turbulent";

export interface Thresholds {
  /** この人数から流れが途切れる */
  readonly onsetDensity: number;
  /** 密度 × 速度の分散がこの値に達すると乱流 */
  readonly turbulence: number;
}

export const phaseOf = ({ onsetDensity, turbulence }: Thresholds, density: number, pressure: number): Phase => {
  if (density < onsetDensity) return "free";
  return density * pressure >= turbulence ? "turbulent" : "wave";
};

export interface Wave {
  /** 止まる波が 1 歩ぶん後ろへ伝わる刻数 */
  readonly delay: number;
  /** 進んで止まる 1 回ぶんの刻数 (偶数) */
  readonly period: number;
}

/** 目的地まで distance 歩の場所が、波の止まる番にあるか */
export const halted = ({ delay, period }: Wave, tick: number, distance: number): boolean => {
  const phase = (tick - distance * delay) % period;
  return (phase + period) % period >= period / 2;
};

/**
 * 出発セルの座標を、占めているセルごとに集める。同じセルを占める人は行き先が同じなので、
 * この分散は速度 (行き先 - 出発) の分散に一致する
 */
export const velocitiesByCell = (grid: Grid, people: ReadonlyArray<Person>): ReadonlyMap<Cell, Velocity[]> => {
  const byCell = new Map<Cell, Velocity[]>();
  for (const person of people) {
    const cell = occupiedBy(person);
    const velocity: Velocity = [xOf(grid, person.at), yOf(grid, person.at)];
    const known = byCell.get(cell);
    if (known) known.push(velocity);
    else byCell.set(cell, [velocity]);
  }
  return byCell;
};

/** 占めているセルごとの相 */
export const phasesBy = (grid: Grid, thresholds: Thresholds, people: ReadonlyArray<Person>): ReadonlyMap<Cell, Phase> =>
  new Map(
    [...velocitiesByCell(grid, people)].map(([cell, velocities]) => [
      cell,
      phaseOf(thresholds, velocities.length, pressureOf(velocities)),
    ]),
  );
