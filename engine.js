/**
 * DiffHearth — Semantic OpenAPI 3.x Contract Diff Engine (ES2022, Zero Dependencies)
 * Shared between browser UI (app.js) and automated Node unit tests (tests/engine.test.mjs).
 */

export const HISTORY_KEY = "diffhearth_history_v1";
export const HTTP_METHODS = Object.freeze(["get", "post", "put", "patch", "delete", "head", "options"]);

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getByPointer(doc, ref) {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return null;
  const parts = ref
    .slice(2)
    .split("/")
    .map((p) => p.replaceAll("~1", "/").replaceAll("~0", "~"));
  let cur = doc;
  for (const part of parts) {
    if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, part)) {
      cur = cur[part];
    } else {
      return null;
    }
  }
  return cur;
}

/**
 * Safely resolve local `#/...` JSON pointers with cycle protection.
 */
export function resolveSchema(doc, schema, visited = new Set()) {
  if (!schema || typeof schema !== "object") return schema || null;
  if (typeof schema.$ref === "string") {
    const ref = schema.$ref;
    if (visited.has(ref)) {
      return { type: "object", "x-circular-ref": ref };
    }
    const target = getByPointer(doc, ref);
    if (!target) return { ...schema, "x-unresolved-ref": ref };
    const nextVisited = new Set(visited);
    nextVisited.add(ref);
    const resolved = resolveSchema(doc, target, nextVisited);
    const { $ref, ...rest } = schema;
    return { ...resolved, ...rest, "x-resolved-from": ref };
  }
  return schema;
}

function schemaTypeLabel(schema) {
  if (!schema || typeof schema !== "object") return "any";
  if (Array.isArray(schema.type)) return schema.type.join("|");
  if (schema.type === "array") {
    const itemType = schema.items ? schemaTypeLabel(schema.items) : "any";
    return `array<${itemType}>`;
  }
  if (schema.type && schema.format) return `${schema.type}(${schema.format})`;
  if (schema.type) return schema.type;
  if (schema.properties) return "object";
  if (schema.enum) return "enum";
  return "any";
}

function normalizeSecuritySet(secArray) {
  if (!Array.isArray(secArray) || secArray.length === 0) return new Set(["none"]);
  const out = new Set();
  for (const req of secArray) {
    if (!req || typeof req !== "object" || Object.keys(req).length === 0) {
      out.add("none");
      continue;
    }
    for (const [scheme, scopes] of Object.entries(req)) {
      const scopeList = Array.isArray(scopes) ? [...scopes].sort().join(",") : "";
      out.add(scopeList ? `${scheme}[${scopeList}]` : scheme);
    }
  }
  return out;
}

function parseSemver(version) {
  const m = String(version || "0.0.0").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return [0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function suggestNextVersion(baseVersion, bump) {
  const [maj, min, pat] = parseSemver(baseVersion);
  if (bump === "MAJOR") return `${maj + 1}.0.0`;
  if (bump === "MINOR") return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

function extractConsumers(baseDoc, headDoc, pathKey, opBase, opHead) {
  const fromOp = [
    ...(Array.isArray(opBase?.["x-consumers"]) ? opBase["x-consumers"] : []),
    ...(Array.isArray(opHead?.["x-consumers"]) ? opHead["x-consumers"] : []),
  ];
  if (fromOp.length > 0) return [...new Set(fromOp)];
  const globalConsumers = [
    ...(Array.isArray(baseDoc?.["x-consumers"]) ? baseDoc["x-consumers"] : []),
    ...(Array.isArray(headDoc?.["x-consumers"]) ? headDoc["x-consumers"] : []),
  ];
  if (globalConsumers.length > 0) return [...new Set(globalConsumers.slice(0, 3))];
  if (pathKey.includes("webhook")) return ["partner-webhooks"];
  if (pathKey.includes("auth") || pathKey.includes("token")) return ["mobile-ios", "web-app", "sdk-node"];
  return ["web-app", "sdk-node"];
}

function compareSchemaProperties({
  changes,
  baseDoc,
  headDoc,
  baseRaw,
  headRaw,
  route,
  method,
  consumers,
  direction, // "request" | "response"
  jsonPath,
  depth = 0,
  visited = new Set(),
}) {
  if (depth > 8) return;
  const b = resolveSchema(baseDoc, baseRaw, visited);
  const h = resolveSchema(headDoc, headRaw, visited);
  if (!b || !h) return;

  const pairKey = `${direction}:${jsonPath}`;
  if (visited.has(pairKey)) return;
  const nextVisited = new Set(visited);
  nextVisited.add(pairKey);

  const bType = schemaTypeLabel(b);
  const hType = schemaTypeLabel(h);
  if (bType !== hType && bType !== "any" && hType !== "any") {
    changes.push({
      severity: "breaking",
      rule: `${direction}_type_changed`,
      title: `${direction === "request" ? "Request" : "Response"} type changed`,
      route,
      method,
      path: jsonPath,
      before: bType,
      after: hType,
      consumers,
      impact: `Existing clients expecting \`${bType}\` at \`${jsonPath}\` will fail deserialization or validation.`,
      guidance: `Keep the existing field typed as \`${bType}\` or introduce a new versioned field name (e.g., \`_v2\`).`,
    });
    return;
  }

  // Nullable tightened
  if (Boolean(b.nullable) === true && Boolean(h.nullable) !== true) {
    changes.push({
      severity: "breaking",
      rule: `${direction}_nullable_removed`,
      title: "Field no longer accepts null",
      route,
      method,
      path: jsonPath,
      before: "nullable: true",
      after: "nullable: false",
      consumers,
      impact: direction === "request" ? "Clients sending explicit null payloads will receive HTTP 400/422." : "Consumers handling null checks should remain safe, though contract narrowed.",
      guidance: "Restore `nullable: true` or migrate clients to omit/default the value before enforcing non-null.",
    });
  }

  // Enum checks
  if (Array.isArray(b.enum) || Array.isArray(h.enum)) {
    const bSet = new Set((b.enum || []).map(String));
    const hSet = new Set((h.enum || []).map(String));
    for (const val of bSet) {
      if (!hSet.has(val) && hSet.size > 0) {
        changes.push({
          severity: "breaking",
          rule: `${direction}_enum_removed`,
          title: `Enum value removed: ${val}`,
          route,
          method,
          path: jsonPath,
          before: val,
          after: "(removed)",
          consumers,
          impact: `Clients sending or matching enum value \`${val}\` will break immediately.`,
          guidance: `Keep \`${val}\` as a deprecated alias during the transition window before removing it in a major release.`,
        });
      }
    }
    for (const val of hSet) {
      if (!bSet.has(val) && bSet.size > 0) {
        changes.push({
          severity: direction === "response" ? "warning" : "additive",
          rule: `${direction}_enum_added`,
          title: `Enum value added: ${val}`,
          route,
          method,
          path: jsonPath,
          before: "(absent)",
          after: val,
          consumers,
          impact:
            direction === "response"
              ? `Strict typed SDKs with exhaustive switches may throw when encountering \`${val}\`.`
              : `New valid request input \`${val}\` is backwards-compatible.`,
          guidance:
            direction === "response"
              ? "Verify mobile and typed SDK decoders include an unknown/fallback branch before rollout."
              : "Document the new enum option in API changelog notes.",
        });
      }
    }
  }

  // Constraint checks
  if (typeof b.maxLength === "number" && typeof h.maxLength === "number" && h.maxLength < b.maxLength && direction === "request") {
    changes.push({
      severity: "breaking",
      rule: "constraint_max_length_tightened",
      title: "maxLength constraint tightened",
      route,
      method,
      path: jsonPath,
      before: String(b.maxLength),
      after: String(h.maxLength),
      consumers,
      impact: `Payloads longer than ${h.maxLength} chars previously accepted will now be rejected.`,
      guidance: `Keep maxLength >= ${b.maxLength} or ship a deprecation window with server-side length telemetry.`,
    });
  }
  if (typeof b.minimum === "number" && typeof h.minimum === "number" && h.minimum > b.minimum && direction === "request") {
    changes.push({
      severity: "breaking",
      rule: "constraint_minimum_raised",
      title: "minimum numeric bound raised",
      route,
      method,
      path: jsonPath,
      before: String(b.minimum),
      after: String(h.minimum),
      consumers,
      impact: `Values between ${b.minimum} and ${h.minimum} will now trigger validation errors.`,
      guidance: `Avoid tightening minimum bounds inside a minor version; document migration thresholds.`,
    });
  }
  if (b.pattern && h.pattern && b.pattern !== h.pattern && direction === "request") {
    changes.push({
      severity: "breaking",
      rule: "constraint_pattern_changed",
      title: "Regex validation pattern changed",
      route,
      method,
      path: jsonPath,
      before: String(b.pattern),
      after: String(h.pattern),
      consumers,
      impact: "Previously valid string formats may fail the updated regex check.",
      guidance: "Verify new regex is a strict superset of the previous pattern via test fixtures.",
    });
  }

  // Deprecation checks
  if (!b.deprecated && h.deprecated) {
    changes.push({
      severity: "warning",
      rule: "schema_field_deprecated",
      title: "Field marked deprecated",
      route,
      method,
      path: jsonPath,
      before: "active",
      after: "deprecated: true",
      consumers,
      impact: "Consumers still reading or sending this field should plan migration before sunset.",
      guidance: "Add a `Sunset` header and link the replacement field in description docs.",
    });
  }

  // Array items recursion
  if (b.type === "array" && h.type === "array" && b.items && h.items) {
    compareSchemaProperties({
      changes,
      baseDoc,
      headDoc,
      baseRaw: b.items,
      headRaw: h.items,
      route,
      method,
      consumers,
      direction,
      jsonPath: `${jsonPath}[]`,
      depth: depth + 1,
      visited: nextVisited,
    });
  }

  // Object properties recursion
  const bProps = b.properties || {};
  const hProps = h.properties || {};
  const bReq = new Set(Array.isArray(b.required) ? b.required : []);
  const hReq = new Set(Array.isArray(h.required) ? h.required : []);
  const allKeys = [...new Set([...Object.keys(bProps), ...Object.keys(hProps)])];

  for (const key of allKeys) {
    const childPath = `${jsonPath}.${key}`;
    const hasB = Object.prototype.hasOwnProperty.call(bProps, key);
    const hasH = Object.prototype.hasOwnProperty.call(hProps, key);

    if (hasB && !hasH) {
      changes.push({
        severity: "breaking",
        rule: `${direction}_property_removed`,
        title: `${direction === "request" ? "Request" : "Response"} property removed: ${key}`,
        route,
        method,
        path: childPath,
        before: schemaTypeLabel(resolveSchema(baseDoc, bProps[key], nextVisited)),
        after: "(removed)",
        consumers,
        impact:
          direction === "response"
            ? `Clients reading \`${childPath}\` will receive \`undefined\` and may crash.`
            : `Clients sending \`${childPath}\` may fail strict \`additionalProperties: false\` checks.`,
        guidance: `Restore \`${key}\` as deprecated for one release cycle or bump to a new major path.`,
      });
    } else if (!hasB && hasH) {
      const isReq = hReq.has(key);
      if (direction === "request" && isReq) {
        changes.push({
          severity: "breaking",
          rule: "request_required_property_added",
          title: `Required request property added: ${key}`,
          route,
          method,
          path: childPath,
          before: "(absent)",
          after: `${schemaTypeLabel(resolveSchema(headDoc, hProps[key], nextVisited))} (required)`,
          consumers,
          impact: "Existing callers omit this field and will immediately fail validation.",
          guidance: "Make the new property optional with a safe server-side default instead.",
        });
      } else {
        changes.push({
          severity: "additive",
          rule: `${direction}_property_added`,
          title: `${isReq ? "Required" : "Optional"} ${direction} field added: ${key}`,
          route,
          method,
          path: childPath,
          before: "(absent)",
          after: schemaTypeLabel(resolveSchema(headDoc, hProps[key], nextVisited)),
          consumers,
          impact: "Backwards-compatible addition for tolerant readers.",
          guidance: "Publish field description and example value in API reference.",
        });
      }
    } else {
      // Property exists in both — check required transition
      if (direction === "request" && !bReq.has(key) && hReq.has(key)) {
        changes.push({
          severity: "breaking",
          rule: "request_property_made_required",
          title: `Request field made required: ${key}`,
          route,
          method,
          path: childPath,
          before: "optional",
          after: "required",
          consumers,
          impact: "Callers that omit this optional field will immediately break.",
          guidance: "Keep optional and emit a deprecation warning header for callers omitting the field.",
        });
      } else if (direction === "response" && bReq.has(key) && !hReq.has(key)) {
        changes.push({
          severity: "warning",
          rule: "response_property_made_optional",
          title: `Guaranteed response field now optional: ${key}`,
          route,
          method,
          path: childPath,
          before: "required",
          after: "optional",
          consumers,
          impact: "Strictly typed clients expecting this field to always be present may hit null-ref bugs.",
          guidance: "Confirm all consumers treat this field as nullable/optional before shipping.",
        });
      }
      compareSchemaProperties({
        changes,
        baseDoc,
        headDoc,
        baseRaw: bProps[key],
        headRaw: hProps[key],
        route,
        method,
        consumers,
        direction,
        jsonPath: childPath,
        depth: depth + 1,
        visited: nextVisited,
      });
    }
  }
}

export function diffOpenApi(baseDoc, headDoc) {
  if (!baseDoc || typeof baseDoc !== "object" || !headDoc || typeof headDoc !== "object") {
    throw new Error("Both Base and Head contracts must be valid OpenAPI JSON objects.");
  }

  const changes = [];
  const basePaths = baseDoc.paths && typeof baseDoc.paths === "object" ? baseDoc.paths : {};
  const headPaths = headDoc.paths && typeof headDoc.paths === "object" ? headDoc.paths : {};
  const allRoutes = [...new Set([...Object.keys(basePaths), ...Object.keys(headPaths)])].sort();
  const globalConsumers = new Set();

  // Server URL changes
  const bServers = (baseDoc.servers || []).map((s) => s.url).filter(Boolean);
  const hServers = (headDoc.servers || []).map((s) => s.url).filter(Boolean);
  if (bServers.length > 0 && hServers.length > 0 && bServers[0] !== hServers[0]) {
    changes.push({
      severity: "warning",
      rule: "server_base_url_changed",
      title: "Primary server base URL changed",
      route: "*",
      method: "SERVER",
      path: "servers[0].url",
      before: bServers[0],
      after: hServers[0],
      consumers: [...(baseDoc["x-consumers"] || ["sdk-node", "web-app"])],
      impact: "Hardcoded SDK origins may route to a deprecated host or fail TLS pinning.",
      guidance: "Keep the previous origin aliased with HTTP 308/Sunset header until migration completes.",
    });
  }

  let endpointCount = 0;

  for (const route of allRoutes) {
    const bItem = basePaths[route];
    const hItem = headPaths[route];

    if (bItem && !hItem) {
      for (const method of HTTP_METHODS) {
        if (!bItem[method]) continue;
        const consumers = extractConsumers(baseDoc, headDoc, route, bItem[method], null);
        consumers.forEach((c) => globalConsumers.add(c));
        changes.push({
          severity: "breaking",
          rule: "endpoint_removed",
          title: "Endpoint path removed",
          route,
          method: method.toUpperCase(),
          path: `paths.${route}.${method}`,
          before: `${method.toUpperCase()} ${route}`,
          after: "(removed)",
          consumers,
          impact: "Every client calling this route will immediately receive HTTP 404.",
          guidance: "Serve a redirect or keep a deprecated read-only shim until traffic drops to zero.",
        });
      }
      continue;
    }

    if (!bItem && hItem) {
      for (const method of HTTP_METHODS) {
        if (!hItem[method]) continue;
        endpointCount += 1;
        const consumers = extractConsumers(baseDoc, headDoc, route, null, hItem[method]);
        consumers.forEach((c) => globalConsumers.add(c));
        changes.push({
          severity: "additive",
          rule: "endpoint_added",
          title: "New endpoint added",
          route,
          method: method.toUpperCase(),
          path: `paths.${route}.${method}`,
          before: "(absent)",
          after: `${method.toUpperCase()} ${route}`,
          consumers,
          impact: "Purely additive route; existing integrations are unaffected.",
          guidance: "Publish usage examples and rate limits in developer documentation.",
        });
      }
      continue;
    }

    const methods = [...new Set([...Object.keys(bItem), ...Object.keys(hItem)])].filter((m) =>
      HTTP_METHODS.includes(m.toLowerCase())
    );
    for (const m of methods) {
      const opB = bItem[m];
      const opH = hItem[m];
      const method = m.toUpperCase();
      if (opH) endpointCount += 1;
      const consumers = extractConsumers(baseDoc, headDoc, route, opB, opH);
      consumers.forEach((c) => globalConsumers.add(c));

      if (opB && !opH) {
        changes.push({
          severity: "breaking",
          rule: "method_removed",
          title: `HTTP method ${method} removed`,
          route,
          method,
          path: `paths.${route}.${m}`,
          before: method,
          after: "(removed)",
          consumers,
          impact: `Requests using \`${method} ${route}\` will return HTTP 405 Method Not Allowed.`,
          guidance: "Maintain handler compatibility or deprecate with a Sunset date header.",
        });
        continue;
      }
      if (!opB && opH) {
        changes.push({
          severity: "additive",
          rule: "method_added",
          title: `HTTP method ${method} added`,
          route,
          method,
          path: `paths.${route}.${m}`,
          before: "(absent)",
          after: method,
          consumers,
          impact: "Safe new operation on existing resource path.",
          guidance: "Verify RBAC scopes cover the new HTTP verb.",
        });
        continue;
      }

      // Deprecation flag
      if (!opB.deprecated && opH.deprecated) {
        changes.push({
          severity: "warning",
          rule: "endpoint_deprecated",
          title: "Operation marked deprecated",
          route,
          method,
          path: `paths.${route}.${m}.deprecated`,
          before: "false",
          after: "true",
          consumers,
          impact: "Signal to downstream teams that this endpoint will sunset in a future major version.",
          guidance: "Include `Deprecation` and `Sunset` HTTP response headers.",
        });
      }

      // Security requirement comparison
      const bSec = normalizeSecuritySet(opB.security ?? baseDoc.security);
      const hSec = normalizeSecuritySet(opH.security ?? headDoc.security);
      if (bSec.has("none") && !hSec.has("none")) {
        changes.push({
          severity: "breaking",
          rule: "security_tightened",
          title: "Authentication now required",
          route,
          method,
          path: `paths.${route}.${m}.security`,
          before: "public (none)",
          after: [...hSec].join(" | "),
          consumers,
          impact: "Unauthenticated clients will start receiving HTTP 401 Unauthorized.",
          guidance: "Roll out API key/OAuth issuance and notify integrators prior to enforcement.",
        });
      } else if (!bSec.has("none") && hSec.has("none")) {
        changes.push({
          severity: "warning",
          rule: "security_relaxed",
          title: "Security regression: auth removed",
          route,
          method,
          path: `paths.${route}.${m}.security`,
          before: [...bSec].join(" | "),
          after: "public (none)",
          consumers,
          impact: "Endpoint became publicly accessible — high security review priority.",
          guidance: "Confirm public exposure is intentional or restore required auth scheme.",
        });
      } else if ([...hSec].some((s) => !bSec.has(s)) && bSec.size > 0) {
        changes.push({
          severity: "breaking",
          rule: "security_scope_changed",
          title: "Security scheme or scopes tightened",
          route,
          method,
          path: `paths.${route}.${m}.security`,
          before: [...bSec].join(" | "),
          after: [...hSec].join(" | "),
          consumers,
          impact: "Tokens minted without the new scope will receive HTTP 403 Forbidden.",
          guidance: "Accept legacy scopes alongside new scopes during the migration period.",
        });
      }

      // Parameter diff
      const bParams = new Map();
      for (const raw of opB.parameters || []) {
        const p = resolveSchema(baseDoc, raw);
        if (p && p.name) bParams.set(p.name, p);
      }
      const hParams = new Map();
      for (const raw of opH.parameters || []) {
        const p = resolveSchema(headDoc, raw);
        if (p && p.name) hParams.set(p.name, p);
      }

      for (const name of new Set([...bParams.keys(), ...hParams.keys()])) {
        const pb = bParams.get(name);
        const ph = hParams.get(name);
        const pPath = `params.${name}`;
        if (pb && !ph) {
          changes.push({
            severity: "breaking",
            rule: "parameter_removed",
            title: `Parameter removed: ${name}`,
            route,
            method,
            path: pPath,
            before: `${pb.in}:${schemaTypeLabel(pb.schema)}`,
            after: "(removed)",
            consumers,
            impact: "Callers passing this parameter may see altered filtering or HTTP 400.",
            guidance: "Retain as optional no-op with deprecation notice during transition.",
          });
        } else if (!pb && ph) {
          changes.push({
            severity: ph.required ? "breaking" : "additive",
            rule: ph.required ? "required_parameter_added" : "optional_parameter_added",
            title: `${ph.required ? "Required" : "Optional"} parameter added: ${name}`,
            route,
            method,
            path: pPath,
            before: "(absent)",
            after: `${ph.in}:${schemaTypeLabel(ph.schema)}${ph.required ? " (required)" : ""}`,
            consumers,
            impact: ph.required
              ? "Existing calls omit this parameter and will fail validation."
              : "Safe optional query/header parameter.",
            guidance: ph.required ? "Default server-side and set `required: false`." : "Document defaults.",
          });
        } else {
          if (pb.in !== ph.in) {
            changes.push({
              severity: "breaking",
              rule: "parameter_location_changed",
              title: `Parameter moved: ${pb.in} → ${ph.in}`,
              route,
              method,
              path: pPath,
              before: `in: ${pb.in}`,
              after: `in: ${ph.in}`,
              consumers,
              impact: `Clients pass \`${name}\` in \`${pb.in}\`; moving to \`${ph.in}\` breaks every request.`,
              guidance: `Read from both \`${pb.in}\` and \`${ph.in}\` temporarily before dropping the old location.`,
            });
          }
          if (!pb.required && ph.required) {
            changes.push({
              severity: "breaking",
              rule: "parameter_made_required",
              title: `Parameter made required: ${name}`,
              route,
              method,
              path: pPath,
              before: "optional",
              after: "required",
              consumers,
              impact: "Requests omitting this parameter will fail.",
              guidance: "Keep optional until telemetry confirms 100% adoption.",
            });
          }
          compareSchemaProperties({
            changes,
            baseDoc,
            headDoc,
            baseRaw: pb.schema,
            headRaw: ph.schema,
            route,
            method,
            consumers,
            direction: "request",
            jsonPath: pPath,
          });
        }
      }

      // Request body diff (application/json)
      const bBody = opB.requestBody?.content?.["application/json"]?.schema;
      const hBody = opH.requestBody?.content?.["application/json"]?.schema;
      if (bBody && hBody) {
        compareSchemaProperties({
          changes,
          baseDoc,
          headDoc,
          baseRaw: bBody,
          headRaw: hBody,
          route,
          method,
          consumers,
          direction: "request",
          jsonPath: "req.body",
        });
      } else if (!bBody && hBody && opH.requestBody?.required) {
        changes.push({
          severity: "breaking",
          rule: "request_body_added_required",
          title: "Required JSON request body added",
          route,
          method,
          path: "req.body",
          before: "(none)",
          after: schemaTypeLabel(resolveSchema(headDoc, hBody)),
          consumers,
          impact: "Existing bodyless requests will be rejected with HTTP 400/415.",
          guidance: "Make requestBody optional during backwards-compatible rollout.",
        });
      }

      // Response codes & body schemas
      const bRes = opB.responses || {};
      const hRes = opH.responses || {};
      for (const code of new Set([...Object.keys(bRes), ...Object.keys(hRes)])) {
        if (bRes[code] && !hRes[code]) {
          changes.push({
            severity: "breaking",
            rule: "response_status_removed",
            title: `HTTP ${code} response removed`,
            route,
            method,
            path: `res.${code}`,
            before: `HTTP ${code}`,
            after: "(removed)",
            consumers,
            impact: `Client status handlers expecting HTTP ${code} will hit unexpected branches.`,
            guidance: `Keep emitting HTTP ${code} or coordinate coordinated SDK update.`,
          });
        } else if (!bRes[code] && hRes[code]) {
          changes.push({
            severity: "additive",
            rule: "response_status_added",
            title: `HTTP ${code} response documented`,
            route,
            method,
            path: `res.${code}`,
            before: "(absent)",
            after: `HTTP ${code}`,
            consumers,
            impact: "Documents an additional HTTP response status.",
            guidance: "Ensure client error/retry logic handles this status appropriately.",
          });
        } else {
          const bResSchema = bRes[code]?.content?.["application/json"]?.schema;
          const hResSchema = hRes[code]?.content?.["application/json"]?.schema;
          if (bResSchema && hResSchema) {
            compareSchemaProperties({
              changes,
              baseDoc,
              headDoc,
              baseRaw: bResSchema,
              headRaw: hResSchema,
              route,
              method,
              consumers,
              direction: "response",
              jsonPath: `res.${code}.body`,
            });
          }
        }
      }
    }
  }

  // Assign stable IDs & severity sorting
  const rank = { breaking: 0, warning: 1, additive: 2 };
  changes.sort((a, b) => rank[a.severity] - rank[b.severity] || a.route.localeCompare(b.route) || a.path.localeCompare(b.path));
  changes.forEach((c, idx) => {
    c.id = `CHG-${String(idx + 1).padStart(3, "0")}`;
  });

  const breakingCount = changes.filter((c) => c.severity === "breaking").length;
  const warningCount = changes.filter((c) => c.severity === "warning").length;
  const additiveCount = changes.filter((c) => c.severity === "additive").length;

  const semverBump = breakingCount > 0 ? "MAJOR" : warningCount > 0 || additiveCount > 0 ? "MINOR" : "PATCH";
  const baseVersion = baseDoc.info?.version || "1.0.0";
  const headVersion = headDoc.info?.version || baseVersion;
  const suggestedVersion = suggestNextVersion(baseVersion, semverBump);

  // Consumer blast-radius matrix
  const consumerStats = {};
  for (const cName of globalConsumers) {
    consumerStats[cName] = { consumer: cName, breaking: 0, warning: 0, additive: 0, score: 0, routes: new Set() };
  }
  for (const ch of changes) {
    for (const cName of ch.consumers || []) {
      if (!consumerStats[cName]) {
        consumerStats[cName] = { consumer: cName, breaking: 0, warning: 0, additive: 0, score: 0, routes: new Set() };
      }
      consumerStats[cName][ch.severity] += 1;
      consumerStats[cName].routes.add(ch.route);
    }
  }
  const blastMatrix = Object.values(consumerStats)
    .map((entry) => ({
      consumer: entry.consumer,
      breaking: entry.breaking,
      warning: entry.warning,
      additive: entry.additive,
      routeCount: entry.routes.size,
      score: Math.min(100, entry.breaking * 24 + entry.warning * 8 + entry.additive * 2),
    }))
    .sort((a, b) => b.score - a.score || a.consumer.localeCompare(b.consumer));

  const blastScore = Math.min(100, breakingCount * 16 + warningCount * 5 + Math.min(12, additiveCount * 2));

  return {
    title: headDoc.info?.title || baseDoc.info?.title || "API Contract",
    baseVersion,
    headVersion,
    suggestedVersion,
    semverBump,
    versionMismatch: breakingCount > 0 && parseSemver(headVersion)[0] <= parseSemver(baseVersion)[0],
    endpointCount,
    counts: {
      total: changes.length,
      breaking: breakingCount,
      warning: warningCount,
      additive: additiveCount,
    },
    blastScore,
    blastMatrix,
    changes,
    routes: allRoutes,
    generatedAt: new Date().toISOString(),
  };
}

export function generatePrMarkdown(result) {
  const lines = [
    `## API Contract Diff — ${result.title} (\`v${result.baseVersion}\` → \`v${result.headVersion}\`)`,
    "",
    `- **Recommended SemVer Bump**: \`${result.semverBump}\` (suggested \`v${result.suggestedVersion}\`)`,
    `- **Summary**: **${result.counts.breaking}** breaking · **${result.counts.warning}** warnings · **${result.counts.additive}** additive`,
    `- **Consumer Blast-Radius Score**: \`${result.blastScore}/100\``,
    "",
  ];
  if (result.versionMismatch) {
    lines.push(
      `> **Version Gate Warning**: Breaking contract changes were detected, but declared version \`v${result.headVersion}\` did not bump the major digit from \`v${result.baseVersion}\`.`,
      ""
    );
  }
  lines.push("| ID | Severity | Method | Route | Path | Change |", "| :--- | :--- | :--- | :--- | :--- | :--- |");
  for (const ch of result.changes) {
    lines.push(`| \`${ch.id}\` | **${ch.severity.toUpperCase()}** | \`${ch.method}\` | \`${ch.route}\` | \`${ch.path}\` | ${ch.title} |`);
  }
  return lines.join("\n") + "\n";
}

function csvSafeCell(value) {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function exportChangesCsv(result) {
  const header = ["ID", "Severity", "Rule", "Method", "Route", "Path", "Before", "After", "Consumers", "Impact"];
  const rows = result.changes.map((c) => [
    c.id,
    c.severity,
    c.rule,
    c.method,
    c.route,
    c.path,
    c.before,
    c.after,
    (c.consumers || []).join(" | "),
    c.impact,
  ]);
  return [header, ...rows].map((r) => r.map(csvSafeCell).join(",")).join("\n") + "\n";
}

export function loadHistory(storage) {
  try {
    const raw = storage?.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(storage, items) {
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 20)));
    return true;
  } catch {
    return false;
  }
}
