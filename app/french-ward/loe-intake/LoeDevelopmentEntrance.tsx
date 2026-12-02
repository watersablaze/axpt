"use client";

import { useState } from "react";
import { LoeIntakeForm } from "./LoeIntakeForm";
import type { LoePresentationContext } from "./loePresentationContract";

export function LoeDevelopmentEntrance({
  context,
}: {
  context: LoePresentationContext;
}) {
  const [values, setValues] =
    useState<Record<string, string>>({});

  return <LoeIntakeForm
    context={context}
    values={values}
    onChange={setValues}
  />;
}
