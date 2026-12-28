import assert from "node:assert/strict";
import test from "node:test";
import {
  diffOpenApi,
  exportChangesCsv,
  generatePrMarkdown,
  loadHistory,
  resolveSchema,
  saveHistory,
} from "../engine.js";
import { PRESETS } from "../presets.js";

test("payments preset catches breaking changes, version mismatch, and recommends MAJOR", () => {
  const pay = PRESETS.find((p) => p.id === "payments-v3");
  const res = diffOpenApi(pay.base, pay.head);
  assert.equal(res.semverBump, "MAJOR");
  assert.equal(res.versionMismatch, true);
  assert.ok(res.counts.breaking >= 5, `expected >=5 breaking, got ${res.counts.breaking}`);
  assert.ok(res.changes.some((c) => c.rule === "endpoint_removed" && c.route === "/legacy/wire-transfers"));
  assert.ok(res.changes.some((c) => c.rule === "request_type_changed" && c.path === "req.body.amount"));
  assert.ok(res.changes.some((c) => c.rule === "security_scope_changed"));
  assert.ok(res.changes.some((c) => c.rule === "endpoint_deprecated" && c.route === "/refunds"));
});

test("billing webhooks preset produces zero breaking changes and MINOR recommendation", () => {
  const wh = PRESETS.find((p) => p.id === "billing-webhooks");
  const res = diffOpenApi(wh.base, wh.head);
  assert.equal(res.counts.breaking, 0);
  assert.equal(res.semverBump, "MINOR");
  assert.ok(res.counts.warning >= 1);
  assert.ok(res.counts.additive >= 2);
});

test("oauth2 preset flags parameter move, maxLength tightening, and security regression", () => {
  const oauth = PRESETS.find((p) => p.id === "oauth2-identity");
  const res = diffOpenApi(oauth.base, oauth.head);
  assert.ok(res.changes.some((c) => c.rule === "parameter_location_changed"));
  assert.ok(res.changes.some((c) => c.rule === "constraint_max_length_tightened"));
  assert.ok(res.changes.some((c) => c.rule === "security_relaxed"));
  assert.ok(res.changes.some((c) => c.rule === "response_status_removed"));
});

test("FHIR preset resolves nested $ref schemas and catches circular refs safely", () => {
  const fhir = PRESETS.find((p) => p.id === "fhir-consent");
  const res = diffOpenApi(fhir.base, fhir.head);
  assert.ok(res.changes.some((c) => c.rule === "response_property_removed" && c.path === "res.200.body.grantor.id"));

  const cyclic = {
    components: {
      schemas: {
        Node: { type: "object", properties: { next: { $ref: "#/components/schemas/Node" } } },
      },
    },
  };
  const resolved = resolveSchema(cyclic, { $ref: "#/components/schemas/Node" }, new Set(["#/components/schemas/Node"]));
  assert.equal(resolved["x-circular-ref"], "#/components/schemas/Node");
});

test("PR Markdown generator and formula-safe CSV export neutralize spreadsheet formulas", () => {
  const base = { openapi: "3.0.3", info: { title: "=CMD()", version: "1.0.0" }, paths: { "/x": { get: { responses: { "200": {} } } } } };
  const head = { openapi: "3.0.3", info: { title: "=CMD()", version: "1.0.0" }, paths: {} };
  const res = diffOpenApi(base, head);
  const md = generatePrMarkdown(res);
  assert.match(md, /MAJOR/);
  assert.match(md, /Version Gate Warning/);
  const csv = exportChangesCsv({
    ...res,
    changes: [{ ...res.changes[0], impact: "=HYPERLINK(\"http://evil\")" }],
  });
  assert.match(csv, /"'=HYPERLINK/);
});

test("identical contracts yield PATCH bump and zero blast score", () => {
  const doc = { openapi: "3.0.3", info: { title: "Ping", version: "1.2.3" }, paths: { "/ping": { get: { responses: { "200": {} } } } } };
  const res = diffOpenApi(doc, doc);
  assert.equal(res.counts.total, 0);
  assert.equal(res.semverBump, "PATCH");
  assert.equal(res.suggestedVersion, "1.2.4");
  assert.equal(res.blastScore, 0);
});

test("history persistence recovers cleanly from corrupt JSON", () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveHistory(storage, [{ id: "h1", title: "Test" }]);
  assert.equal(loadHistory(storage).length, 1);
  storage.setItem("diffhearth_history_v1", "{bad");
  assert.deepEqual(loadHistory(storage), []);
});
