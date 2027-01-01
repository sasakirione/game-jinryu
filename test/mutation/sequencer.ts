import { BaseSequencer, type TestSpecification } from "vitest/node";
import { killOrder } from "./order";

/**
 * Vitest の既定は、並列で早く終わるように重いファイルから回す。
 * Stryker は 1 本ずつ回して最初の失敗で打ち切るので、逆に軽いほうから回す
 */
export class KillFirstSequencer extends BaseSequencer {
  override async sort(files: Array<TestSpecification>): Promise<Array<TestSpecification>> {
    // related には、Stryker が変異させたファイルを入れてくる
    const order = killOrder(this.ctx.config.related ?? [])(files.map((file) => file.moduleId));
    const rank = new Map(order.map((file, index) => [file, index]));
    return files.toSorted((a, b) => (rank.get(a.moduleId) ?? 0) - (rank.get(b.moduleId) ?? 0));
  }
}
