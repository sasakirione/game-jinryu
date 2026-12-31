import { createContext } from "react-router";

export interface CloudflareContext {
  readonly env: Env;
  readonly ctx: ExecutionContext;
}

/** loader / action から `context.get(cloudflareContext)` で参照する */
export const cloudflareContext = createContext<CloudflareContext>();
