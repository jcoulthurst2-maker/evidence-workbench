"""Generate only the wholly fictional PA-2401 original and training PDFs."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
ROOT = Path(__file__).resolve().parents[1] / 'public/worklist'
C = {
 'pa-order': ('Medication order', 'order', [
  ['Request type: Initial authorization', 'Order date: 2026-12-01', 'Requesting location: Synthetic Northstar Access Clinic',
   'Requested medication: Noverafin', 'Order status: signed in this fictional scenario',
   'Medication, clinic, condition and identifiers are made up. No dosing guidance.']]),
 'pa-clinical': ('Specialist progress note', 'clinical', [
  ['Encounter date: 2026-11-30','Diagnosis: Luminara inflammatory syndrome',
   'Visit narrative: Symptoms persisted during the previous course. See the treatment record.',
   'Medical necessity opinion: Narrative only; signed clinician rationale not provided.',
   'Follow-up: Confirm the pharmacy reconciliation and obtain the signed report.']]),
 'pa-therapy': ('Previous therapy record', 'therapy', [
  ['COURSE ID: COURSE-SY-017','Previous medicine: Averemil',
   'Recorded start: 2026-08-01','Recorded end: 2026-09-30',
   'Previous therapy duration: 60 days','Previous therapy outcome: Stopped after limited response',
   'The 60-day duration is recorded by the treating team; do not infer from date math.']]),
 'pa-pharmacy': ('Pharmacy reconciliation', 'pharmacy', [
  ['COURSE ID: COURSE-SY-017','Previous medicine: Veladine','Fill date: 2026-08-01',
   'Dispense record: 30 fictional units dispensed','A dispense record is not proof of course completion.',
   'Medicine name on the pharmacy record is intentionally different from the course log.']]),
 'pa-correspondence': ('Administrative correspondence', 'correspondence', [
  ['Reference: DEMO-RETURN-15','Previous request status: Returned for missing evidence',
   'This fictional return was administrative, not an approval or denial.',
   'Records requested: signed laboratory report and reconciled history.']]),
 'pa-policy': ('Fictional coverage policy', 'policy', [[
   'POLICY VERSION: PA-DEMO-01 v1','Fictional training criteria only. This is not a published payer policy.',
   'R-01 · Requested medication documented in the order',
   'R-02 · Explicit diagnosis in the specialist note',
   'R-03 · At least 90 documented days',
   'R-04 · One reconciled name for the previous therapy',
   'R-05 · Source reports signed report filed; no values inferred',
   'R-06 · Manual specialist review of signed clinician rationale',
   'R-07 · Prior outcome documented by the treating team',
   'R-08 · Previous request status documented',
   'No coverage, clinical appropriateness, approval or submission determination is made.']]),
 'pa-imported-summary': ('Original imported AI summary', 'imported-summary', [[
   'SUMMARY PROVENANCE: Imported synthetic AI fixture; unverified at intake',
   'AI Previous therapy duration: 120 days','AI Previous medicine: Averemil',
   'AI Signed laboratory report: filed','AI Medical necessity opinion: Established by AI',
   'AI Requested medication: Noverafin','AI Diagnosis: Luminara inflammatory syndrome',
   'AI Previous therapy outcome: Stopped after limited response',
   'AI Previous request status: Returned for missing evidence',
   'This original input is preserved. Its claims are not independent evidence.']]),
 'pa-sample-laboratory': ('Supplemental signed laboratory report', 'laboratory', [[
   'Report date: 2026-11-29','Signed laboratory report: filed',
   'Fictional signer: Synthetic laboratory team','Results are not included in this training fixture.',
   'This sample verifies only the report-presence field, never a laboratory value.']]),
}
ROOT.mkdir(parents=True, exist_ok=True)
for name,(title,role,pages) in C.items():
 c=canvas.Canvas(str(ROOT/f'{name}.pdf'),pagesize=(612,792),pageCompression=1,invariant=1)
 c.setTitle('Synthetic PA-2401 | '+title)
 c.setAuthor('Evidence | fictional training case')
 for k,body in enumerate(pages):
  c.setFillColor(HexColor('#0d2b38')); c.rect(0,718,612,74,fill=1,stroke=0)
  c.setFillColor(HexColor('#ffffff'));c.setFont('Helvetica-Bold',22);c.drawString(48,746,title)
  c.setFillColor(HexColor('#246d61'));c.setFont('Helvetica-Bold',10);c.drawString(48,689,'SYNTHETIC DEMONSTRATION: NO REAL PATIENT DATA')
  c.setFillColor(HexColor('#1e3440'));c.setFont('Helvetica',11)
  for i,line in enumerate(['WORKLIST CASE: pa-2401','PATIENT ALIAS: SY-001','SOURCE TYPE: '+role]):
   c.drawString(48,663-i*20,line)
  c.setStrokeColor(HexColor('#cbdadf'));c.line(48,601,564,601)
  for i,line in enumerate(body):
   assert c.stringWidth(line,'Helvetica',11)<515,(name,line)
   c.drawString(48,575-i*24,line)
  c.setFillColor(HexColor('#435b67'));c.setFont('Helvetica',9);c.drawString(48,46,'Evidence training records | no clinical or payer use')
  c.drawRightString(564,46,'Page '+str(k+1))
  c.showPage()
 c.save()
