/**
 * DiffHearth — Realistic OpenAPI 3.x Contract Evolution Presets
 */
export const PRESETS = [
  {
    id: "payments-v3",
    label: "Payments Core API (v2.4 → v3.0)",
    shortLabel: "Payments API",
    base: {
      openapi: "3.0.3",
      info: { title: "Payments Core API", version: "2.4.0" },
      servers: [{ url: "https://api.example.com/v2" }],
      "x-consumers": ["checkout-web", "mobile-ios", "partner-billing", "sdk-node"],
      paths: {
        "/charges": {
          post: {
            "x-consumers": ["checkout-web", "mobile-ios", "sdk-node"],
            security: [{ apiKey: [] }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ChargeRequest" },
                },
              },
            },
            responses: {
              "201": {
                description: "Created",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/ChargeResponse" },
                  },
                },
              },
              "402": { description: "Card declined" },
            },
          },
        },
        "/refunds": {
          post: {
            "x-consumers": ["partner-billing", "sdk-node"],
            security: [{ apiKey: [] }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["charge_id"],
                    properties: {
                      charge_id: { type: "string" },
                      reason: { type: "string", enum: ["duplicate", "fraudulent", "requested_by_customer"] },
                    },
                  },
                },
              },
            },
            responses: { "200": { description: "Refunded" } },
          },
        },
        "/legacy/wire-transfers": {
          get: {
            "x-consumers": ["partner-billing"],
            responses: { "200": { description: "OK" } },
          },
        },
      },
      components: {
        schemas: {
          ChargeRequest: {
            type: "object",
            required: ["amount", "currency", "charge_token"],
            properties: {
              amount: { type: "number", minimum: 0.5 },
              currency: { type: "string", enum: ["USD", "EUR", "GBP", "WIRE_SEPA"] },
              charge_token: { type: "string", maxLength: 128 },
              customer_ref: { type: "string", nullable: true },
            },
          },
          ChargeResponse: {
            type: "object",
            required: ["id", "status", "settlement_eta"],
            properties: {
              id: { type: "string" },
              status: { type: "string", enum: ["authorized", "captured", "failed"] },
              settlement_eta: { type: "string" },
              legacy_fee_note: { type: "string" },
            },
          },
        },
      },
    },
    head: {
      openapi: "3.0.3",
      info: { title: "Payments Core API", version: "2.5.0" },
      servers: [{ url: "https://api.example.com/v3" }],
      "x-consumers": ["checkout-web", "mobile-ios", "partner-billing", "sdk-node"],
      paths: {
        "/charges": {
          post: {
            "x-consumers": ["checkout-web", "mobile-ios", "sdk-node"],
            security: [{ oauth2: ["payments:write"] }],
            parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string" } }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ChargeRequest" },
                },
              },
            },
            responses: {
              "201": {
                description: "Created",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/ChargeResponse" },
                  },
                },
              },
              "402": { description: "Card declined" },
              "409": { description: "Idempotency conflict" },
            },
          },
        },
        "/refunds": {
          post: {
            deprecated: true,
            "x-consumers": ["partner-billing", "sdk-node"],
            security: [{ apiKey: [] }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["charge_id"],
                    properties: {
                      charge_id: { type: "string" },
                      reason: { type: "string", enum: ["duplicate", "fraudulent", "requested_by_customer"] },
                    },
                  },
                },
              },
            },
            responses: { "200": { description: "Refunded" } },
          },
        },
        "/payment-intents": {
          post: {
            "x-consumers": ["checkout-web", "mobile-ios"],
            security: [{ oauth2: ["payments:write"] }],
            responses: { "201": { description: "Intent created" } },
          },
        },
      },
      components: {
        schemas: {
          ChargeRequest: {
            type: "object",
            required: ["amount", "currency", "payment_method_id"],
            properties: {
              amount: { type: "integer", minimum: 50 },
              currency: { type: "string", enum: ["USD", "EUR", "GBP"] },
              payment_method_id: { type: "string", maxLength: 64 },
              customer_ref: { type: "string", nullable: false },
            },
          },
          ChargeResponse: {
            type: "object",
            required: ["id", "status"],
            properties: {
              id: { type: "string" },
              status: { type: "string", enum: ["authorized", "captured", "requires_action", "failed"] },
              settlement_eta: { type: "string" },
              risk_score: { type: "number" },
            },
          },
        },
      },
    },
  },
  {
    id: "billing-webhooks",
    label: "Cloud Billing Webhooks (v1.8 → v1.9)",
    shortLabel: "Billing Webhooks",
    base: {
      openapi: "3.1.0",
      info: { title: "Cloud Billing Webhooks", version: "1.8.0" },
      "x-consumers": ["partner-webhooks", "finance-etl", "crm-sync"],
      paths: {
        "/events": {
          get: {
            "x-consumers": ["partner-webhooks", "finance-etl"],
            parameters: [{ name: "limit", in: "query", required: false, schema: { type: "integer" } }],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        legacy_plan_id: { type: "string" },
                        cursor: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    head: {
      openapi: "3.1.0",
      info: { title: "Cloud Billing Webhooks", version: "1.9.0" },
      "x-consumers": ["partner-webhooks", "finance-etl", "crm-sync"],
      paths: {
        "/events": {
          get: {
            "x-consumers": ["partner-webhooks", "finance-etl"],
            parameters: [
              { name: "limit", in: "query", required: false, schema: { type: "integer" } },
              { name: "event_type", in: "query", required: false, schema: { type: "string" } },
            ],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        legacy_plan_id: { type: "string", deprecated: true },
                        plan_code: { type: "string" },
                        cursor: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        "/events/replay": {
          post: {
            "x-consumers": ["partner-webhooks", "crm-sync"],
            responses: { "202": { description: "Queued" } },
          },
        },
      },
    },
  },
  {
    id: "oauth2-identity",
    label: "Identity OAuth2 Service (v3.1 → v4.0)",
    shortLabel: "OAuth2 Service",
    base: {
      openapi: "3.0.3",
      info: { title: "Identity OAuth2 Service", version: "3.1.0" },
      "x-consumers": ["mobile-ios", "mobile-android", "web-app", "admin-console"],
      paths: {
        "/oauth/token": {
          post: {
            "x-consumers": ["mobile-ios", "mobile-android", "web-app"],
            parameters: [{ name: "tenant_id", in: "query", required: false, schema: { type: "string", maxLength: 64 } }],
            responses: { "200": { description: "Token" }, "202": { description: "MFA pending" } },
          },
        },
        "/oauth/introspect": {
          post: {
            "x-consumers": ["admin-console", "web-app"],
            security: [{ bearerAuth: [] }],
            responses: { "200": { description: "Active" } },
          },
        },
      },
    },
    head: {
      openapi: "3.0.3",
      info: { title: "Identity OAuth2 Service", version: "4.0.0" },
      "x-consumers": ["mobile-ios", "mobile-android", "web-app", "admin-console"],
      paths: {
        "/oauth/token": {
          post: {
            "x-consumers": ["mobile-ios", "mobile-android", "web-app"],
            parameters: [
              { name: "tenant_id", in: "header", required: true, schema: { type: "string", maxLength: 32 } },
              { name: "pkce_verifier", in: "query", required: true, schema: { type: "string" } },
            ],
            responses: { "200": { description: "Token" } },
          },
        },
        "/oauth/introspect": {
          post: {
            "x-consumers": ["admin-console", "web-app"],
            security: [],
            responses: { "200": { description: "Active" } },
          },
        },
      },
    },
  },
  {
    id: "fhir-consent",
    label: "FHIR Consent API (v1.2 → v1.3)",
    shortLabel: "FHIR Consent",
    base: {
      openapi: "3.0.3",
      info: { title: "FHIR Consent API", version: "1.2.0" },
      "x-consumers": ["ehr-portal", "mobile-patient", "audit-warehouse"],
      paths: {
        "/consents/{id}": {
          get: {
            "x-consumers": ["ehr-portal", "mobile-patient", "audit-warehouse"],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Consent" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Consent: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["draft", "active", "rejected", "legacy_hold"] },
              grantor: { $ref: "#/components/schemas/Grantor" },
            },
          },
          Grantor: {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "string" },
              display: { type: "string" },
            },
          },
        },
      },
    },
    head: {
      openapi: "3.0.3",
      info: { title: "FHIR Consent API", version: "1.3.1" },
      "x-consumers": ["ehr-portal", "mobile-patient", "audit-warehouse"],
      paths: {
        "/consents/{id}": {
          get: {
            "x-consumers": ["ehr-portal", "mobile-patient", "audit-warehouse"],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Consent" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Consent: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["draft", "active", "rejected"] },
              grantor: { $ref: "#/components/schemas/Grantor" },
              audit_trace_id: { type: "string" },
            },
          },
          Grantor: {
            type: "object",
            required: ["subject_id"],
            properties: {
              subject_id: { type: "string" },
              display: { type: "string" },
            },
          },
        },
      },
    },
  },
];
