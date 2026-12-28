# DiffHearth

Technical-blueprint **OpenAPI 3.x semantic contract diff studio** for backend and API engineers (`P365-005-2026-12-30`).

## Features
- **Semantic Contract Diff Engine (`engine.js`)**: Detects 20+ breaking, deprecation/warning, security-regression, and additive rules across routes, HTTP methods, parameters, request/response bodies, enums, numeric/length/regex constraints, and local `$ref` schemas (cycle-safe).
- **Automatic SemVer & Version Gate**: Recommends `MAJOR` / `MINOR` / `PATCH` and flags when breaking changes ship without bumping the major version.
- **Consumer Blast-Radius Matrix**: Interactive SVG Endpoint × Consumer dependency heatmap scoring impact across downstream SDKs and mobile clients.
- **Schema Workbench**: Side-by-side Base vs Head JSON editors with `.json` file upload, `Swap Base ↔ Head`, `Format JSON`, `Ctrl/Cmd+Enter` diff execution, and inline syntax diagnostics.
- **CI / PR Report & Snapshot History**: Copyable Markdown PR comment, JSON artifact download, formula-safe CSV export, and `localStorage` review history.
- **Zero External Trackers**: Pure ES2022 + HTML5 + CSS3 + SVG with strict CSP and keyboard shortcuts (`/`, `j`/`k`, `Esc`, `1–4`, `?`).

## Local Verification
```bash
node --check app.js && node --check engine.js && node --check presets.js
node --test tests/engine.test.mjs
python3 -m http.server 8080
```

## Documentation
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- [REQUIREMENTS.md](./REQUIREMENTS.md)
- [PROJECT_SCOPE.md](./PROJECT_SCOPE.md)
- [FEATURE_LIST.md](./FEATURE_LIST.md)
- [USER_ROLES.md](./USER_ROLES.md)
- [PROJECT_ROADMAP.md](./PROJECT_ROADMAP.md)
- [IMPLEMENTATION_REPORT.md](./IMPLEMENTATION_REPORT.md)

## License
MIT © Project 365 Studio
