# DiffHearth — Requirements

- **Project ID**: `P365-005-2026-12-30`
- **Problem**: Developers reviewing API schema updates struggle to spot breaking contract changes at a glance.
- **Audience**: Backend and API engineers.
- **Core Capabilities**: Client-side OpenAPI 3.x semantic diff engine with recursive `$ref` resolution, 20+ breaking/warning/additive contract rules, SemVer bump calculation, consumer blast-radius matrix, live side-by-side schema workbench with `.json` file upload, copyable Markdown PR review report, CSV/JSON export, and `localStorage` snapshot history.
- **Security**: 100% browser-local execution, zero backend/tracker transmission of API specs, strict CSP, HTML entity escaping (`escapeHtml`), CSV formula neutralization, cycle-safe `$ref` walker.
