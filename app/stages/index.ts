import type { Catalog } from "../view/game";
import { eclipseScenario } from "./eclipse";
import { fireworksScenario } from "./fireworks";

/** 遊ぶ順 */
export const catalog: Catalog = [fireworksScenario, eclipseScenario];
