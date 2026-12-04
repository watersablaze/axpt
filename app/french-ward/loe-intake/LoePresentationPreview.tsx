"use client";

import { useState } from "react";
import { LoeIntakeForm } from "./LoeIntakeForm";

export function LoePresentationPreview({ organization = "Example institution" }: { organization?: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  return <LoeIntakeForm
    context={{
      id: "LOE-PREVIEW",
      organization,
      commodity: "Natural resources",
      coordinationSource: "Komaas Chamber",
      partnership: "the Komaas–French-Ward partnership",
    }}
    values={values}
    onChange={setValues}
  />;
}
