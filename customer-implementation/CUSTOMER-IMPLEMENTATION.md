# Evidence | Documentation handoff customization

**Scope:** local fictional release candidate. This is not a hosted update, permission system, payer integration, or clinical configuration editor.

## What changed

The same authorization engine now feeds each site's documentation handoff. In Noverafin, a missing lab document goes to Northstar's **Records intake** queue; in Serevanta, the same responsible role goes to Eastfield's **Monitoring records desk**. The routing label is shown in the existing Requests panel and the produced PDFs. The route is a draft, not an assignment or transmission. The original licensed dependencies and public fictional PDFs are unchanged. A clinician-only finding cannot be assigned via the routing profile.

The case, organization, and exact fictional policy revision form an explicit binding to a named protocol version. Only the named version is resolved; older or newer versions are not silently substituted. Missing, ambiguous, malformed, cross-organization or retired configuration leaves manual routing. Core evidence classification, clinical criteria, source citations, reviewer corrections, holds, and preparation disposition do not read this configuration. Legal policy interpretation and clinical authority remain outside the workbench. Existing prior-authorization staging review state is not imported or changed by the candidate's separate browser database. This is namespace isolation, not a same-origin security boundary or multi-tenant protection.

The downloadable prep packet and information request record case/source review revision and protocol version plus the same SHA-256 preparation receipt for the same snapshot. The receipt hashes the existing canonical source/policy fingerprint, reviewed actions/revision, and canonical routing scope. It is reproducibility metadata, not a signature, permanent historical custody or approval. Export is checked against IndexedDB again immediately before download to reject a late other-tab revision.

## Onboard one workflow

1. **Discover and quantify**: ask for a redacted existing request, approved policy text and version, source examples with expected findings, current handoff owners, case acceptance criteria and baseline completion/rework. The sponsor identifies clinical decisions that remain manual.
2. **Design and configure**: technical implementer maps supported document roles and case identifiers; the access lead validates which supported documentation requests reach already authorized local queues. In this synthetic candidate, that mapping is source-controlled in `src/review-routing.ts`. Changing a supported team's label is configuration. A new documentation criterion needs domain review and supported comparison; an unfamiliar format needs engineering and qualification. The candidate does not interpret a policy PDF into arbitrary criteria. The active pin is explicit, reviewed and changed by release, not by a case reviewer.
3. **Validate and stage**: use representative and adverse matched samples. Require no incorrect clearance or source fabrication, check same-case identity and history, verify both PDF handoffs against known outcomes, and exercise a changed or retired pin, shared browser stale state, rollback and manual handoff. Run against a separate staged synthetic dataset. Do not use PHI, real payer data or clinical authority.
4. **Measure and expand**: measure implementation staff time, customer touches, review/transcription effort, time to first supported finding and evidence, actual omissions/rework, routing errors and packet latency. Report only what was measured; no customer adoption/ROI claim. Extend to another approved protocol only after equivalent acceptance. Do not turn the demo into an adjudication, ePA submission, or EHR platform.

## Reproduce

Use Node 24 with the original pinned `package-lock.json` and Chromium, Python Playwright, PyMuPDF and ReportLab for browser test harnesses:
```bash
cd app
npm ci
npm test
npm run build
cd ..
export EVIDENCE_DIST="$PWD/app/dist"
export CHROMIUM=/absolute/path/to/chromium
python qa/harness/candidate_acceptance.py --out "$PWD/recheck/regression"
python qa/harness/routing_acceptance.py --out "$PWD/recheck/routing"
python qa/harness/candidate_recovery.py --out "$PWD/recheck/recovery"
```

For a human local preview, mount the built assets at the exact local candidate path:
```bash
mkdir -p preview/evidence-workbench
ln -s "$PWD/app/dist" preview/evidence-workbench/customer-candidate
python -m http.server 8765 --bind 127.0.0.1 --directory preview
```
Open `http://127.0.0.1:8765/evidence-workbench/customer-candidate/`. Choose **Noverafin** and inspect the source-backed duration. Record a reason and save the 60-day correction. The fictional 90-day rule remains unmet. Open **Requests** (from **Case work** on mobile), read the protocol and destination role, and download the real request. Back out and open **Serevanta** to see its independent protocol and destination; export names and preparation fingerprints stay case-specific. Phone browser emulation is not physical-device acceptance or real staff usability testing.

## Change and rollback policy

Keep past profile source versions for reproducibility, but do not select retired versions for new routing. Make a new named version for any workflow policy or destination change. Release with adverse cases and approved binding; a rollback reverts only the isolated candidate, never prior application routes. The candidate includes verified fixtures, a scoped handoff protocol, draft PDFs and local reviewer state. Live configuration authoring and access control, true staff assignment and escalation, protocols for unmodeled documentation, historical rerendering under arbitrary prior profiles, real documents or payer policies, clinical approvals, actual transmissions and production rollout remain outside acceptance.
