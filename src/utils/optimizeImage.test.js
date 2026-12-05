import { describe, expect, it } from "vitest";
import { dataUrlBytes, describeOptimization, fitWithin, formatBytes } from "./optimizeImage";

describe("optimizeImage", () => {
  it("achica manteniendo la proporción", () => {
    expect(fitWithin(4000, 3000, 900)).toEqual({ width: 900, height: 675 });
    expect(fitWithin(3000, 4000, 900)).toEqual({ width: 675, height: 900 });
    expect(fitWithin(500, 400, 900)).toEqual({ width: 500, height: 400 });
  });
  it("mide el peso de un data URL", () => {
    expect(dataUrlBytes("data:image/png;base64,AAAA")).toBe(3);
    expect(dataUrlBytes("data:image/png;base64,AAA=")).toBe(2);
  });
  it("arma el mensaje", () => {
    expect(formatBytes(4.2 * 1024 * 1024)).toBe("4,2 MB");
    expect(describeOptimization({ optimized: true, originalBytes: 4404019, bytes: 69632 })).toBe(
      "Foto optimizada: 4,2 MB → 68 KB."
    );
  });
});
