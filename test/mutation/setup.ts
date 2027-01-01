// Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { Arbitrary } from "effect";

// 反例が 1 つ出れば変異は死んでいる。小さい反例を探すために重いシミュレーションを繰り返さない
Arbitrary.configureGlobal({ check: { maxShrinks: 0 } });
