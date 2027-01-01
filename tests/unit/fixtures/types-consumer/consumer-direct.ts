import type { AntigravityStatusLineInput } from "./hook-types-dir/hook-types.ts";
import statuslineStdinFixture from "./statusline-stdin.json" with {
  type: "json",
};

export const validatedDirectFixture: AntigravityStatusLineInput =
  statuslineStdinFixture satisfies AntigravityStatusLineInput;
