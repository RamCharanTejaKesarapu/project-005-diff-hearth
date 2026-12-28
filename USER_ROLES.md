# DiffHearth — User Roles

1. **API Author / Backend Engineer**: Pastes or uploads candidate `vNext` OpenAPI JSON, runs semantic diff before opening a PR, inspects breaking rules and migration snippets, and copies Markdown summary straight into review.
2. **Reviewer / Platform Lead**: Triages breaking changes by endpoint or severity (`j`/`k`), checks the Consumer Blast-Radius SVG matrix to verify which SDKs/mobile clients break, confirms SemVer bump (`MAJOR`/`MINOR`/`PATCH`), and archives review snapshots locally.
