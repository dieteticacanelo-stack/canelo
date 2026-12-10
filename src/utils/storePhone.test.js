import { describe, expect, it } from "vitest";
import { normalizeArPhone } from "./storePhone";

describe("normalizeArPhone", () => {
  it("arma el número de WhatsApp argentino", () => {
    expect(normalizeArPhone("3547 123456")).toBe("5493547123456");
    expect(normalizeArPhone("03547 15 123456")).toBe("5493547123456");
    expect(normalizeArPhone("+54 9 351 555-1234")).toBe("5493515551234");
    expect(normalizeArPhone("54 351 5551234")).toBe("5493515551234");
  });
  it("rechaza números incompletos", () => {
    expect(normalizeArPhone("549351")).toBe("");
    expect(normalizeArPhone("")).toBe("");
  });
});
