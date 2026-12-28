# DiffHearth — Project Scope

## In Scope
- Semantic OpenAPI 3.x JSON contract diff engine (paths, methods, parameters, requestBody, responses, security, schemas, enums, constraints, deprecations, `$ref` cycle-safe resolution)
- 4 realistic multi-service contract preset pairs (Payments Core, Billing Webhooks, OAuth2 Identity, FHIR Consent)
- Diff Inspector with severity/method/route/search filtering, keyboard triage (`j`/`k`), and slide-over change detail drawer with migration guidance
- Side-by-side Schema Workbench with live paste, `.json` file upload, format, swap base/head, and inline syntax diagnostics
- SVG Consumer Blast-Radius matrix and risk score breakdown
- PR / CI Report generator (Markdown copy/download, JSON diff artifact, formula-safe CSV changelog, saved snapshot history)
- Automated `node --test` unit test suite + responsive headless Chrome verification

## Out of Scope
- Remote GitHub PR webhook commenting (users copy/export the generated Markdown report into PRs directly)
- Full YAML parser dependency (kept zero-dependency pure ES2022 JSON; OpenAPI YAML exports convert cleanly with standard tools)
