"use client";
import { projectInstitutionalRelationship } from "@/domains/institutions/french-ward/commercial/loe/institutionalRelationshipProjection";
import { useState } from "react";
import { ExpressionReceipt } from "./ReceptionPresentation";
import { InstitutionalRelationship, type CapabilityStanding } from './InstitutionalRelationship';
export function InstitutionalRelationshipSpecimen({ standing = 'dormant' }: { standing?: CapabilityStanding }) {
  return <InstitutionalRelationship specimen properties={projectInstitutionalRelationship({ institution:'Synthetic Mineral Cooperative', membershipStanding:'Synthetic active membership',institutionalQualification:null, representative:{name:'Sample Representative',capacity:'Synthetic representative capacity'}, foundationalRecognition:{edition:'Edition 01 (specimen)',acknowledged:9}, expressions:[{reference:'SPECIMEN-001',standing:'Received for review (specimen)',submittedBy:'Sample Representative'}], correspondence:['Illustrative continuing correspondence'], commercialPreparation:[], chamberStanding:standing })}/>;
}

// Explicitly synthetic, unmounted specimen; no route or recipient access is created.
export function InstitutionalReceptionJourneySpecimen() {
  const [entered, setEntered] = useState(false);
  const [standing, setStanding] = useState<CapabilityStanding>('dormant');
  return <div><p>Synthetic experiential specimen — no operational authorization.</p>{entered ? <><button type="button" onClick={() => setEntered(false)}>Return to specimen receipt</button><label>Specimen Chamber state <select value={standing} onChange={e => setStanding(e.target.value as CapabilityStanding)}><option value="dormant">Dormant</option><option value="qualification">In qualification</option><option value="activated">Activated</option></select></label><InstitutionalRelationshipSpecimen standing={standing}/></> : <ExpressionReceipt receipt={{reference:'SPECIMEN-001',institution:'Synthetic Mineral Cooperative',submittedBy:'Sample Representative'}} onContinue={() => setEntered(true)}/>}</div>;
}
