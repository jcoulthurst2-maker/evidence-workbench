# Customer implementation playbook
CloseGuard · Evidence | Controlled pilot, not a production deployment promise

**Start with the work they already trust.** Ask for one representative input set, the deliverable it produces, the procedure between the two, and the person who approves the result. Add one incomplete or difficult example. The implementation team translates the workflow; the customer validates the accounting or documentation policy. Do not ask for live records until storage, access, retention and any required agreements are approved.

## Run the pilot
| Step | What the implementation lead does | Exit evidence |
|---|---|---|
| Discover | Observe a current walkthrough; name the owner, trigger, sources, rules, output and escalation | One-page workflow map and named customer decision maker |
| Quantify | Time preparation, searching, transcription, review and rework separately on an unchanged example | Same-input manual baseline; setup and recurring time recorded separately |
| Design | Pick one workflow and bound the data, policy, handoff and non-goals | Pilot scope signed by owner; security and recovery requirements recorded |
| Configure | Use supported profile options; document decisions or mark them as engineering work | Versioned profile, named policy owner, sample inputs and applicable date/period |
| Validate | Run a reference record and deliberately adverse records. Reconcile outputs against independently prepared work | Accepted calculation or source results; no material false clearance or cross-org bleed |
| Deploy | Start in parallel with the existing process after human acceptance. Train reviewer on one normal and one held case | Named support owner, rollback and stop procedure, reviewer exercise completed |
| Measure | Compare same-quality outcomes, including interruptions and correction time; log setup effort for each party | Pilot scorecard with measured times and material gaps, not an ROI extrapolation |
| Expand | Ask what adjacent work the customer actually needs; qualify sources, rules and authority anew | Documented reuse decision and new acceptance set before rollout |

## CloseGuard pilot intake
- **Scope:** one brokerage account, supported statement layout, approved workpaper shape, two comparable monthly closes. Begin in parallel with the Controller's current process. No posting.
- **Customer supplies:** one blank/current workpaper sample, source statement(s), a separately prepared reference workpaper, approved classification instructions and an example exception, preparer/reviewer roles, required naming and retention rules. For any GL claim separately supply a scoped ledger extract and its account/period identifiers using an approved channel.
- **Discovery prompts:** Where is the source of truth? Which account identity and cutoff control the comparison? Is the balance internal only or tied to independent GL? What triggers investigation? Which decisions must never be carried into a new month? Who accepts the output and where does it go?
- **Supported pilot configuration:** reuse a named, versioned, synthetic close procedure and organize the preparer’s follow-up for a subsequent period. Template parity means compare the generated workpaper against the customer sample; arbitrary workbook ingestion/layout adaptation is not implied.
- **Needs accounting ownership:** economic treatment, source-to-GL account mapping, comparable scopes, materiality and evidence requests. If a mapping is ambiguous proof belongs to the Controller, not a similarity score. Approved routing metadata is never a GL tie, accounting approval, or posting authority.
- **Needs separately qualified engineering:** unsupported statement layout, workbook import/mapping, ledger connector, enterprise identity, permission enforcement, posting, or external escalation. No such functionality is included in this pilot.
- **Pass:** actual statements process, expected rows/amounts/control dispositions match independent reference, fresh period inputs and authority are checked, unresolved holds remain visible and validated exports are withheld as designed. Inspect workbook and memo as files; broken format, failed exact arithmetic or unsupported clearance means stop.
- **Training and handoff:** preparer opens the current workpaper, traces a significant exception, records next action and downloads draft output; Controller checks balances, one source trace and what remains unresolved. If layout or policy changes, freeze reuse, retain last accepted output and requalify the revised profile with sample data.
- **Expand after proof:** next comparable account on the same profile first; a new custodian, independent GL or another domain is a fresh feasibility and validation decision.

## Evidence pilot intake
- **Scope:** one fictional or approved de-identified medication-access documentation workflow, one clinic/team, representative complete and incomplete files; no payer submission, adjudication or clinical decision.
- **Customer supplies:** intake and document examples, requirements with owner/version/effective date, roles, current checklist and documentation-request example. Provide manual clinical-review exceptions and authoritative source order. Identify data flow, supported document types, responsible team and source retention before any real use.
- **Discovery prompts:** What is captured today? What creates rework? Who can clarify contradictions? Which exact fields/units/dates satisfy a requirement? What happens when the original record contradicts the imported summary? What must stay unresolved pending a clinician?
- **Supported pilot configuration:** use a named, versioned, synthetic documentation-review protocol for operational follow-up. It can change who handles a request; it cannot change what the source establishes, what a criterion requires, or whether human review is mandatory.
- **Needs domain ownership:** authorize policy source and version; review new requirement definitions, fields, units and comparators; name approver and escalation. An accurate corrected fact can still leave a requirement unmet.
- **Needs separately qualified engineering:** unsupported document/extraction schema, unqualified comparisons, identity isolation, EHR/payer connections, live information routing and production privacy/security controls. Demo supports fictional records only.
- **Pass:** correct claim supported with verifiable document version and position; contradiction or missing item flagged; correction does not clear unmet requirement. Inspect downloaded packet/request for appropriate routing without suggesting clinical or payer approval. Prior versions and imported assertions remain recoverable.
- **Training and handoff:** specialist opens a priority finding, follows a PDF citation, corrects one eligible claim, checks a still-unmet requirement, and generates a specific request. If the protocol/source changes or is ambiguous, stop routing and revalidate; do not default to the wrong team.
- **Expand after proof:** renewal and missing-document follow-up using existing supported comparators first. A new policy type or autonomous workflow requires new domain review and qualification.

## Pilot intake & scorecard fields
Copy one row per workflow/case. Leave unknowns blank; mark as not measured rather than replacing them with zeros.
- Organization, workflow, trigger, accountable owner, sample source/version, expected deliverable, approval authority, exception/destination, known risk, pilot exclusions.
- Template/SOP version, owner, approver, effect date, reference examples, adverse examples, rollback version/owner, open prerequisite.
- Internal setup minutes, customer setup minutes, initial sources/permissions required, manual touches including entry/verification, source search time, processing latency, preparer time, reviewer time, rework time, failed runs, unaddressed exceptions, acceptance disposition.
- Start/end for first useful action and first complete deliverable, and actual device/browser or operator. Keep browser automation timings separate from human effort; compare equivalent outputs on the same records.
- Total recurring labor = preparation + inspection/review + rework + handoff. Annual savings or deployment timelines are not implied by a synthetic qualification. After adoption, compare two close cycles or comparable operational batches before recommending expansion.

## Scope and support
A configuration change starts as draft or source-controlled candidate; verify scope, identity and effective version before use. Do not silently update prior runs. When a file/template/policy changes, record who changed it and why, retain the prior accepted result, verify again before reuse, and produce an actionable review disposition when unsupported. Pause when there is any material mismatch, unauthorised action, wrong-account/patient association, loss of provenance, or unknown version. Do not retry an ambiguous external write; verify at the authoritative destination first. Local synthetic approvals are not authenticated roles, customer signoff or policy delegation.

## Primary references reviewed
- Truewind: [Use an existing workbook](https://truewind.io/support/workpaper-agent/studio/start-with-your-own-workbook), [Client-level SOP reuse](https://www.truewind.ai/support/workpaper-agent/sop-library/reuse-client-level-sop), [Roll forward](https://www.truewind.ai/support/workpaper-agent/studio/roll-forward), [Review ERP mappings](https://www.truewind.ai/support/workpaper-agent/journal-entries/configure-review-and-edit-journal-entry-mappings). Adopt the narrower principles: reuse only within scope, redo review with fresh inputs, do not let later mappings rewrite history, and distinguish a send from verified posting.
- GenHealth.ai: [Workflow quickstart](https://genhealth.ai/docs/workflows/agent-quickstart) and [Scoped draft test](https://genhealth.ai/docs/releases/2026-10-12-run-draft-workflows-on-one-real-record). Adopt synthetic preflight and versioned qualification; do not add a general graph builder, credentialed tools or live clinical tests. GenHealth.ai is not Generator Health/Tandem Tech.
- Assort: [athenahealth implementation walkthrough](https://www.assorthealth.com/integrations/athenahealth) and [Platform](https://www.assorthealth.com/platform). Adopt existing customer rules, a test environment and a staffed handoff before expansion; do not borrow vendor timelines, claimed results or certifications.
- Truewind’s [Lavoie CPA](https://www.truewind.ai/case-studies/lavoie-cpa) and [ATTOM Data](https://www.truewind.ai/case-studies/attom-data) case studies illustrate starting with a familiar workflow and earning expansion. They are vendor-reported examples, not our measured outcomes.

No competitor software or package incorporated. The designs transfer workflow and control patterns, not vendor code or product claims.
