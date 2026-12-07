# Evidence | Prior Authorization Workbench (PA-2401 staging)

This is a staged continuation of the existing Evidence Workbench, not a new runtime service or a live authorization or clinical decision product. It contains one inferentially bounded fictional case: Noverafin and Luminara inflammatory syndrome are made-up, as are all persons, paperwork, and demonstration rules. Do not upload real patient records. No clinical judgment, submission, coverage evaluation or payer communication is performed.

## Start and qualify

1. Install the existing locked dependencies with `npm ci` using Node with type stripping support (the recorded QA used Node 22+). No new application dependency was added.
2. Run `npm test` (37 prior regressions + 9 PA-specific source-bounded tests) and `npm run build`. `dist/` can be served at `/evidence-workbench/authorization-staging/` from a local static root. For example, copy dist into an isolated directory with that relative mount and use a loopback HTTP server.
3. The recorded workflows and PDFs are under `qualification/`. The Playwright harness uses the workspace Chromium launcher; change its executable path to any installed Chromium on another machine. Local generation of source fixtures uses Python ReportLab (not a runtime dependency): `python scripts/generate_synthetic.py`.
4. To edit candidate source, preserve the previous stage and create a distinct archive manifest. Production and earlier stage are not touched by this package.

## Practical workflow

Open the prepared Noverafin request. Compare the 120-day imported assertion against the highlighted 60-day result. Save a reason, record review with open items, and download the preparation packet. The fictional minimum remains unmet. Inspect the two named prior-medicine records from the same course; no correction is generated for the contradiction. The clinical opinion is manual-only. Add the fictional laboratory supplement to re-evaluate only the report filing status; prior review becomes stale. Open Requests for a separate one-page draft. Nothing is sent.

## Exact supported scope

Seven real selectable-text PDFs represent the order, clinical progress, prior therapy, pharmacy reconciliation, administrative correspondence, fictional policy, and original imported AI fixture. Case metadata (alias, synthetic location, request and receipt date) is fixed intake metadata, not automatically verified clinical information. Values that enter the matrix from supporting PDFs are bound to each original page, source fingerprint and allowable scope. Policy and imported summary are immutable qualified fixture inputs; their required lines are checked against the known code rules and retained assertions. The engine is not a generic policy interpreter.

Supplemental files are local synthetic only. Every page must contain the exact WORKLIST CASE: pa-2401, PATIENT ALIAS: SY-001, and SYNTHETIC DEMONSTRATION: NO REAL PATIENT DATA markers, plus an admitted SOURCE TYPE role. Therapy and pharmacy documents must also identify COURSE ID: COURSE-SY-017 on every page. Orders, policy and imported AI fixture cannot be overridden with a supplement. Intake rejects duplicate source bytes, nonmatching scope, unreadable scans, disallowed geometry and malformed records. An unsupported label, contradictory values, missing documentation and ambiguous repeated values all fail closed. A medication fill is not a completed course. Signed-report filing is only a source-reported field and does not validate a cryptographic signature, identity, or test result.

See the open gaps, reviewer state, and citations independently. A recording with unresolved issues never clears the issues or implies clinical assessment or submission. The baseline engine still handles its previously qualified fixtures when run in tests; the new candidate queue intentionally has just one richer case. Corrections are local, optimistic-lock guarded and explicitly recorded with source-bound revisions. The workbench is not secure records storage and avoids network requests other than same-origin static assets. Browser IndexedDB is not an audit ledger or identity proof.

## Components and notices

Reuses React, Radix Tabs, TanStack Table, react-resizable-panels, Lucide and hardened PDF.js intake/rendering from the earlier workbench. Retains the reused one-decoder PDF worker; all seed documents load in parallel and are admitted before the single case is actionable. PDF packet writer is a new small self-contained TypeScript renderer, not third-party copied code. PDF uses built-in text fonts; some non-Latin reviewer-note characters are represented as reversible Unicode code points. Notices are distributed at `public/licenses/`. No services, APIs, commercial data, clinical model or live LLM dependencies were added. No claim of HIPAA, payer or enterprise interoperability implementation.
