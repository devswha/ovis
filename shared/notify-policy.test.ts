import { describe, expect, it } from "bun:test";
import { windowName, withWindowName } from "./notify-policy.ts";

describe("the window an alert names", () => {
  it("is the name herdr was given for it, and nothing while herdr only numbers it", () => {
    expect(windowName({ label: "ovis", number: 7 })).toBe("ovis");
    expect(windowName({ label: " ship travel ", number: 2 })).toBe("ship travel");
    expect(windowName({ label: "2", number: 2 })).toBeNull();
    expect(windowName({ label: "", number: 3 })).toBeNull();
    expect(windowName(null)).toBeNull();
  });

  it("goes after the pane's own name, once, and never stands in for it", () => {
    expect(withWindowName("distark_config", { label: "ovis", number: 7 })).toBe("distark_config · ovis");
    expect(withWindowName("ovis", { label: "ovis", number: 7 })).toBe("ovis");
    expect(withWindowName("distark_config", { label: "1", number: 1 })).toBe("distark_config");
    expect(withWindowName("distark_config", null)).toBe("distark_config");
  });
});
