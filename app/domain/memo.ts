/**
 * オブジェクトを鍵にした遅延メモ。f が純粋なら外からは区別できない。
 * 鍵が回収されれば結果も回収される
 */
export const memoByRef = <K extends object, V>(f: (key: K) => V): ((key: K) => V) => {
  const known = new WeakMap<K, { readonly value: V }>();
  return (key) => {
    const hit = known.get(key);
    // Stryker disable next-line ConditionalExpression: 等価。メモは速さのためだけ
    if (hit !== undefined) return hit.value;
    const value = f(key);
    known.set(key, { value });
    return value;
  };
};
