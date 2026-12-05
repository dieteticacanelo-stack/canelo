import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dataUriBytes, findOversizedImage, MAX_STORED_IMAGE_BYTES } from "./imageRefs.mjs";

const b64 = (bytes) => "data:image/jpeg;base64," + Buffer.alloc(bytes, 7).toString("base64");

describe("peso de fotos", () => {
  it("calcula los bytes reales de un data URI", () => {
    assert.equal(dataUriBytes(b64(1000)), 1000);
    assert.equal(dataUriBytes(b64(1001)), 1001);
    assert.equal(dataUriBytes("/images/x.svg"), 0);
  });
  it("deja pasar fotos livianas y frena las pesadas (también en sabores)", () => {
    assert.equal(findOversizedImage({ image: b64(80 * 1024) }), null);
    assert.equal(findOversizedImage({ image: "/api/img/x?h=1" }), null);
    const hit = findOversizedImage({ image: b64(10), variants: [{ label: "Limón", image: b64(MAX_STORED_IMAGE_BYTES + 1) }] });
    assert.equal(hit.label, "Limón");
  });
});
