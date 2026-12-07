"use client";

import { useState } from "react";
import type { LoePresentationContext } from "./loePresentationContract";
import {
  LOE_DECLARATION_VERSION,
  LOE_ETHICAL_TITLE,
  LOE_ETHICAL_PARAGRAPHS,
  LOE_CLOSING_DECLARATION,
  LOE_ETHICAL_AFFIRMATION,
  loeParticipationStatement,
  LOE_NON_BINDING_DECLARATION,
} from "./loeEthicalDeclaration";
import { validateLoeParticulars } from "@/domains/institutions/french-ward/commercial/loe/validateLoeParticulars";
import styles from "./loe-intake.module.css";

type Choice = Readonly<{
  code: string;
  label: string;
}>;

type Field = Readonly<{
  key: string;
  label: string;
  required?: boolean;
  multiline?: boolean;
  multiple?: boolean;
  options?: readonly Choice[];
}>;

function choices(
  entries: readonly (readonly [string, string])[]
): Choice[] {
  return entries.map(([code, label]) => ({ code, label }));
}

const sections: readonly {
  title: string;
  fields: readonly Field[];
}[] = [
  {
    title: "Institution & Representation",
    fields: [
      { key: "legalName", label: "Name of institution", required: true },
      { key: "jurisdiction", label: "Country of registration", required: true },
      { key: "registration", label: "Registration number, if available" },
      { key: "representative", label: "Representative's full name", required: true },
      { key: "position", label: "Position in the institution", required: true },
      { key: "email", label: "Email address", required: true },
      { key: "telephone", label: "Telephone / WhatsApp" },
      {
        key: "authority", label: "Your authority",
        required: true, multiple: true,
        options: choices([
          ["REPRESENT", "Represent the institution"],
          ["NEGOTIATE", "Discuss commercial terms"],
          ["SIGN", "Sign agreements"],
        ]),
      },
    ],
  },
  {
    title: "Purpose & Intention",
    fields: [
      {
        key: "mission",
        label: "What is the main purpose of your institution?",
        required: true, multiline: true,
      },
      {
        key: "objectives",
        label: "What do you seek to achieve through this relationship?",
        required: true, multiple: true,
        options: choices([
          ["MARKETS", "Access to international markets"],
          ["CONTINUITY", "Long-term commercial relationships"],
          ["LOCAL_DEVELOPMENT", "Local economic development"],
          ["PRODUCTION", "Processing and production development"],
          ["OTHER", "Other"],
        ]),
      },
      {
        key: "intention",
        label: "Additional intentions",
        multiline: true,
      },
    ],
  },
  {
    title: "Resources & Supply",
    fields: [
      {
        key: "capacity",
        label: "What is your institution's role?",
        required: true, multiple: true,
        options: choices([
          ["OWNER", "Resource owner"],
          ["PRODUCER", "Mining / production"],
          ["SUPPLIER", "Authorized supplier"],
          ["PROCESSOR", "Processing / refinery"],
          ["REPRESENTATIVE", "Commercial representative"],
          ["OTHER", "Other"],
        ]),
      },
      {
        key: "classification",
        label: "Resource or service classification",
        required: true,
        options: choices([
          ["ROUGH", "Natural rough diamonds"],
          ["POLISHED", "Natural polished diamonds"],
          ["LAB_GROWN", "Laboratory-grown diamonds"],
          ["OTHER_NATURAL_RESOURCE", "Other natural resource"],
          ["TO_CONFIRM", "To be confirmed"],
          ["SERVICES_ONLY", "Services only"],
        ]),
      },
      { key: "quantity", label: "Quantity available, if known (carats for diamonds)" },
      { key: "origin", label: "Country of origin, if known" },
      { key: "location", label: "Current location of resources" },
      {
        key: "supply",
        label: "Supply availability",
        options: choices([
          ["NOW", "Available now"],
          ["UPON_AGREEMENT", "Available upon agreement"],
          ["CONTINUING", "Continuing supply"],
          ["DISCUSS", "To be discussed"],
        ]),
      },
    ],
  },
  {
    title: "Ownership & Documents",
    fields: [
      {
        key: "ownership",
        label: "What is your relationship to the resources?",
        required: true,
        options: choices([
          ["OWN", "We own the resources"],
          ["AUTHORIZED", "We are authorized by the owner"],
          ["PROCESSING", "We provide processing services"],
          ["DISCUSS", "Other — to be discussed"],
        ]),
      },
      {
        key: "documents",
        label: "Which documents are available?",
        required: true, multiple: true,
        options: choices([
          ["REGISTRATION", "Company registration"],
          ["AUTHORITY", "Representative authorization"],
          ["LICENCE", "Mining or trading licence"],
          ["OWNERSHIP", "Ownership documents"],
          ["CUSTODY", "Custody / SKR documents"],
          ["CERTIFICATES", "Resource certificates or assays"],
          ["EXPORT", "Export documents"],
          ["PREPARING", "Documents in preparation"],
          ["TO_CONFIRM", "Document availability to be confirmed"],
        ]),
      },
    ],
  },
  {
    title: "Commercial Readiness",
    fields: [
      {
        key: "readiness",
        label: "Current commercial readiness",
        required: true,
        options: choices([
          ["READY", "Ready to advance"],
          ["PREPARING_RESOURCES", "Preparing resources for commercialization"],
          ["PREPARING_DOCUMENTS", "Preparing supporting documents"],
          ["PREPARING", "Preparing resources and documents"],
        ]),
      },
      {
        key: "valuationStatus",
        label: "Has a valuation been established?",
        required: true,
        options: choices([
          ["YES", "Yes, a valuation is available"],
          ["PREPARING", "A valuation is in preparation"],
          ["NOT_YET", "Not yet established"],
          ["NOT_APPLICABLE", "Not applicable — services only"],
        ]),
      },
      {
        key: "valuation",
        label: "Estimated value and currency (optional)",
      },
      {
        key: "additional",
        label: "Additional considerations (optional)",
        multiline: true,
      },
    ],
  },
];

type Props = Readonly<{
  context: LoePresentationContext;
  values: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
  recipientEmail?: string;
  protectedSubmit?: (particulars: Record<string, string>) => Promise<void>;
}>;

export function LoeIntakeForm({
  context, values, onChange, protectedSubmit, recipientEmail,
}: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [reopenRequired, setReopenRequired] = useState(false);
  const [active, setActive] = useState(0);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [declarationOpen, setDeclarationOpen] = useState(true);

  function openArticle(index: number) {
    setActive(index);
    setDirectoryOpen(false);
    setDeclarationOpen(false);
  }

  function read(key: string) {
    if (key === "email" && recipientEmail) return recipientEmail;
    return values[key] ??
      (key === "legalName" ? context.organization : "");
  }

  const affirmations = [
    "ethicalAffirmation",
    "accuracyAffirmation",
    "nonBindingAffirmation",
  ];

  function update(key: string, value: string) {
    const next = { ...values, [key]: value };

    if (!affirmations.includes(key)) {
      for (const affirmation of affirmations)
        next[affirmation] = "false";
    }

    if (key === "valuationStatus" && value !== "YES")
      delete next.valuation;

    if (key === "classification") {
      delete next.valuationStatus;
      delete next.valuation;
    }

    if (key === "classification" && value === "SERVICES_ONLY") {
      delete next.quantity;
      delete next.origin;
      delete next.location;
      delete next.supply;
    }

    onChange(next);
  }

  function selectedCodes(key: string): string[] {
    return read(key).split("|").filter(Boolean);
  }

  function toggleChoice(key: string, code: string) {
    const current = selectedCodes(key);
    update(
      key,
      (current.includes(code)
        ? current.filter(item => item !== code)
        : [...current, code]
      ).join("|")
    );
  }

  function visible(field: Field) {
    if (field.key === "valuation")
      return read("valuationStatus") === "YES";

    if (
      read("classification") === "SERVICES_ONLY" &&
      ["quantity", "origin", "location", "supply"].includes(field.key)
    ) return false;

    return true;
  }

  function required(field: Field) {
    return Boolean(field.required);
  }

  function validField(field: Field) {
    if (!visible(field)) return true;

    const text = read(field.key).trim();

    if (!text) return !required(field);

    if (field.key === "valuationStatus") {
      const services =
        read("classification") === "SERVICES_ONLY";

      if (services)
        return text === "NOT_APPLICABLE";

      if (text === "NOT_APPLICABLE")
        return false;
    }

    if (field.key === "email")
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

    if (field.key === "quantity")
      return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) && Number(text) > 0;

    if (field.options) {
      const selected = field.multiple
        ? selectedCodes(field.key)
        : [text];

      return selected.length > 0 &&
        selected.every(code =>
          field.options?.some(option => option.code === code)
        );
    }

    return true;
  }

  function displayValue(field: Field) {
    if (!field.options)
      return read(field.key) || "Not provided";

    return selectedCodes(field.key).map(code =>
      field.options?.find(option => option.code === code)?.label
      ?? code
    ).join(", ") || "Not provided";
  }

  const sectionCompletion = sections.map(section =>
    section.fields.every(validField)
  );

  const complete = sectionCompletion.every(Boolean);

  const affirmed = affirmations.every(
    key => read(key) === "true"
  );

  const payload = { ...values, legalName: read("legalName"), email: read("email") };
  const validation = validateLoeParticulars(payload);
  const ready = complete && affirmed && validation.ok;
  const fieldLabels = new Map(sections.flatMap(section => section.fields.map(field => [field.key, field.label] as const)));

  const completion = [
    ...sectionCompletion,
    complete && affirmed,
  ];

  const completed = completion.filter(Boolean).length;

  const outstanding = sections[active]
    ? sections[active].fields.filter(field => !validField(field))
    : [];

  const guidance = [
    "Provide the details of your institution and the individual authorized to represent it.",
    "Share the purpose of your institution and what you seek to achieve through the commercialization of your resources.",
    "Provide details of the resources or services your institution is prepared to offer.",
    "Indicate your relationship to the resources and the documents currently available.",
    "Indicate your readiness to advance within the established commercial framework.",
    "Review your final register and affirm the institutional declarations.",
  ];

  return <div className={styles.root}>
    <div className={styles.mobileInstitution}>
      <strong>{context.organization}</strong>
      <span>
        {completed} of 6 articles complete
      </span>
      <progress
        value={completed}
        max={6}
        aria-label="Completed articles"
      />
    </div>
    <header className={styles.header}>
      <p>FRENCH-WARD, INC. / COMMERCIAL INTAKE</p>
      <h2>Letter of Expression</h2>
      <span>Ethical Commercialization & Resource Development</span>
      <small>V1 / 2026 · Commercial intake</small>
    </header>

    <section className={styles.declaration}
      data-open={declarationOpen ? "true" : "false"}>
      <button type="button"
        className={styles.preambleToggle}
        aria-expanded={declarationOpen}
        aria-controls="loe-preamble"
        onClick={() => setDeclarationOpen(open => !open)}>
        <span>
          <small>FOUNDATIONAL DECLARATION</small>
          <strong>{LOE_ETHICAL_TITLE}</strong>
          {!declarationOpen ? <small className={styles.closedCaption}>
            French-Ward · Ethical Commercialization
          </small> : null}
        </span>
        <span aria-hidden="true">{declarationOpen ? "−" : "+"}</span>
      </button>
      <div
        id="loe-preamble"
        className={styles.declarationPassage}
        aria-hidden={!declarationOpen}>
        <div className={styles.declarationInner}>
          {LOE_ETHICAL_PARAGRAPHS.map(paragraph =>
            <p key={paragraph}>{paragraph}</p>
          )}
          <p>{loeParticipationStatement(context.partnership)}</p>
          <small className={styles.declarationEdition}>
            ETHICAL COMMERCIALIZATION · EDITION 02
          </small>
        </div>
      </div>
    </section>

    <aside className={styles.identity}
      aria-label="Instrument companion"
      data-mobile-open={companionOpen}>
      <button
        type="button"
        className={styles.mobileCompanionToggle}
        aria-expanded={companionOpen}
        aria-controls="loe-companion-content"
        onClick={() => setCompanionOpen(open => !open)}
      >
        <span>Instrument guidance</span>
        <span aria-hidden="true">
          {companionOpen ? "−" : "+"}
        </span>
      </button>
      <div
        id="loe-companion-content"
        className={styles.companionContent}
      >
      <p className={styles.railLabel}>INSTRUMENT COMPANION</p>
      <strong>{context.organization}</strong>
      <span>Introduced through {context.coordinationSource}</span>

      <div className={styles.railRule} />

      <p className={styles.railLabel}>COMPLETION</p>
      <div className={styles.progressNumber}>
        {completed} <small>/ 6 articles</small>
      </div>
      <progress
        className={styles.progress}
        aria-label="Completed articles"
        value={completed}
        max={6}
      />

      <div className={styles.railRule} />

      <p className={styles.railLabel}>ARTICLE GUIDANCE</p>
      <p className={styles.guidance}>{guidance[active]}</p>

      {outstanding.length > 0 ? <>
        <p className={styles.railLabel}>PARTICULARS TO COMPLETE</p>
        <ul className={styles.outstanding}>
          {outstanding.map(field =>
            <li key={field.key}>{field.label}</li>
          )}
        </ul>
      </> : null}

      {active === 5 && !affirmed ? <p className={styles.guidance}>
        Review and confirm the final declarations.
      </p> : null}

      <div className={styles.railRule} />
      <p className={styles.railLabel}>COMMERCIAL CONTEXT</p>
      <span>{context.commodity}</span>
      {context.indicatedQuantity !== undefined ?
        <span>Proposed quantity · {context.indicatedQuantity.toLocaleString("en-US")} ct</span>
        : null}
      </div>
    </aside>

    <nav className={styles.steps}
      aria-label="LOE intake sections"
      data-mobile-open={directoryOpen}>
      <button
        type="button"
        className={styles.mobileDirectoryToggle}
        aria-expanded={directoryOpen}
        aria-controls="loe-article-directory"
        onClick={() => setDirectoryOpen(open => !open)}
      >
        <span>
          <small>
            ARTICLE {String(active + 1).padStart(2, "0")} OF 06
          </small>
          <strong>
            {active === 5
              ? "Final Register"
              : sections[active].title}
          </strong>
        </span>
        <span aria-hidden="true">
          {directoryOpen ? "−" : "+"}
        </span>
      </button>
      <div
        id="loe-article-directory"
        className={styles.articleDirectory}
      >
      {[...sections.map(s => s.title), "Final Register"]
        .map((title, index) =>
          <button key={title} type="button"
            aria-current={active === index ? "step" : undefined}
            onClick={() => openArticle(index)}>
            {String(index + 1).padStart(2, "0")} · {title}
          </button>
        )}
      </div>
    </nav>

    {active < sections.length ?
      <section className={styles.section}>
        <h3>{sections[active].title}</h3>
        {active === 4 && context.partnership ?
          <p className={styles.partnershipNote}>
            Through {context.partnership}, we seek to advance
            the responsible commercialization of your institution's
            resources.
          </p> : null}

        {sections[active].fields.filter(visible).map(field =>
          field.multiple ?
            <fieldset key={field.key} className={styles.choiceGroup}>
              <legend>
                {field.label}{required(field) ? " *" : ""}
              </legend>
              {field.options?.map(option =>
                <label key={option.code}>
                  <input
                    type="checkbox"
                    checked={selectedCodes(field.key).includes(option.code)}
                    onChange={() => toggleChoice(field.key, option.code)}
                  />
                  <span>{option.label}</span>
                </label>
              )}
            </fieldset>
          :
            <label key={field.key}>
              <span>{field.label}{required(field) ? " *" : ""}</span>
              {field.key === "valuationStatus" ?
                <small className={styles.fieldExplanation}>
                  A valuation is an estimate of the monetary
                  value of your resources, based on their
                  quantity, quality and commercial assessment.
                  It is not necessarily your selling price.
                </small>
              : null}
              {field.options ?
                <select
                  value={read(field.key)}
                  aria-required={required(field)}
                  onChange={e => update(field.key, e.target.value)}>
                  <option value="">Select</option>
                  {field.options.filter(option => {
                    if (field.key !== "valuationStatus")
                      return true;

                    const services =
                      read("classification") === "SERVICES_ONLY";

                    return services
                      ? option.code === "NOT_APPLICABLE"
                      : option.code !== "NOT_APPLICABLE";
                  }).map(option =>
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  )}
                </select>
              : field.multiline ?
                <textarea
                  rows={2}
                  value={read(field.key)}
                  aria-required={required(field)}
                  onChange={e => update(field.key, e.target.value)}
                />
              :
                <input
                  value={read(field.key)}
                  aria-required={required(field)}
                  type={field.key === "email" ? "email" : "text"}
                  readOnly={field.key === "email" && Boolean(recipientEmail)}
                  inputMode={field.key === "quantity" ? "decimal" : undefined}
                  onChange={e => update(field.key, e.target.value)}
                />
              }
            </label>
        )}
      </section>
    :
      <section className={styles.section}>
        <div className={styles.registerHeading}>
          <p className={styles.registerEyebrow}>ARTICLE 06</p>
          <h3>Final Register</h3>
          <p>
            Review your institutional expression and
            confirm the declarations below.
          </p>
        </div>

        <div className={styles.registerIdentity}>
          <div>
            <small>INSTITUTION</small>
            <strong>
              {read("legalName") || context.organization}
            </strong>
          </div>
          <div>
            <small>REPRESENTATIVE</small>
            <span>
              {read("representative") || "To be completed"}
            </span>
          </div>
          <div>
            <small>COMMERCIAL CONTEXT</small>
            <span>{context.commodity}</span>
          </div>
          <div>
            <small>REGISTER PROGRESSION</small>
            <span>
              {sectionCompletion.filter(Boolean).length} of 5
              articles complete
            </span>
          </div>
        </div>

        <div className={styles.finalRegister}>
          <p className={styles.registerEyebrow}>
            REGISTER OF PARTICULARS
          </p>

          {sections.map((section, index) =>
            <details
              key={section.title}
              className={styles.registerArticle}
            >
              <summary>
                <span className={styles.registerNumber}>
                  {String(index + 1).padStart(2, "0")}
                </span>

                <strong>{section.title}</strong>

                <span
                  className={styles.registerStanding}
                  data-complete={sectionCompletion[index]}
                >
                  {sectionCompletion[index]
                    ? "Complete"
                    : "Incomplete"}
                </span>
              </summary>

              <div className={styles.registerDetails}>
                <dl className={styles.registerValues}>
                  {section.fields
                    .filter(visible)
                    .filter(field =>
                      read(field.key).trim().length > 0 ||
                      required(field)
                    )
                    .map(field =>
                      <div key={field.key}>
                        <dt>{field.label}</dt>

                        <dd data-missing={!validField(field)}>
                          {read(field.key).trim()
                            ? displayValue(field)
                            : "To be completed"}

                          {read(field.key).trim() &&
                            !validField(field)
                            ? " — review required"
                            : ""}
                        </dd>
                      </div>
                    )}
                </dl>

                <button
                  type="button"
                  onClick={() => openArticle(index)}
                >
                  Edit article
                </button>
              </div>
            </details>
          )}
        </div>

        <p className={styles.registerEyebrow}>
          INSTITUTIONAL AFFIRMATION
        </p>

        <label className={styles.affirmation}>
          <input type="checkbox"
            checked={read("ethicalAffirmation") === "true"}
            onChange={e =>
              update("ethicalAffirmation", String(e.target.checked))
            } />
          <span>{LOE_ETHICAL_AFFIRMATION}</span>
        </label>

        <label className={styles.affirmation}>
          <input type="checkbox"
            checked={read("accuracyAffirmation") === "true"}
            onChange={e =>
              update("accuracyAffirmation", String(e.target.checked))
            } />
          <span>{LOE_CLOSING_DECLARATION}</span>
        </label>

        <label className={styles.affirmation}>
          <input type="checkbox"
            checked={read("nonBindingAffirmation") === "true"}
            onChange={e =>
              update("nonBindingAffirmation", String(e.target.checked))
            } />
          <span>{LOE_NON_BINDING_DECLARATION}</span>
        </label>

        <p role="status">
          {!protectedSubmit ? "Preview · Sample particulars only" :
            submitting ? "Submitting…" : ready ? "Ready to submit" : "Review the required particulars and affirmations."}
        </p>

        {protectedSubmit && complete && affirmed && !validation.ok && <ul aria-label="Particulars to review">
          {validation.issues.map(issue => <li key={issue.field + issue.code}>
            Review {fieldLabels.get(issue.field) ?? "the institutional affirmations"}.
          </li>)}
        </ul>}
        {protectedSubmit && <button className={styles.submitLoe} type="button"
          disabled={!ready || submitting || reopenRequired}
          onClick={async () => {
            if (!ready || submitting || reopenRequired) return;
            setSubmitting(true);
            setSubmissionError(null);
            try { await protectedSubmit(payload); }
            catch (error) {
              const message = error instanceof Error ? error.message : "Contact your reviewer before trying again.";
              setReopenRequired(!message.startsWith("Review the particulars"));
              setSubmissionError(message);
            } finally { setSubmitting(false); }
          }}>
          {submitting ? "Submitting…" : "Submit Letter of Expression"}
        </button>}
        {submissionError && <p role="alert">{submissionError}</p>}
        {protectedSubmit && !submissionError && <small>A persistent receipt appears after acceptance.</small>}
      </section>
    }

    <div className={styles.navigation}>
      <button type="button" disabled={active === 0}
        onClick={() => setActive(n => n - 1)}>
        Previous
      </button>
      <span>{active + 1} / 6</span>
      <button type="button" disabled={active === 5}
        onClick={() => openArticle(active + 1)}>
        Continue
      </button>
    </div>

    <footer>
      {LOE_DECLARATION_VERSION}
      {!protectedSubmit && " · Presentation preview. Use sample information."}
    </footer>
  </div>;
}
