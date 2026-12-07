"""Reproducibly construct whole-fiction renewal/denial record PDFs. Nothing clinical is real."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor

ROOT = Path(__file__).resolve().parents[1] / 'public/worklist'
SCENARIOS = (
 ('pa-renewal', 'pa-2402', 'SY-002', 'COURSE-SY-018', {
  'order': ('Renewal medication order', 'order', [[
   'Order issued: 2026-12-04', 'Request category: Renewal preparation',
   'Requested medication: Serevanta', 'Requesting location: Synthetic Eastfield Access Clinic',
   'Fictional product name. No clinical instructions or dosing.' ]]),
  'clinical': ('Renewal follow-up note', 'clinical', [[
   'Diagnosis: Orvena inflammatory syndrome', 'Recorded follow-up date: 2026-12-03',
   'Current treatment outcome: No improvement reported',
   'The specialist did not infer adherence or benefit from supply records.',
   'The follow-up is documented after the demo checklist date.' ]]),
  'therapy': ('Current course record', 'therapy', [[
   'Record references: EC-18', 'Regimen reconciliation: one current fictional course',
   'The treating team records the course duration on page 2.',
   'Dispense history alone is not proof of continuous use.' ], [
   'Course summary written by the synthetic treating team',
   'Current treatment duration: 150 days', 'Duration is a reported source field, not calculated from fills.',
   'Outcome is separately documented in the follow-up note.' ]]),
  'pharmacy': ('Dispensing note', 'pharmacy', [[
   'Recorded dispense: fictional supply register', 'The register records supply movement only.',
   'Do not infer adherence, duration, clinical response or treatment benefit.' ]]),
  'correspondence': ('Renewal intake correspondence', 'correspondence', [[
   'Tracking reference: DEMO-RENEW-18', 'Renewal intake status: Pending supporting records',
   'This is an administrative return, not a coverage decision.' ]]),
  'policy': ('Fictional renewal policy', 'policy', [[
   'POLICY VERSION: PA-DEMO-02 v1', 'Fictional training criteria only. Not a real coverage policy.',
   'R-01 · Requested medication documented in the renewal order',
   'R-02 · Explicit diagnosis in the follow-up note',
   'R-03 · At least 120 documented days in this course',
   'R-04 · Follow-up note reports a documented improvement',
   'R-05 · Source reports monitoring report filed; no lab value inferred',
   'R-06 · Follow-up documented by 2026-12-01',
   'R-07 · Renewal intake status from the correspondence',
   'Checklist status is not renewal approval, coverage, or treatment advice.' ]]),
  'imported': ('Original imported renewal summary', 'imported-summary', [[
   'SUMMARY PROVENANCE: Imported synthetic AI fixture; unverified at intake',
   'AI Current treatment duration: 120 days','AI Current treatment outcome: Improvement reported',
   'AI Signed monitoring report: filed','AI Recorded follow-up date: 2026-12-01',
   'AI Requested medication: Serevanta','AI Diagnosis: Orvena inflammatory syndrome',
   'AI Renewal intake status: Pending supporting records',
   'These unverified assertions are preserved separately from clinical sources.' ]]),
  'lab-supplement': ('Supplemental monitoring report marker', 'laboratory', [[
   'Reported filing date: 2026-12-04', 'Signed monitoring report: filed',
   'This synthetic copy supplies only the documentation filing marker.',
   'There are no test values, real signatures or identifiers in this record.' ]]),
 }),
 ('pa-denied', 'pa-2403', 'SY-003', 'COURSE-SY-019', {
  'order': ('Original medication order', 'order', [[
   'Order issued: 2026-11-29', 'Requested medication: Taluvin',
   'Requesting location: Synthetic Harborside Access Clinic',
   'This is the preserved synthetic request; no dosage or medical direction.' ]]),
  'clinical': ('Treating clinician note', 'clinical', [[
   'Encounter date: 2026-11-28',
   'Block status: the rationale has not been inspected by a specialist.',
   'Specialist rationale opinion: Free-text notes; signed rationale unavailable.',
   'Do not infer an appeal outcome or clinical appropriateness.' ]]),
  'therapy': ('Previous course history', 'therapy', [[
   'History record references: HC-19','Previous medicine: Orunapril',
   'Previous therapy duration: uncertain; check dated course log',
   'The history source does not establish one completed duration.' ]]),
  'pharmacy': ('Dispensing reconciliation', 'pharmacy', [[
   'Reconciliation record references: HC-19', 'Previous medicine: Lathomel',
   'The dispensing label conflicts with the historical source for this course.',
   'A medicine name on the supply ledger does not establish duration or outcome.' ]]),
  'correspondence': ('Original fictional denial letter', 'correspondence', [[
   'Synthetic reference: DEMO-DENIAL-19','Original decision date: 2026-12-03',
   'Previous request status: Denied',
   'Historical determination only. The specific reason is on page 2.' ], [
   'Source header: reason recorded with the original outcome',
   'Denial reason: Previous therapy history incomplete',
   'The treating team can review the cited documentation independently.',
   'No appeal eligibility, deadline, strategy, or outcome is represented.' ]]),
  'policy': ('Fictional post-denial checklist', 'policy', [[
   'POLICY VERSION: PA-DEMO-03 v1', 'Fictional training criteria only. Not a real coverage policy.',
   'R-01 · Requested medication documented in the original order',
   'R-02 · Historical decision status from the original letter',
   'R-03 · Exact prior reason recorded from the original letter',
   'R-04 · One reconciled medicine name for the same previous course',
   'R-05 · Source reports signed report filed; no values inferred',
   'R-06 · At least 90 documented days for the fictional checklist',
   'R-07 · Manual specialist review of signed clinician rationale',
   'This documentation review cannot amend the decision or authorize an appeal.' ]]),
  'imported': ('Original imported denial summary', 'imported-summary', [[
   'SUMMARY PROVENANCE: Imported synthetic AI fixture; unverified at intake',
   'AI Denial reason: Missing laboratory report','AI Previous medicine: Orunapril',
   'AI Signed laboratory report: filed','AI Previous therapy duration: 90 days',
   'AI Specialist rationale opinion: Appeal likely to succeed','AI Requested medication: Taluvin',
   'AI Previous request status: Denied',
   'The unverified original AI statements are retained; the letter is the source record.' ]]),
  'lab-supplement': ('Supplemental lab filing marker', 'laboratory', [[
   'Reported filing date: 2026-12-04', 'Signed laboratory report: filed',
   'This synthetic supplement addresses the laboratory filing field only.',
   'It does not resolve the previous therapy history or change the denial.' ]]),
 }),
)
ROOT.mkdir(parents=True, exist_ok=True)
for name,case,alias,course,files in SCENARIOS:
 for slug,(title,role,pages) in files.items():
  fn=ROOT/(f'{name}-{slug}.pdf')
  c=canvas.Canvas(str(fn),pagesize=(612,792),pageCompression=1,invariant=1)
  c.setTitle('Synthetic '+case+' | '+title)
  c.setAuthor('Evidence | fictional training case')
  for k,body in enumerate(pages,1):
   c.setFillColor(HexColor('#0d2b38')); c.rect(0,718,612,74,fill=1,stroke=0)
   c.setFillColor(HexColor('#ffffff'));c.setFont('Helvetica-Bold',22);c.drawString(48,746,title)
   c.setFillColor(HexColor('#246d61'));c.setFont('Helvetica-Bold',10);c.drawString(48,689,'SYNTHETIC DEMONSTRATION: NO REAL PATIENT DATA')
   c.setFillColor(HexColor('#1e3440'));c.setFont('Helvetica',11)
   headers=['WORKLIST CASE: '+case,'PATIENT ALIAS: '+alias,'SOURCE TYPE: '+role]
   if role in ('therapy','pharmacy'):headers.append('COURSE ID: '+course)
   for i,s in enumerate(headers):c.drawString(48,663-i*20,s)
   c.setStrokeColor(HexColor('#cbdadf'));c.line(48,583,564,583)
   for i,line in enumerate(body):
    assert c.stringWidth(line,'Helvetica',11)<515,(fn,line)
    c.drawString(48,558-i*24,line)
   c.setFillColor(HexColor('#435b67'));c.setFont('Helvetica',9);c.drawString(48,46,'Evidence training records | no clinical or payer use')
   c.drawRightString(564,46,f'Page {k} of {len(pages)}')
   c.showPage()
  c.save()
