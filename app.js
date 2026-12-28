/**
 * DiffHearth — Interactive Blueprint Telemetry Controller (ES2022, Zero Dependencies)
 */
import {
  diffOpenApi,
  escapeHtml,
  exportChangesCsv,
  generatePrMarkdown,
  loadHistory,
  saveHistory,
} from "./engine.js";
import { PRESETS } from "./presets.js";

const mainEl = document.getElementById("main-content");
const overlayRoot = document.getElementById("overlay-root");
const toastRoot = document.getElementById("toast-root");
const headerBadgeEl = document.getElementById("header-semver-badge");

const firstPreset = PRESETS[0];
let baseText = JSON.stringify(firstPreset.base, null, 2);
let headText = JSON.stringify(firstPreset.head, null, 2);
let baseError = "";
let headError = "";
let diffResult = diffOpenApi(firstPreset.base, firstPreset.head);
let history = loadHistory(window.localStorage);

let ui = {
  tab: "diff",
  presetId: firstPreset.id,
  severity: "all",
  routeFilter: "all",
  search: "",
  selectedChangeId: null,
  overlay: null, // null | { type: 'detail'|'shortcuts', changeId? }
};

let toastTimer = null;

function showToast(msg) {
  clearTimeout(toastTimer);
  toastRoot.innerHTML = `<div class="toast" role="status">${escapeHtml(msg)}</div>`;
  toastTimer = setTimeout(() => {
    toastRoot.innerHTML = "";
  }, 4200);
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function getFilteredChanges() {
  const q = ui.search.trim().toLowerCase();
  return diffResult.changes.filter((c) => {
    if (ui.severity !== "all" && c.severity !== ui.severity) return false;
    if (ui.routeFilter !== "all" && c.route !== ui.routeFilter) return false;
    if (q) {
      const hay = `${c.id} ${c.title} ${c.route} ${c.method} ${c.path} ${c.rule} ${c.before} ${c.after}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function runDiffFromEditors(silent = false) {
  baseError = "";
  headError = "";
  let baseDoc;
  let headDoc;
  try {
    baseDoc = JSON.parse(baseText);
  } catch (err) {
    baseError = `Base JSON error: ${err.message}`;
  }
  try {
    headDoc = JSON.parse(headText);
  } catch (err) {
    headError = `Head JSON error: ${err.message}`;
  }
  if (baseError || headError) {
    render();
    if (!silent) showToast("Fix JSON syntax errors before running contract diff.");
    return false;
  }
  diffResult = diffOpenApi(baseDoc, headDoc);
  ui.routeFilter = "all";
  ui.selectedChangeId = diffResult.changes[0]?.id || null;
  render();
  if (!silent) showToast(`Diff updated — ${diffResult.counts.breaking} breaking, ${diffResult.counts.warning} warnings, ${diffResult.counts.additive} additive.`);
  return true;
}

function updateHeader() {
  const tone = diffResult.semverBump === "MAJOR" ? "breaking" : diffResult.semverBump === "MINOR" ? "warning" : "additive";
  headerBadgeEl.className = `pill pill-${tone}`;
  headerBadgeEl.textContent = `${diffResult.semverBump} → v${diffResult.suggestedVersion}`;
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    const active = btn.dataset.nav === ui.tab;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
}

function renderTelemetryPlate() {
  const presetOpts = PRESETS.map(
    (p) => `<option value="${escapeHtml(p.id)}" ${p.id === ui.presetId ? "selected" : ""}>${escapeHtml(p.label)}</option>`
  ).join("");
  const bumpTone = diffResult.semverBump === "MAJOR" ? "breaking" : diffResult.semverBump === "MINOR" ? "warning" : "additive";
  return `
    <section class="telemetry-plate" aria-label="Contract telemetry header">
      <div>
        <p class="plate-eyebrow">OpenAPI 3.x Semantic Contract Telemetry</p>
        <h1 class="plate-title">${escapeHtml(diffResult.title)}</h1>
        <div class="plate-meta">
          <span class="pill pill-neutral">v${escapeHtml(diffResult.baseVersion)} → v${escapeHtml(diffResult.headVersion)}</span>
          <span class="pill pill-${bumpTone}">Recommend ${diffResult.semverBump} (v${escapeHtml(diffResult.suggestedVersion)})</span>
          <span>${diffResult.endpointCount} endpoints indexed</span>
        </div>
      </div>
      <div class="preset-row">
        <label for="preset-select" class="sr-only" style="position:absolute;left:-9999px;">Load sample contract</label>
        <select id="preset-select" class="preset-select" aria-label="Load contract preset">${presetOpts}</select>
        <button type="button" class="btn btn-sm" data-action="copy-md">Copy PR Markdown</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="goto-tab" data-tab="workbench">Edit Schemas</button>
      </div>
    </section>
    ${diffResult.versionMismatch
      ? `<div class="gate-banner" role="alert">
           <span><strong>Version Gate Alert:</strong> Breaking changes detected, but declared version <code>v${escapeHtml(diffResult.headVersion)}</code> did not bump major from <code>v${escapeHtml(diffResult.baseVersion)}</code>.</span>
           <button type="button" class="btn btn-danger btn-sm" data-action="filter-breaking">Inspect Breaking (${diffResult.counts.breaking})</button>
         </div>`
      : ""}
    <div class="kpi-strip" role="region" aria-label="Contract diff metrics">
      <div class="kpi-cell">
        <div class="kpi-label">Breaking</div>
        <div class="kpi-value val-breaking">${diffResult.counts.breaking}</div>
        <div class="kpi-sub">Require major bump</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Warnings</div>
        <div class="kpi-value val-warning">${diffResult.counts.warning}</div>
        <div class="kpi-sub">Deprecations &amp; risks</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Additive</div>
        <div class="kpi-value val-additive">${diffResult.counts.additive}</div>
        <div class="kpi-sub">Backwards compatible</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Blast Score</div>
        <div class="kpi-value ${diffResult.blastScore >= 60 ? "val-breaking" : diffResult.blastScore >= 25 ? "val-warning" : "val-additive"}">${diffResult.blastScore}</div>
        <div class="kpi-sub">Out of 100 risk index</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Consumers</div>
        <div class="kpi-value val-cyan">${diffResult.blastMatrix.length}</div>
        <div class="kpi-sub">Declared SDK / clients</div>
      </div>
    </div>
  `;
}

function renderDiffView() {
  const filtered = getFilteredChanges();
  const routeOpts = `<option value="all">All routes (${diffResult.routes.length})</option>` +
    diffResult.routes.map((r) => `<option value="${escapeHtml(r)}" ${ui.routeFilter === r ? "selected" : ""}>${escapeHtml(r)}</option>`).join("");

  const groups = new Map();
  for (const ch of filtered) {
    if (!groups.has(ch.route)) groups.set(ch.route, []);
    groups.get(ch.route).push(ch);
  }

  const listHtml = groups.size
    ? [...groups.entries()]
        .map(([route, items]) => {
          const brk = items.filter((i) => i.severity === "breaking").length;
          return `
            <section class="route-group">
              <div class="route-group-head">
                <span class="route-path">${escapeHtml(route)}</span>
                <div class="chip-group">
                  ${brk ? `<span class="pill pill-breaking">${brk} breaking</span>` : ""}
                  <span class="pill pill-neutral">${items.length} change${items.length === 1 ? "" : "s"}</span>
                </div>
              </div>
              ${items
                .map(
                  (c) => `
                <button type="button" class="diff-row ${ui.selectedChangeId === c.id ? "is-selected" : ""}" data-action="inspect-change" data-change-id="${escapeHtml(c.id)}">
                  <span class="pill pill-${c.severity}">${c.severity}</span>
                  <span class="method-tag">${escapeHtml(c.method)}</span>
                  <div>
                    <div class="diff-title">${escapeHtml(c.title)}</div>
                    <div class="diff-sub">${escapeHtml(c.id)} · ${escapeHtml(c.path)} · ${escapeHtml(c.rule)}</div>
                  </div>
                  <span class="delta-chip">
                    <span class="delta-before">${escapeHtml(c.before)}</span>
                    <span aria-hidden="true">→</span>
                    <span class="delta-after">${escapeHtml(c.after)}</span>
                  </span>
                </button>`
                )
                .join("")}
            </section>
          `;
        })
        .join("")
    : `
      <div class="empty-state">
        <h3>No matching contract changes</h3>
        <p>${diffResult.counts.total === 0 ? "Base and Head OpenAPI contracts are semantically identical (safe PATCH bump)." : "Clear active filters to view all detected changes."}</p>
        ${diffResult.counts.total > 0 ? `<button type="button" class="btn btn-sm" data-action="clear-filters">Clear filters</button>` : ""}
      </div>
    `;

  return `
    ${renderTelemetryPlate()}
    <div class="toolbar" aria-label="Filter diff entries">
      <div class="chip-group">
        ${["all", "breaking", "warning", "additive"]
          .map((sev) => {
            const count = sev === "all" ? diffResult.counts.total : diffResult.counts[sev];
            return `<button type="button" class="filter-chip ${ui.severity === sev ? "is-active" : ""}" data-action="set-severity" data-severity="${sev}">${sev.toUpperCase()} (${count})</button>`;
          })
          .join("")}
      </div>
      <div class="search-controls">
        <select id="route-filter" class="search-input" style="width:190px;" aria-label="Filter by route">${routeOpts}</select>
        <input type="search" id="diff-search" class="search-input" placeholder="Search path, rule, field (/)" value="${escapeHtml(ui.search)}" aria-label="Search diff changes">
      </div>
    </div>
    ${listHtml}
  `;
}

function renderWorkbenchView() {
  return `
    <div class="telemetry-plate">
      <div>
        <p class="plate-eyebrow">Live Schema Editor</p>
        <h1 class="plate-title">Base vs Head Contract Workbench</h1>
        <div class="plate-meta">
          <span>Paste any OpenAPI 3.x JSON or upload <code>.json</code> specs — parsed strictly locally inside your browser.</span>
        </div>
      </div>
      <div class="preset-row">
        <button type="button" class="btn btn-sm" data-action="swap-schemas">Swap Base ↔ Head</button>
        <button type="button" class="btn btn-sm" data-action="format-schemas">Format JSON</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="run-diff">Run Diff (⌘/Ctrl+Enter)</button>
      </div>
    </div>
    <div class="workbench-grid">
      <section class="editor-pane">
        <div class="editor-head">
          <span class="editor-label">Base Contract (vN)</span>
          <label class="btn btn-sm" style="cursor:pointer;">
            Upload .json
            <input type="file" accept=".json,application/json" data-upload="base" style="display:none;">
          </label>
        </div>
        <textarea id="editor-base" class="json-textarea" spellcheck="false" aria-label="Base OpenAPI JSON schema">${escapeHtml(baseText)}</textarea>
        ${baseError ? `<div class="editor-error" role="alert">${escapeHtml(baseError)}</div>` : ""}
      </section>
      <section class="editor-pane">
        <div class="editor-head">
          <span class="editor-label">Head Contract (vN+1)</span>
          <label class="btn btn-sm" style="cursor:pointer;">
            Upload .json
            <input type="file" accept=".json,application/json" data-upload="head" style="display:none;">
          </label>
        </div>
        <textarea id="editor-head" class="json-textarea" spellcheck="false" aria-label="Head OpenAPI JSON schema">${escapeHtml(headText)}</textarea>
        ${headError ? `<div class="editor-error" role="alert">${escapeHtml(headError)}</div>` : ""}
      </section>
    </div>
  `;
}

function renderBlastView() {
  const consumers = diffResult.blastMatrix.map((c) => c.consumer);
  const routes = diffResult.routes.slice(0, 10);
  const cellW = 134;
  const labelW = 196;
  const rowH = 38;
  const headH = 44;
  const svgW = labelW + Math.max(1, consumers.length) * cellW + 16;
  const svgH = headH + Math.max(1, routes.length) * rowH + 16;

  const matrixSvg = consumers.length && routes.length
    ? `
      <svg viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Endpoint by consumer impact matrix" style="display:block;max-width:100%;height:auto;">
        <rect width="${svgW}" height="${svgH}" fill="#081423" rx="4"/>
        ${consumers
          .map(
            (name, ci) =>
              `<text x="${labelW + ci * cellW + cellW / 2}" y="27" text-anchor="middle" fill="#8DA7C4" font-family="ui-monospace,Menlo,monospace" font-size="11">${escapeHtml(name.slice(0, 18))}</text>`
          )
          .join("")}
        ${routes
          .map((route, ri) => {
            const y = headH + ri * rowH;
            const cells = consumers
              .map((cons, ci) => {
                const matching = diffResult.changes.filter((c) => c.route === route && (c.consumers || []).includes(cons));
                const brk = matching.filter((c) => c.severity === "breaking").length;
                const warn = matching.filter((c) => c.severity === "warning").length;
                const add = matching.filter((c) => c.severity === "additive").length;
                const fill = brk ? "#4E1B26" : warn ? "#3E2E10" : add ? "#0F382B" : "#0C1B2E";
                const stroke = brk ? "#FF7A88" : warn ? "#F7C66A" : add ? "#3ED598" : "#1C3450";
                const txt = brk ? `${brk} BRK` : warn ? `${warn} WARN` : add ? `${add} ADD` : "—";
                const tColor = brk ? "#FF7A88" : warn ? "#F7C66A" : add ? "#3ED598" : "#5D7896";
                return `<g>
                  <rect x="${labelW + ci * cellW + 4}" y="${y + 4}" width="${cellW - 8}" height="${rowH - 8}" rx="3" fill="${fill}" stroke="${stroke}" stroke-opacity="0.55"/>
                  <text x="${labelW + ci * cellW + cellW / 2}" y="${y + rowH / 2 + 4}" text-anchor="middle" fill="${tColor}" font-family="ui-monospace,Menlo,monospace" font-size="10.5" font-weight="700">${txt}</text>
                </g>`;
              })
              .join("");
            return `<g>
              <text x="12" y="${y + rowH / 2 + 4}" fill="#E8F1FA" font-family="ui-monospace,Menlo,monospace" font-size="11">${escapeHtml(route.length > 24 ? route.slice(0, 23) + "…" : route)}</text>
              ${cells}
            </g>`;
          })
          .join("")}
      </svg>
    `
    : `<p style="color:var(--ink-secondary);margin:0;">No affected routes or consumers declared in this diff.</p>`;

  return `
    ${renderTelemetryPlate()}
    <section class="panel-card">
      <p class="plate-eyebrow">Blueprint Dependency Heatmap</p>
      <h2 style="margin:0 0 14px;font-size:1.2rem;">Endpoint × Consumer Blast Matrix</h2>
      <div style="overflow-x:auto;">${matrixSvg}</div>
    </section>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Consumer SDK / Client</th><th>Routes Affected</th><th>Breaking</th><th>Warnings</th><th>Additive</th><th>Risk Score</th></tr>
        </thead>
        <tbody>
          ${diffResult.blastMatrix
            .map(
              (m) => `<tr>
                <td style="font-family:var(--font-mono);font-weight:700;">${escapeHtml(m.consumer)}</td>
                <td style="font-family:var(--font-mono);">${m.routeCount}</td>
                <td class="val-breaking" style="font-family:var(--font-mono);font-weight:700;">${m.breaking}</td>
                <td class="val-warning" style="font-family:var(--font-mono);">${m.warning}</td>
                <td class="val-additive" style="font-family:var(--font-mono);">${m.additive}</td>
                <td style="min-width:180px;">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <div class="bar-track"><div class="bar-fill ${m.score >= 50 ? "is-high" : m.score >= 20 ? "is-med" : ""}" style="width:${m.score}%"></div></div>
                    <span style="font-family:var(--font-mono);font-size:0.76rem;min-width:30px;">${m.score}</span>
                  </div>
                </td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderReportView() {
  const md = generatePrMarkdown(diffResult);
  return `
    ${renderTelemetryPlate()}
    <section class="panel-card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
        <div>
          <p class="plate-eyebrow">CI / Pull Request Artifact</p>
          <h2 style="margin:0;font-size:1.2rem;">Markdown PR Review Comment</h2>
        </div>
        <div class="chip-group">
          <button type="button" class="btn btn-primary btn-sm" data-action="copy-md">Copy Markdown</button>
          <button type="button" class="btn btn-sm" data-action="dl-md">Download .md</button>
          <button type="button" class="btn btn-sm" data-action="dl-csv">Export CSV</button>
          <button type="button" class="btn btn-sm" data-action="dl-json">Export JSON</button>
          <button type="button" class="btn btn-sm" data-action="print-page">Print</button>
        </div>
      </div>
      <pre class="code-block">${escapeHtml(md)}</pre>
    </section>

    <section class="panel-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
        <div>
          <p class="plate-eyebrow">Local Browser Ledger</p>
          <h2 style="margin:0;font-size:1.15rem;">Saved Review Snapshots (${history.length})</h2>
        </div>
        <button type="button" class="btn btn-sm" data-action="save-snapshot">Save Current Diff</button>
      </div>
      ${history.length
        ? `<div class="table-wrap"><table class="data-table">
             <thead><tr><th>Contract</th><th>Versions</th><th>Bump</th><th>Breaking</th><th>Saved</th><th>Action</th></tr></thead>
             <tbody>
               ${history
                 .map(
                   (h) => `<tr>
                     <td><strong>${escapeHtml(h.title)}</strong></td>
                     <td style="font-family:var(--font-mono);">v${escapeHtml(h.baseVersion)} → v${escapeHtml(h.headVersion)}</td>
                     <td><span class="pill pill-${h.semverBump === "MAJOR" ? "breaking" : h.semverBump === "MINOR" ? "warning" : "additive"}">${escapeHtml(h.semverBump)}</span></td>
                     <td class="val-breaking" style="font-family:var(--font-mono);">${h.breaking}</td>
                     <td style="font-family:var(--font-mono);font-size:0.74rem;color:var(--ink-muted);">${escapeHtml(String(h.savedAt).slice(0, 16).replace("T", " "))}</td>
                     <td><button type="button" class="btn btn-danger btn-sm" data-action="delete-history" data-hid="${escapeHtml(h.id)}">Remove</button></td>
                   </tr>`
                 )
                 .join("")}
             </tbody>
           </table></div>`
        : `<p style="margin:0;color:var(--ink-muted);font-size:0.86rem;">No review snapshots archived yet. Click "Save Current Diff" to record this contract audit locally.</p>`}
    </section>
  `;
}

function renderOverlay() {
  if (!ui.overlay) {
    overlayRoot.innerHTML = "";
    return;
  }
  if (ui.overlay.type === "shortcuts") {
    overlayRoot.innerHTML = `
      <div class="overlay-backdrop is-modal" data-action="backdrop-close">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="sc-title">
          <div class="panel-head">
            <h2 id="sc-title" style="margin:0;font-size:1.1rem;">Keyboard Shortcuts</h2>
            <button type="button" class="btn btn-sm" data-action="close-overlay" aria-label="Close">✕</button>
          </div>
          <div class="panel-body" style="display:grid;gap:10px;font-size:0.88rem;">
            <div style="display:flex;justify-content:space-between;"><span>Focus diff search</span><kbd class="pill pill-neutral">/</kbd></div>
            <div style="display:flex;justify-content:space-between;"><span>Next / prev change</span><kbd class="pill pill-neutral">j / k</kbd></div>
            <div style="display:flex;justify-content:space-between;"><span>Switch workspace tabs</span><kbd class="pill pill-neutral">1 / 2 / 3 / 4</kbd></div>
            <div style="display:flex;justify-content:space-between;"><span>Run diff in Workbench</span><kbd class="pill pill-neutral">⌘/Ctrl + Enter</kbd></div>
            <div style="display:flex;justify-content:space-between;"><span>Close drawer or dialog</span><kbd class="pill pill-neutral">Esc</kbd></div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  const ch = diffResult.changes.find((c) => c.id === ui.overlay.changeId);
  if (!ch) {
    ui.overlay = null;
    overlayRoot.innerHTML = "";
    return;
  }
  overlayRoot.innerHTML = `
    <div class="overlay-backdrop" data-action="backdrop-close">
      <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="det-title">
        <div class="panel-head">
          <div>
            <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
              <span class="pill pill-${ch.severity}">${ch.severity}</span>
              <span class="method-tag">${escapeHtml(ch.method)}</span>
              <span class="pill pill-neutral">${escapeHtml(ch.id)}</span>
            </div>
            <h2 id="det-title" style="margin:0;font-size:1.18rem;">${escapeHtml(ch.title)}</h2>
          </div>
          <button type="button" class="btn btn-sm" data-action="close-overlay" aria-label="Close">✕</button>
        </div>
        <div class="panel-body">
          <div class="kv-label">Route &amp; Pointer Path</div>
          <div class="detail-box">${escapeHtml(ch.route)} :: ${escapeHtml(ch.path)}</div>
          <div class="kv-grid">
            <div>
              <div class="kv-label">Base (v${escapeHtml(diffResult.baseVersion)})</div>
              <div class="detail-box" style="color:var(--sig-breaking);">${escapeHtml(ch.before)}</div>
            </div>
            <div>
              <div class="kv-label">Head (v${escapeHtml(diffResult.headVersion)})</div>
              <div class="detail-box" style="color:var(--sig-additive);">${escapeHtml(ch.after)}</div>
            </div>
          </div>
          <div class="kv-label" style="margin-top:16px;">Rule ID</div>
          <p style="margin:0 0 14px;font-family:var(--font-mono);font-size:0.82rem;color:var(--accent-cyan);">${escapeHtml(ch.rule)}</p>
          <div class="kv-label">Affected Consumers</div>
          <div class="chip-group" style="margin-bottom:14px;">
            ${(ch.consumers || []).map((c) => `<span class="pill pill-cyan">${escapeHtml(c)}</span>`).join("")}
          </div>
          <div class="kv-label">Client Impact</div>
          <p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(ch.impact)}</p>
          <div class="kv-label">Recommended Migration</div>
          <div class="detail-box" style="border-color:rgba(86,194,255,0.35);color:var(--ink-primary);">${escapeHtml(ch.guidance)}</div>
        </div>
        <div class="panel-foot">
          <button type="button" class="btn btn-sm" data-action="close-overlay">Close</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="copy-change" data-change-id="${escapeHtml(ch.id)}">Copy Finding Note</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  updateHeader();
  if (ui.tab === "diff") mainEl.innerHTML = renderDiffView();
  else if (ui.tab === "workbench") mainEl.innerHTML = renderWorkbenchView();
  else if (ui.tab === "blast") mainEl.innerHTML = renderBlastView();
  else mainEl.innerHTML = renderReportView();
  renderOverlay();
}

function saveSnapshotNow() {
  const entry = {
    id: `snap-${Date.now()}`,
    title: diffResult.title,
    baseVersion: diffResult.baseVersion,
    headVersion: diffResult.headVersion,
    semverBump: diffResult.semverBump,
    breaking: diffResult.counts.breaking,
    warning: diffResult.counts.warning,
    additive: diffResult.counts.additive,
    savedAt: new Date().toISOString(),
  };
  history = [entry, ...history].slice(0, 20);
  saveHistory(window.localStorage, history);
  showToast(`Saved audit snapshot (${diffResult.counts.breaking} breaking).`);
  if (ui.tab === "report") render();
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-action],[data-nav],#btn-shortcuts,#btn-run-diff-header,#btn-save-snapshot,#brand-home");
  if (!el) return;

  if (el.id === "brand-home") {
    ev.preventDefault();
    ui.tab = "diff";
    ui.overlay = null;
    render();
    return;
  }
  if (el.id === "btn-shortcuts") {
    ui.overlay = { type: "shortcuts" };
    renderOverlay();
    return;
  }
  if (el.id === "btn-run-diff-header") {
    runDiffFromEditors(false);
    return;
  }
  if (el.id === "btn-save-snapshot") {
    saveSnapshotNow();
    return;
  }
  if (el.dataset.nav) {
    ui.tab = el.dataset.nav;
    ui.overlay = null;
    render();
    return;
  }

  const action = el.dataset.action;
  if (action === "backdrop-close" && ev.target === el) {
    ui.overlay = null;
    renderOverlay();
  } else if (action === "close-overlay") {
    ui.overlay = null;
    renderOverlay();
  } else if (action === "goto-tab") {
    ui.tab = el.dataset.tab;
    render();
  } else if (action === "set-severity") {
    ui.severity = el.dataset.severity;
    render();
  } else if (action === "filter-breaking") {
    ui.severity = "breaking";
    ui.tab = "diff";
    render();
  } else if (action === "clear-filters") {
    ui.severity = "all";
    ui.routeFilter = "all";
    ui.search = "";
    render();
  } else if (action === "inspect-change") {
    ui.selectedChangeId = el.dataset.changeId;
    ui.overlay = { type: "detail", changeId: el.dataset.changeId };
    render();
  } else if (action === "run-diff") {
    if (runDiffFromEditors(false)) {
      ui.tab = "diff";
      render();
    }
  } else if (action === "swap-schemas") {
    const tmp = baseText;
    baseText = headText;
    headText = tmp;
    runDiffFromEditors(false);
  } else if (action === "format-schemas") {
    try {
      baseText = JSON.stringify(JSON.parse(baseText), null, 2);
      headText = JSON.stringify(JSON.parse(headText), null, 2);
      baseError = "";
      headError = "";
      render();
      showToast("Formatted Base & Head JSON.");
    } catch (err) {
      showToast(`Format failed: ${err.message}`);
    }
  } else if (action === "copy-md") {
    try {
      await navigator.clipboard.writeText(generatePrMarkdown(diffResult));
      showToast("Copied Markdown PR comment to clipboard.");
    } catch {
      showToast("Clipboard blocked — use Download .md instead.");
    }
  } else if (action === "copy-change") {
    const ch = diffResult.changes.find((c) => c.id === el.dataset.changeId);
    if (ch) {
      const note = `[${ch.severity.toUpperCase()}] ${ch.method} ${ch.route} (${ch.path}): ${ch.title}\nBefore: ${ch.before} -> After: ${ch.after}\nMigration: ${ch.guidance}`;
      try {
        await navigator.clipboard.writeText(note);
        showToast(`Copied ${ch.id} review note.`);
      } catch {
        showToast("Clipboard unavailable.");
      }
    }
  } else if (action === "dl-md") {
    downloadFile("diffhearth-pr-report.md", generatePrMarkdown(diffResult), "text/markdown;charset=utf-8");
    showToast("Downloaded Markdown report.");
  } else if (action === "dl-csv") {
    downloadFile("diffhearth-changelog.csv", exportChangesCsv(diffResult), "text/csv;charset=utf-8");
    showToast("Downloaded formula-safe CSV changelog.");
  } else if (action === "dl-json") {
    downloadFile("diffhearth-diff.json", JSON.stringify(diffResult, null, 2), "application/json");
    showToast("Downloaded JSON diff artifact.");
  } else if (action === "print-page") {
    window.print();
  } else if (action === "save-snapshot") {
    saveSnapshotNow();
  } else if (action === "delete-history") {
    history = history.filter((h) => h.id !== el.dataset.hid);
    saveHistory(window.localStorage, history);
    render();
    showToast("Snapshot removed.");
  }
});

document.addEventListener("input", (ev) => {
  if (ev.target.id === "diff-search") {
    ui.search = ev.target.value;
    const pos = ev.target.selectionStart;
    mainEl.innerHTML = renderDiffView();
    const fresh = document.getElementById("diff-search");
    if (fresh) {
      fresh.focus();
      fresh.setSelectionRange(pos, pos);
    }
  } else if (ev.target.id === "editor-base") {
    baseText = ev.target.value;
  } else if (ev.target.id === "editor-head") {
    headText = ev.target.value;
  }
});

document.addEventListener("change", async (ev) => {
  if (ev.target.id === "preset-select") {
    const preset = PRESETS.find((p) => p.id === ev.target.value);
    if (preset) {
      ui.presetId = preset.id;
      baseText = JSON.stringify(preset.base, null, 2);
      headText = JSON.stringify(preset.head, null, 2);
      baseError = "";
      headError = "";
      diffResult = diffOpenApi(preset.base, preset.head);
      ui.severity = "all";
      ui.routeFilter = "all";
      ui.selectedChangeId = diffResult.changes[0]?.id || null;
      render();
      showToast(`Loaded ${preset.shortLabel}.`);
    }
  } else if (ev.target.id === "route-filter") {
    ui.routeFilter = ev.target.value;
    render();
  } else if (ev.target.dataset.upload) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (ev.target.dataset.upload === "base") baseText = text;
    else headText = text;
    runDiffFromEditors(false);
  }
});

document.addEventListener("keydown", (ev) => {
  const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter" && ui.tab === "workbench") {
    ev.preventDefault();
    runDiffFromEditors(false);
    return;
  }
  if (ev.key === "Escape" && ui.overlay) {
    ui.overlay = null;
    renderOverlay();
    return;
  }
  if (inField) return;
  if (ev.key === "/") {
    const s = document.getElementById("diff-search");
    if (s) {
      ev.preventDefault();
      s.focus();
    }
  } else if (ev.key === "?") {
    ui.overlay = { type: "shortcuts" };
    renderOverlay();
  } else if (ev.key === "1") { ui.tab = "diff"; render(); }
  else if (ev.key === "2") { ui.tab = "workbench"; render(); }
  else if (ev.key === "3") { ui.tab = "blast"; render(); }
  else if (ev.key === "4") { ui.tab = "report"; render(); }
  else if ((ev.key === "j" || ev.key === "k") && ui.tab === "diff") {
    const list = getFilteredChanges();
    if (!list.length) return;
    const idx = list.findIndex((c) => c.id === ui.selectedChangeId);
    const nextIdx = ev.key === "j" ? Math.min(list.length - 1, idx + 1) : Math.max(0, idx <= 0 ? 0 : idx - 1);
    ui.selectedChangeId = list[nextIdx].id;
    render();
  }
});

render();
