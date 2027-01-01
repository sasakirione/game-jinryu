// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { isUnlocked, newCampaign, recordClear } from "../domain/campaign";
import { occupiedBy } from "../domain/crowd";
import { advanceUntil } from "../domain/fixtures";
import { cellAt, xOf } from "../domain/grid";
import { UNREACHABLE } from "../domain/navigation";
import { routesFor } from "../domain/routes";
import { Command, Intervention, type Session, start } from "../domain/session";
import { emptyLayout } from "../domain/stage";
import { paceFactor } from "../domain/terrain";
import { cellsIn } from "../domain/venue";
import { deck, eclipse, gorge, stairs } from "./eclipse";
import { guarded, orders } from "./eclipse.playout";
import { catalog } from "./index";
import { ok, playOut } from "./playout";

const { venue, dismissalTick } = eclipse;
const onDeck = new Set(venue.passages.find((p) => p.id === "bridge")?.cells);

const runTo = (session: Session, tick: number): Session =>
  advanceUntil(
    session,
    (s) => s._tag !== "Running" || s.sim.tick >= tick,
    (s) => ok(s, Command.Tick()),
  );

const peopleOf = (session: Session) => (session._tag === "Planning" ? [] : session.sim.people);

describe("日食の舞台", () => {
  it("stage-eclipse-after-fireworks: 花火大会をクリアすると遊べる", () => {
    const campaign = newCampaign(catalog.map(({ stage }) => stage.id));
    expect(isUnlocked(campaign, "eclipse")).toBe(false);
    expect(isUnlocked(recordClear(campaign, "fireworks", 0), "eclipse")).toBe(true);
  });

  it("stage-eclipse-narrow-stairs: 西のバス乗り場と東の丘を渓谷が隔て、橋の先は半分の幅の階段", () => {
    expect(venue.exits.every((cell) => xOf(venue.grid, cell) < gorge.x)).toBe(true);
    expect(venue.viewing.every((cell) => xOf(venue.grid, cell) >= gorge.x + gorge.width)).toBe(true);
    expect(deck.height).toBe(2 * stairs.width);
    expect(stairs.height).toBeGreaterThan(stairs.width);
  });

  it("stage-eclipse-narrow-stairs: 渡る道は橋と谷道だけで、行きも帰りもどこからでも橋が近道", () => {
    const routes = (restricted: ReadonlyArray<string>) => routesFor(eclipse, emptyLayout, new Set(restricted));
    const lengths = (restricted: ReadonlyArray<string>) => {
      const { toExit, toViewing } = routes(restricted);
      return [...venue.viewing.map((cell) => toExit[cell]), ...venue.entries.map((cell) => toViewing[cell])];
    };
    expect(lengths(["bridge", "trail"]).every((length) => length === UNREACHABLE)).toBe(true);
    expect(lengths(["trail"])).toEqual(lengths([]));
  });

  it("stage-eclipse-stairs-terrain: 階段は橋の側が高く、丘から帰る人は上るので遅い", () => {
    expect([...venue.terrain.keys()]).toEqual(cellsIn(venue.grid, stairs));
    const top = cellAt(venue.grid, stairs.x, stairs.y);
    const below = cellAt(venue.grid, stairs.x, stairs.y + 1);
    expect(venue.terrain.get(top)).toEqual({ steepness: "stairs", up: "north" });
    // 帰りは北へ上り、行きは南へ下る
    expect(paceFactor(venue.grid, venue.terrain, below, top)).toBe(0.47);
    expect(paceFactor(venue.grid, venue.terrain, top, below)).toBe(0.54);
  });

  it("stage-eclipse-latecomers: 日食の後、橋の上で帰る人と来る人がすれ違う", () => {
    const session = runTo(ok(start(eclipse), Command.Open()), dismissalTick + 200);
    const crossing = peopleOf(session).filter((p) => onDeck.has(occupiedBy(p)));
    expect(new Set(crossing.map((p) => p.bound))).toEqual(new Set([true, false]));
  });

  it("stage-eclipse-detour: 橋を規制すると、橋へ新しく入る人はなく谷道を使う", () => {
    const restrict = Command.Intervene({ intervention: Intervention.Restrict({ passage: "bridge" }) });
    const closed = ok(ok(start(eclipse), Command.Open()), restrict);
    const later = runTo(closed, dismissalTick + 60);
    // 警備員がいないので、規制を越える人は出る (pedestrian-behavior-imitate-breach)
    const lawful = peopleOf(later).filter((p) => !p.condition.breaching);
    const where = lawful.map(occupiedBy);
    expect(where.some((cell) => onDeck.has(cell))).toBe(false);
    expect(where.some((cell) => venue.passages[1]?.cells.has(cell))).toBe(true);
  });

  it("stage-eclipse-accident: 何も置かずに開場すると事故になる", { timeout: 30_000 }, () => {
    expect(playOut(start(eclipse))).toMatchObject({ outcome: { _tag: "Accident" } });
  });

  it("stage-eclipse-clear: 入場を止めて要所に警備員を置けばクリアできる", { timeout: 30_000 }, () => {
    expect(playOut(guarded, orders)).toMatchObject({ outcome: { _tag: "Clear" } });
  });

  it("stage-eclipse-fictional: 実在の地名や事故を思わせる言葉がない", () => {
    const scenario = catalog.find(({ stage }) => stage.id === "eclipse");
    const text = JSON.stringify([scenario?.stage.name, scenario?.look, venue.passages.map((p) => p.name)]);
    expect(text).toContain("バス乗り場");
    expect(text).not.toMatch(/明石|朝霧|大蔵|神戸|歩道橋|花火|夏まつり|駅/);
  });
});
