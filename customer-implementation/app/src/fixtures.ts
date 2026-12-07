import {createCase} from './engine.ts';
import {parsePdf} from './pdf.ts';
export async function fixture(){const response=await fetch(import.meta.env.BASE_URL+'fixtures/clinical-note.pdf');if(!response.ok)throw Error('Synthetic fixture could not be loaded.');const source=await parsePdf('initial','Clinical progress note.pdf',new Uint8Array(await response.arrayBuffer()));return createCase('EV-1042',{id:'duration',original:120,assertion:'The fictional patient completed 120 days of previous therapy.',origin:'Synthetic imported AI finding v1 (no live model)',episode:'E-1042',kind:'therapy-days'},{id:'DEMO-90',version:'1',minimum:90,episode:'E-1042',kind:'therapy-days'},[source]);}

export const updateFixtureUrl=import.meta.env.BASE_URL+'fixtures/updated-note.pdf';
