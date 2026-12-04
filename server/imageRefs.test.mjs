import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodeDataUri, parseImageRef, resolveInputImageRefs, toImageRef, withImageRefs } from "./imageRefs.mjs";

const PNG = "data:image/png;base64," + Buffer.from("hola").toString("base64");

describe("referencias de fotos", () => {
  it("cambia las fotos embebidas por una dirección corta", () => {
    const p = withImageRefs({ id: "mix power", image: PNG, variants: [{ id: "a b", image: PNG }, { id: "c", image: "" }] });
    assert.match(p.image, /^\/api\/img\/mix%20power\?h=[0-9a-f]{12}$/);
    assert.match(p.variants[0].image, /^\/api\/img\/mix%20power\/v\/a%20b\?h=/);
    assert.equal(p.variants[1].image, "");
    assert.equal(toImageRef("x", "/images/products/mani.svg"), "/images/products/mani.svg");
  });

  it("la dirección cambia si cambia la foto", () => {
    assert.notEqual(toImageRef("x", PNG), toImageRef("x", PNG + "A"));
  });

  it("lee la dirección", () => {
    assert.deepEqual(parseImageRef("/api/img/mix%20power/v/a%20b?h=1"), { productId: "mix power", variantId: "a b" });
    assert.equal(parseImageRef("/images/x.svg"), null);
  });

  it("decodifica la foto", () => {
    const d = decodeDataUri(PNG);
    assert.equal(d.mime, "image/png");
    assert.equal(d.buffer.toString(), "hola");
  });

  it("al guardar, vuelve a poner la foto guardada", async () => {
    const fakeSql = async () => [{ id: "p1", image: PNG, variants: [{ id: "v1", image: PNG + "V" }] }];
    const out = await resolveInputImageRefs(fakeSql, {
      image: "/api/img/p1?h=abc",
      variants: [{ id: "v1", image: "/api/img/p1/v/v1?h=abc" }, { id: "v2", image: "data:image/png;base64,QQ==" }],
    });
    assert.equal(out.image, PNG);
    assert.equal(out.variants[0].image, PNG + "V");
    assert.equal(out.variants[1].image, "data:image/png;base64,QQ==");
  });
});
