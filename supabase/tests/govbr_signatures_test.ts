// deno test --no-config --node-modules-dir=none --no-lock --allow-env=ICP_BRASIL_ROOTS_DER_BASE64 supabase/tests/govbr_signatures_test.ts
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { Certificate } from "https://esm.sh/pkijs@3.3.3?target=es2022&deps=asn1js@3.0.6";
import {
  govIntermediate,
  govIssuer,
  govRoot,
} from "../functions/contract-signing/govbr.ts";
import {
  digest,
  signatureMethods,
  trustedRoots,
  verifyRevision,
} from "../functions/contract-signing/signatures.ts";

Deno.test("Cadeia pública do GOV.BR v1 e âncora de confiança", async () => {
  const [root, intermediate, issuer] = [govRoot, govIntermediate, govIssuer]
    .map((value) => Certificate.fromBER(Buffer.from(value, "base64")));
  assert.equal(
    digest(Buffer.from(govRoot, "base64")),
    "163bd003bc0df2beab88174b6d5b450b6e1dc973a64b2dc2a33218544f49ef4e",
  );
  assert.ok(await root.verify(root));
  assert.ok(await intermediate.verify(root));
  assert.ok(await issuer.verify(intermediate));
  assert.equal(await issuer.verify(root), false);
  for (const ca of [root, intermediate, issuer]) {
    assert.ok(
      ca.notBefore.value <= new Date() && ca.notAfter.value > new Date(),
    );
  }
});

Deno.test("GOV.BR sem configuração ICP-Brasil, versão antiga e PDFs sem assinatura", async () => {
  const key = "ICP_BRASIL_ROOTS_DER_BASE64";
  const saved = Deno.env.get(key);
  Deno.env.delete(key);
  try {
    assert.deepEqual(signatureMethods(true), { govbr: true, icp: false });
    assert.deepEqual(signatureMethods(false), { govbr: false, icp: false });
    assert.throws(() => trustedRoots(false));
    const roots = trustedRoots(true);
    assert.equal(roots.length, 1);
    assert.equal(
      digest(new Uint8Array(roots[0].toSchema(true).toBER(false))),
      digest(Buffer.from(govRoot, "base64")),
    );
    const pdf = (id: number) =>
      Buffer.from("%PDF-1.7\n" + id + "\n%%EOF").toString("base64");
    await assert.rejects(verifyRevision(pdf(1), pdf(1), true), /incremental/);
    await assert.rejects(verifyRevision(pdf(1), pdf(2), true), /divergente/);
  } finally {
    if (saved !== undefined) Deno.env.set(key, saved);
  }
});
