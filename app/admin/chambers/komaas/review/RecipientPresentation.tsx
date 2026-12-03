"use client";

import { useState } from "react";
import { LoeIntakeForm } from "../../../../french-ward/loe-intake/LoeIntakeForm";

export function RecipientPresentation() {
  const [values, setValues] = useState<Record<string, string>>({});
  return <LoeIntakeForm
    context={{
      id: "LOE-PREVIEW",
      organization: "Example institution",
      commodity: "Natural resources",
      coordinationSource: "Komaas Chamber",
      partnership: "the Komaas–French-Ward partnership",
    }}
    values={values}
    onChange={setValues}
  />;
}
