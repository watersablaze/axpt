"use client";

import { INTAKE_PROGRAM_OPTIONS } from "@/domains/institutions/french-ward/commercial/intakeCommodityCategories";


import { useEffect, useMemo, useState } from "react";

type RepresentativeOption = {
  id: string;
  code: string;
  name: string;
  program: string | null;
  status: string;
};

type Props = {
  representatives: RepresentativeOption[];
};

const programOptions = INTAKE_PROGRAM_OPTIONS;

function buildQuery(params: Record<string, string>) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    const trimmed = value.trim();

    if (trimmed) {
      searchParams.set(key, trimmed);
    }
  });

  return searchParams.toString();
}

export default function RepresentativeLinkBuilder({ representatives }: Props) {
  const [origin, setOrigin] = useState("");
  const [selectedRepresentativeId, setSelectedRepresentativeId] = useState("");
  const [referralCode, setReferralCode] = useState("FW-REP-001");
  const [representativeName, setRepresentativeName] = useState("");
  const [program, setProgram] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const selectedRepresentative = useMemo(
    () =>
      representatives.find(
        (representative) => representative.id === selectedRepresentativeId,
      ),
    [representatives, selectedRepresentativeId],
  );

  useEffect(() => {
    if (!selectedRepresentative) {
      return;
    }

    setReferralCode(selectedRepresentative.code);
    setRepresentativeName(selectedRepresentative.name);
    setProgram(selectedRepresentative.program || "");
  }, [selectedRepresentative]);

  const publicQuery = buildQuery({
    ref: referralCode,
    rep: representativeName,
    program,
  });

  const adminQuery = buildQuery({
    ref: referralCode,
  });

  const publicLink = `${origin}/french-ward/transaction-intake${
    publicQuery ? `?${publicQuery}` : ""
  }`;

  const adminFilterLink = `${origin}/admin/transaction-intakes${
    adminQuery ? `?${adminQuery}` : ""
  }`;

  async function copyToClipboard(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);

      window.setTimeout(() => {
        setCopied(null);
      }, 1800);
    } catch {
      setCopied("Unable to copy");
    }
  }

  return (
    <div className="rounded border border-gray-800 bg-black p-4">
      <div className="mb-4 grid gap-2">
        <span className="text-xs uppercase tracking-[0.18em] text-gray-500">
          Registry Representative
        </span>
        <select
          value={selectedRepresentativeId}
          onChange={(event) => setSelectedRepresentativeId(event.target.value)}
          className="rounded border border-gray-700 bg-black px-3 py-2 text-sm text-white"
        >
          <option value="">Manual entry / no registry selection</option>
          {representatives.map((representative) => (
            <option key={representative.id} value={representative.id}>
              {representative.code} · {representative.name}
              {representative.status === "PAUSED" ? " · PAUSED" : ""}
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500">
          Selecting a registry record fills the code, name, and program below.
          Fields remain editable for one-off links.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="grid gap-2">
          <span className="text-xs uppercase tracking-[0.18em] text-gray-500">
            Referral Code
          </span>
          <input
            value={referralCode}
            onChange={(event) => setReferralCode(event.target.value)}
            placeholder="FW-REP-001"
            className="rounded border border-gray-700 bg-black px-3 py-2 text-sm text-white"
          />
        </label>

        <label className="grid gap-2">
          <span className="text-xs uppercase tracking-[0.18em] text-gray-500">
            Representative Name
          </span>
          <input
            value={representativeName}
            onChange={(event) => setRepresentativeName(event.target.value)}
            placeholder="Representative Name"
            className="rounded border border-gray-700 bg-black px-3 py-2 text-sm text-white"
          />
        </label>

        <label className="grid gap-2">
          <span className="text-xs uppercase tracking-[0.18em] text-gray-500">
            Program
          </span>
          <select
            value={program}
            onChange={(event) => setProgram(event.target.value)}
            className="rounded border border-gray-700 bg-black px-3 py-2 text-sm text-white"
          >
            <option value="">Select category / programme</option>
            {program && !(programOptions as readonly string[]).includes(program) ? <option value={program}>{program}</option> : null}
            {programOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded border border-gray-800 bg-gray-950 p-3">
          <p className="text-xs uppercase tracking-[0.18em] text-gray-500">
            Public Intake Link
          </p>
          <p className="mt-2 break-all font-mono text-xs text-gray-300">
            {publicLink}
          </p>
          <button
            type="button"
            onClick={() => copyToClipboard("Public intake link", publicLink)}
            className="mt-3 rounded border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-500/20"
          >
            Copy Intake Link
          </button>
        </div>

        <div className="rounded border border-gray-800 bg-gray-950 p-3">
          <p className="text-xs uppercase tracking-[0.18em] text-gray-500">
            Admin Referral Filter
          </p>
          <p className="mt-2 break-all font-mono text-xs text-gray-300">
            {adminFilterLink}
          </p>
          <button
            type="button"
            onClick={() =>
              copyToClipboard("Admin referral filter", adminFilterLink)
            }
            className="mt-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            Copy Filter Link
          </button>
        </div>
      </div>

      {copied ? (
        <p className="mt-3 text-xs text-emerald-300">{copied} copied.</p>
      ) : null}
    </div>
  );
}
