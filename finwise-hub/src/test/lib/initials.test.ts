import { describe, expect, it } from "vitest";
import { getInitials } from "@/lib/initials";

describe("getInitials", () => {
  it.each([
    ["Maria Silva", "m@x.com", "MS"],
    ["  ana  maria  souza ", undefined, "AS"],
    ["Teste", "t@x.com", "TE"],
    [undefined, "joao.silva@x.com", "JO"],
    ["   ", "bia@x.com", "BI"],
    [undefined, undefined, "??"],
  ])("%j + %j -> %s", (name, email, expected) => {
    expect(getInitials(name, email)).toBe(expected);
  });
});
