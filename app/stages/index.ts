import type { Stage } from "../domain/stage";
import { fireworks } from "./fireworks";

/** 遊ぶ順。花火大会の次は specs/stage-campaign.yaml で未決 */
export const stages: readonly [Stage, ...ReadonlyArray<Stage>] = [fireworks];
