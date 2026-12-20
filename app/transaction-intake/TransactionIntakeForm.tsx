"use client";

import { FormEvent, useMemo, useState } from "react";
import styles from "./transaction-intake.module.css";
import { COMMODITY_CATEGORIES } from "@/domains/institutions/french-ward/commercial/intakeCommodityCategories";

type Props = {
  readOnly?: boolean;
  interactivePreview?: boolean;
  initialReferralCode?: string;
  initialRepresentativeName?: string;
  initialProgram?: string;
};

type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "success"; reference: string }
  | { status: "error"; message: string };

const roleOptions = [
  "Buyer",
  "Buyer Representative",
  "Buyer Mandate",
  "Intermediary",
  "Consultant",
  "Other",
];

const programOptions: readonly string[] = COMMODITY_CATEGORIES;

const transactionPurposeOptions = [
  "Trial Purchase",
  "Spot Purchase",
  "Initial Tranche / Continuing Supply",
  "Recurring Supply",
  "Other",
];

const deliveryPathwayOptions = [
  "CIP / Carriage and Insurance Paid To",
  "FOB / Buyer-coordinated export",
  "CIF / Cost, Insurance and Freight",
  "FCA / Free Carrier",
  "EXW / Ex Works",
  "DAP / Delivered at Place",
  "Local refinery delivery",
  "Local facility delivery",
  "Local collection / handover",
  "To be determined with French-Ward",
  "Other",
];

const assayPostureOptions = [
  "Final assay at receiving refinery",
  "Independent assay before delivery",
  "Source assay with receiving verification",
  "Inspection / quality verification at receiving facility",
  "Independent inspection before delivery",
  "Not applicable",
  "To be determined",
  "Other",
];

const settlementPathwayOptions = [
  "Direct settlement",
  "Escrow-controlled settlement",
  "Documentary credit (letter of credit)",
  "Other proposed arrangement",
  "To be determined",
];

const settlementRailOptions = [
  "Bank transfer",
  "Digital asset",
  "Bank transfer + digital asset",
  "To be determined",
  "Other",
];

const financialCapacityOptions = [
  "Available upon request",
  "Subject to coordination",
  "Unavailable at present",
];

function inputValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function checked(formData: FormData, key: string) {
  return formData.get(key) === "on";
}

export default function TransactionIntakeForm({
  readOnly = false,
  interactivePreview = false,
  initialReferralCode = "",
  initialRepresentativeName = "",
  initialProgram = "",
}: Props) {
  const [submitState, setSubmitState] = useState<SubmitState>({
    status: "idle",
  });

  const referredProgram = initialProgram === "Bafoula Cooperative" ? "French-Ward Gold" : initialProgram;
  const [buyerName, setBuyerName] = useState("");
  const [
    buyerRepresentativeName,
    setBuyerRepresentativeName,
  ] = useState("");

  const [
    continuingSupplyIntent,
    setContinuingSupplyIntent,
  ] = useState("");

  const [settlementRail, setSettlementRail] =
    useState("");

  const [
    additionalSettlementAuthorityRequired,
    setAdditionalSettlementAuthorityRequired,
  ] = useState("");

  const sourceUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.href;
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || interactivePreview) return;

    const form = event.currentTarget;
    const formData = new FormData(form);

    const submittedBuyerName =
      inputValue(formData, "buyerName");

    const externalParticipantName = inputValue(
      formData,
      "externalParticipantName",
    );

    const externalParticipants = externalParticipantName
      ? [
          {
            name: externalParticipantName,
            organization: inputValue(
              formData,
              "externalParticipantOrganization",
            ),
            role: inputValue(formData, "externalParticipantRole"),
            email: inputValue(formData, "externalParticipantEmail"),
          },
        ]
      : [];

    const authorityLabels = [
      checked(formData, "authorityToRepresent")
        ? "Authorized to represent"
        : "",
      checked(formData, "authorityToNegotiate")
        ? "Authorized to negotiate"
        : "",
      checked(formData, "authorityToSign")
        ? "Authorized signatory"
        : "",
      inputValue(formData, "authorityOther"),
    ].filter(Boolean);

    const readinessLabels = [
      checked(formData, "incorporationRecordAvailable")
        ? "Certificate / incorporation record available"
        : "",
      checked(formData, "kybRecordAvailable")
        ? "KYB / corporate information available"
        : "",
      checked(formData, "representativeIdAvailable")
        ? "Representative identification available"
        : "",
      checked(formData, "authorityDocumentAvailable")
        ? "Mandate / authority documentation available"
        : "",
    ].filter(Boolean);

    const transactionPurpose = inputValue(
      formData,
      "transactionPurpose",
    );

    const deliveryPathway = inputValue(
      formData,
      "deliveryPathway",
    );

    const settlementPathway = inputValue(
      formData,
      "settlementPathway",
    );

    const settlementRail = inputValue(
      formData,
      "settlementRail",
    );

    const payload = {
      /* Existing canonical intake fields */

      submitterName: inputValue(formData, "submitterName"),
      submitterEmail: inputValue(formData, "submitterEmail"),
      submitterPhone: inputValue(formData, "submitterPhone"),
      submitterCompany: inputValue(formData, "submitterCompany"),
      submitterCountry: inputValue(formData, "submitterCountry"),
      submitterRole: inputValue(formData, "submitterRole"),

      representedPartyType: "Buyer",
      representedPartyName: submittedBuyerName,
      authorizationStatus: authorityLabels.join(", "),

      program: inputValue(formData, "program"),

      transactionType: transactionPurpose,
      commodity: inputValue(formData, "commodity"),
      quantity: inputValue(formData, "quantity"),
      trialQuantity: inputValue(formData, "trialQuantity"),
      monthlyQuantity: inputValue(formData, "recurringQuantity"),

      origin: inputValue(formData, "origin"),
      destination: inputValue(formData, "destination"),

      deliveryTerms: deliveryPathway,

      settlementMethod: [
        settlementPathway,
        settlementRail,
      ]
        .filter(Boolean)
        .join(" / "),

      expectedTimeline: inputValue(
        formData,
        "transactionWindow",
      ),

      buyerName: submittedBuyerName,
      sellerName: "",

      refineryPreference: inputValue(
        formData,
        "refineryPreference",
      ),

      financialReadiness: inputValue(
        formData,
        "financialCapacityStatus",
      ),

      documentsAvailable: readinessLabels.join(", "),

      supportingNotes: [
        inputValue(formData, "buyerRequirements"),
        inputValue(formData, "specialComplianceDetail"),
      ]
        .filter(Boolean)
        .join("\n\n"),

      referralCode: inputValue(formData, "referralCode"),

      referredByName:
        inputValue(formData, "referredByName") ||
        initialRepresentativeName,

      referredByCompany: inputValue(
        formData,
        "referredByCompany",
      ),

      referredByEmail: inputValue(
        formData,
        "referredByEmail",
      ),

      referredByPhone: "",

      referredByRole: inputValue(
        formData,
        "referredByRole",
      ),

      referralConfirmed: false,
      compensationExpectation: "",

      declarationAccuracy: checked(
        formData,
        "declarationAccuracy",
      ),

      declarationNoObligation: checked(
        formData,
        "declarationNoObligation",
      ),

      declarationNoCommission: checked(
        formData,
        "declarationNoCommission",
      ),

      sourceUrl,

      /* V4 — Counterparty Identity */

      buyerRegistrationNumber: inputValue(
        formData,
        "buyerRegistrationNumber",
      ),

      buyerCountryOfIncorporation: inputValue(
        formData,
        "buyerCountryOfIncorporation",
      ),

      buyerRegisteredAddress: inputValue(
        formData,
        "buyerRegisteredAddress",
      ),

      buyerBusinessAddress: inputValue(
        formData,
        "buyerBusinessAddress",
      ),

      buyerCorporateEmail: inputValue(
        formData,
        "buyerCorporateEmail",
      ),

      buyerCorporatePhone: inputValue(
        formData,
        "buyerCorporatePhone",
      ),

      buyerRepresentativeName: inputValue(
        formData,
        "buyerRepresentativeName",
      ),

      buyerRepresentativeTitle: inputValue(
        formData,
        "buyerRepresentativeTitle",
      ),

      buyerRepresentativeEntity: inputValue(
        formData,
        "buyerRepresentativeEntity",
      ),

      buyerRepresentativeEmail: inputValue(
        formData,
        "buyerRepresentativeEmail",
      ),

      buyerRepresentativePhone: inputValue(
        formData,
        "buyerRepresentativePhone",
      ),

      buyerRepresentativeRelationship: inputValue(
        formData,
        "buyerRepresentativeRelationship",
      ),

      authorityToRepresent: checked(
        formData,
        "authorityToRepresent",
      ),

      authorityToNegotiate: checked(
        formData,
        "authorityToNegotiate",
      ),

      authorityToSign: checked(
        formData,
        "authorityToSign",
      ),

      authorityOther: inputValue(
        formData,
        "authorityOther",
      ),

      externalParticipants,

      /* V4 — Transaction Profile */

      requestedPurity: inputValue(
        formData,
        "requestedPurity",
      ),

      transactionPurpose,

      transactionWindow: inputValue(
        formData,
        "transactionWindow",
      ),

      continuingSupplyIntent: inputValue(
        formData,
        "continuingSupplyIntent",
      ),

      recurringQuantity: inputValue(
        formData,
        "recurringQuantity",
      ),

      recurringFrequency: inputValue(
        formData,
        "recurringFrequency",
      ),

      desiredTerm: inputValue(
        formData,
        "desiredTerm",
      ),

      destinationStatus: inputValue(
        formData,
        "destinationStatus",
      ),

      buyerRequirements: inputValue(
        formData,
        "buyerRequirements",
      ),

      /* V4 — Delivery / Assay */

      deliveryPathway,

      deliveryPoint: inputValue(
        formData,
        "deliveryPoint",
      ),

      buyerRepresentativesPresent: inputValue(
        formData,
        "buyerRepresentativesPresent",
      ),

      buyerRepresentative1: inputValue(
        formData,
        "buyerRepresentative1",
      ),

      buyerRepresentative2: inputValue(
        formData,
        "buyerRepresentative2",
      ),

      refineryJurisdiction: inputValue(
        formData,
        "refineryJurisdiction",
      ),

      assayPosture: inputValue(
        formData,
        "assayPosture",
      ),

      additionalAssayRequirements: inputValue(
        formData,
        "additionalAssayRequirements",
      ),

      /* V4 — Settlement */

      settlementPathway,
      settlementRail,

      settlementCurrencyAsset: inputValue(
        formData,
        "settlementCurrencyAsset",
      ),

      settlementTimingRequirement: inputValue(
        formData,
        "settlementTimingRequirement",
      ),

      bankMessageFormat: inputValue(
        formData,
        "bankMessageFormat",
      ),

      digitalAsset: inputValue(
        formData,
        "digitalAsset",
      ),

      digitalAssetNetwork: inputValue(
        formData,
        "digitalAssetNetwork",
      ),

      additionalSettlementAuthorityRequired:
        inputValue(
          formData,
          "additionalSettlementAuthorityRequired",
        ),

      additionalSettlementAuthorityDetail:
        inputValue(
          formData,
          "additionalSettlementAuthorityDetail",
        ),

      financialCapacityStatus: inputValue(
        formData,
        "financialCapacityStatus",
      ),

      /* V4 — Readiness */

      incorporationRecordAvailable: checked(
        formData,
        "incorporationRecordAvailable",
      ),

      kybRecordAvailable: checked(
        formData,
        "kybRecordAvailable",
      ),

      representativeIdAvailable: checked(
        formData,
        "representativeIdAvailable",
      ),

      authorityDocumentAvailable: checked(
        formData,
        "authorityDocumentAvailable",
      ),

      specialComplianceRequirements: inputValue(
        formData,
        "specialComplianceRequirements",
      ),

      specialComplianceDetail: inputValue(
        formData,
        "specialComplianceDetail",
      ),

      /* V4 — Authorized Submission */

      authorizedSubmitterEntity: inputValue(
        formData,
        "authorizedSubmitterEntity",
      ),

      authorizedSubmitterRepresentative: inputValue(
        formData,
        "authorizedSubmitterRepresentative",
      ),

      authorizedSubmitterPosition: inputValue(
        formData,
        "authorizedSubmitterPosition",
      ),

      authorizedSubmissionDate: inputValue(
        formData,
        "authorizedSubmissionDate",
      ),
    };

    if (
      !payload.submitterName ||
      !payload.submitterEmail ||
      !payload.submitterRole
    ) {
      setSubmitState({
        status: "error",
        message:
          "Please provide the name, email, and capacity of the person submitting this intake.",
      });
      return;
    }

    if (!payload.buyerName) {
      setSubmitState({
        status: "error",
        message:
          "Please identify the principal purchasing entity.",
      });
      return;
    }

    if (payload.settlementPathway === "Other proposed arrangement" && !payload.settlementTimingRequirement) {
      setSubmitState({status: "error", message: "Please describe the other proposed settlement arrangement in Payment timing and conditions."});
      return;
    }

    if (
      !payload.declarationAccuracy ||
      !payload.declarationNoObligation ||
      !payload.declarationNoCommission
    ) {
      setSubmitState({
        status: "error",
        message:
          "Please confirm all required submission declarations.",
      });
      return;
    }

    setSubmitState({ status: "submitting" });

    try {
      const response = await fetch(
        "/french-ward/transaction-intake/submit",
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const data = await response
        .json()
        .catch(() => null);

      if (!response.ok || !data?.ok) {
        setSubmitState({
          status: "error",
          message:
            data?.error ||
            `Unable to submit transaction intake. Server returned ${response.status}.`,
        });
        return;
      }

      const reference = data?.intake?.reference;

      if (!reference) {
        setSubmitState({
          status: "error",
          message:
            "The intake was submitted but no reference was returned.",
        });
        return;
      }

      setSubmitState({
        status: "success",
        reference,
      });
    } catch (error) {
      console.error(
        "[transaction-intake:submit]",
        error,
      );

      setSubmitState({
        status: "error",
        message:
          "Unable to submit transaction intake. Please try again or contact French-Ward.",
      });
    }
  }

  if (submitState.status === "success") {
    return (
      <section className={styles.successCard}>
        <p className={styles.stageCode}>
          Submission Received
        </p>

        <h2>
          Transaction intake received for review.
        </h2>

        <p>
          Retain the following controlled intake
          reference:
        </p>

        <div className={styles.reference}>
          {submitState.reference}
        </div>

        <p className={styles.muted}>
          Status: Submitted for Review. Receipt does
          not constitute acceptance, allocation,
          contract formation, mandate recognition,
          commission recognition, or confirmation of
          supply.
        </p>
      </section>
    );
  }

  return (
    <form
      className={styles.form}
      onSubmit={onSubmit}
    >
      <fieldset disabled={readOnly && !interactivePreview} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {/* 01 — IDENTITY */}

      <section
        className={styles.section}
        id="counterparty"
      >
        <header className={styles.sectionHeader}>
          <span>01</span>

          <div>
            <h2>Identity &amp; Representation</h2>
          </div>
        </header>

        <div className={styles.instrumentNotice}>
          <p>
            This instrument records preliminary
            commercial intent for internal review and
            transaction qualification.
          </p>

          <p>
            Submission does not reserve commodity,
            establish allocation, confirm commercial
            terms, create agency or mandate authority,
            recognize compensation rights, guarantee
            supply, or constitute a definitive
            agreement.
          </p>
        </div>

        <h3 className={styles.subheading}>Person submitting</h3>
        <p className={styles.helper}>Enter your own details. You may be the Buyer, a representative or another disclosed participant. Submission does not make you the Buyer’s signatory.</p>
        <div className={styles.grid}>
          <label>
            Person submitting — full name *
            <input
              name="submitterName"
              required
            />
          </label>

          <label>
            Position / title
            <input name="authorizedSubmitterPosition" />
          </label>

          <label>
            Submitter email *
            <input
              name="submitterEmail"
              type="email"
              required
            />
          </label>

          <label>
            Telephone / WhatsApp
            <input name="submitterPhone" />
          </label>

          <label>
            Capacity of person submitting *
            <select
              name="submitterRole"
              required
              defaultValue=""
            >
              <option
                value=""
                disabled
              >
                Select role
              </option>

              {roleOptions.map((role) => (
                <option
                  key={role}
                  value={role}
                >
                  {role === "Buyer" ? "Buyer officer / principal" : role === "Buyer Representative" ? "Authorized buyer representative" : role === "Buyer Mandate" ? "Buyer mandate holder" : role}
                </option>
              ))}
            </select>
          </label>

          <label>
            Submitter’s organization
            <input name="submitterCompany" />
          </label>

          <label>
            Country / jurisdiction
            <input name="submitterCountry" />
          </label>

        </div>

        <h3 className={styles.subheading}>
          Purchasing Entity
        </h3>

        <div className={styles.grid}>
          <label className={styles.wide}>
            Full legal name *
            <input
              name="buyerName"
              required
              value={buyerName}
              onChange={(event) =>
                setBuyerName(event.target.value)
              }
            />
            <span className={styles.fieldHelp}>
              Enter the purchasing entity exactly as it
              appears in its corporate or registration
              records.
            </span>
          </label>

          <label>
            Registration / incorporation number
            <input name="buyerRegistrationNumber" />
          </label>

          <label>
            Country of incorporation
            <input name="buyerCountryOfIncorporation" />
          </label>

          <label className={styles.wide}>
            Registered address
            <input name="buyerRegisteredAddress" />
          </label>

          <label className={styles.wide}>
            Business address (if different)
            <input name="buyerBusinessAddress" />
          </label>

          <label>
            Corporate email
            <input
              name="buyerCorporateEmail"
              type="email"
            />
          </label>

          <label>
            Corporate telephone
            <input name="buyerCorporatePhone" />
          </label>
        </div>

        <details className={styles.optionalGroup}>
          <summary>Buyer Representative <span>Optional</span></summary>
          <div className={styles.optionalContent}>
        <p className={styles.helper}>Identify the individual authorized by the Buyer, if known. This may differ from the introducer or submitter.</p>

        <div className={styles.grid}>
          <label>
            Full legal name
            <input
              name="buyerRepresentativeName"
              value={buyerRepresentativeName}
              onChange={(event) =>
                setBuyerRepresentativeName(
                  event.target.value,
                )
              }
            />
          </label>

          <label>
            Position / title
            <input name="buyerRepresentativeTitle" />
          </label>

          <label>
            Represented entity
            <input name="buyerRepresentativeEntity" />
          </label>

          <label>
            Relationship to Buyer
            <input name="buyerRepresentativeRelationship" />
          </label>

          <label>
            Email
            <input
              name="buyerRepresentativeEmail"
              type="email"
            />
          </label>

          <label>
            Telephone / WhatsApp
            <input name="buyerRepresentativePhone" />
          </label>
        </div>

        <div className={styles.choiceBlock}>
          <p className={styles.choiceLabel}>
            Declared Representative Authority
          </p>

          <p className={styles.choiceHelp}>
            Select only the capacities actually held by the representative. These are separate declarations, not verified authority.
          </p>

          <div className={styles.checkboxGrid}>
            <label className={styles.checkbox}>
              <input
                name="authorityToRepresent"
                type="checkbox"
              />
              Authorized to represent purchasing
              entity
            </label>

            <label className={styles.checkbox}>
              <input
                name="authorityToNegotiate"
                type="checkbox"
              />
              Authorized to negotiate commercial
              terms
            </label>

            <label className={styles.checkbox}>
              <input
                name="authorityToSign"
                type="checkbox"
              />
              Authorized signatory
            </label>
          </div>

          <label>
            Other authority / limitation
            <input name="authorityOther" />
          </label>
        </div>

          </div>
        </details>
        <details className={styles.optionalGroup}>
          <summary>Additional Participant <span>Optional</span></summary>
          <div className={styles.optionalContent}>

        <p className={styles.helper}>
          Identify a mandate, introducer, advisor,
          consultant, external coordinator, or other
          material participant if applicable.
        </p>

        <div className={styles.grid}>
          <label>
            Full name
            <input name="externalParticipantName" />
          </label>

          <label>
            Organization
            <input name="externalParticipantOrganization" />
          </label>

          <label>
            Role / capacity
            <input name="externalParticipantRole" />
          </label>

          <label>
            Email
            <input
              name="externalParticipantEmail"
              type="email"
            />
          </label>
        </div>
          </div>
        </details>
        <details className={styles.optionalGroup} open={Boolean(initialReferralCode || initialRepresentativeName)} id="status">
          <summary>Referral <span>Optional</span></summary>
          <div className={styles.optionalContent}>
        <p className={styles.helper}>Identify who introduced the opportunity. Record the Buyer and its representative separately above.</p>
        <div className={styles.grid}>
          <label>
            Referral code
            <input
              name="referralCode"
              defaultValue={initialReferralCode}
            />
          </label>

          <label>
            Introduced by — full name
            <input
              name="referredByName"
              defaultValue={
                initialRepresentativeName
              }
            />
          </label>

          <label>
            Introducer organization
            <input name="referredByCompany" />
          </label>

          <label>
            Introducer email
            <input
              name="referredByEmail"
              type="email"
            />
          </label>

          <label>
            Relationship to opportunity
            <input
              name="referredByRole"
              placeholder="Introducer, mandate, coordinator..."
            />
          </label>
        </div>
          </div>
        </details>
      </section>

      {/* 02 — PURCHASE */}

      <section
        className={styles.section}
        id="transaction"
      >
        <header className={styles.sectionHeader}>
          <span>02</span>

          <div>
            <h2>Purchase Requirements</h2>
          </div>
        </header>

        <div className={styles.grid}>
          <label>
            Commodity category
            <select
              name="program"
              defaultValue={referredProgram}
            >
              <option value="">
                Select category
              </option>

              {referredProgram && !programOptions.includes(referredProgram) ? <option value={referredProgram}>{referredProgram} (referred program)</option> : null}
              {programOptions.map((program) => (
                <option
                  key={program}
                  value={program}
                >
                  {program}
                </option>
              ))}
            </select>
          </label>

          <label>
            Commodity
            <input
              name="commodity"
              placeholder="Specify commodity"
            />
          </label>

          <label>
            Grade / specification
            <input
              name="requestedPurity"
              placeholder="Quality, purity or grade"
            />
          </label>

          <label>
            Proposed purchase quantity
            <input
              name="quantity"
              placeholder="Quantity and unit"
            />
          </label>

          <label>
            Initial shipment / trial quantity
            <input
              name="trialQuantity"
              placeholder="Quantity and unit, if applicable"
            />
          </label>

          <label>
            Transaction purpose
            <select
              name="transactionPurpose"
              defaultValue=""
            >
              <option value="">
                Select purpose
              </option>

              {transactionPurposeOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
          </label>

          <label>
            Preferred commencement
            <input
              name="transactionWindow"
              placeholder="Immediate, 7 days, 30 days..."
            />
            <span className={styles.fieldHelp}>
              State the buyer's realistic intended
              timing for initial execution or progression.
            </span>
          </label>

          <label>
            Preferred origin (if applicable)
            <input name="origin" />
          </label>

          <label>
            Continuing supply
            <select
              name="continuingSupplyIntent"
              value={continuingSupplyIntent}
              onChange={(event) =>
                setContinuingSupplyIntent(
                  event.target.value,
                )
              }
            >
              <option value="">
                Select status
              </option>
              <option value="Yes">
                Yes
              </option>
              <option value="No">
                No
              </option>
              <option value="Under consideration">
                Under consideration
              </option>
            </select>
            <span className={styles.fieldHelp}>
              Select Yes or Under consideration if the
              proposed relationship may continue beyond
              the initial transaction.
            </span>
          </label>

          {(continuingSupplyIntent === "Yes" ||
            continuingSupplyIntent ===
              "Under consideration") && (
            <div className={styles.conditionalGroup}>
              <p className={styles.conditionalLabel}>
                Continuing Supply Profile
              </p>

              <div className={styles.conditionalGrid}>
                <label>
                  Recurring quantity
                  <input
                    name="recurringQuantity"
                    placeholder="Quantity and unit per shipment"
                  />
                </label>

                <label>
                  Frequency
                  <input
                    name="recurringFrequency"
                    placeholder="Monthly, quarterly..."
                  />
                </label>

                <label>
                  Desired term
                  <input
                    name="desiredTerm"
                    placeholder="Example: 12 months"
                  />
                </label>
              </div>
            </div>
          )}

          <label className={styles.wide}>
            Additional purchase requirements
            <textarea
              name="buyerRequirements"
              placeholder="Proposed price or pricing basis, specifications or other requirements"
              rows={3}
            />
          </label>
        </div>
      </section>

      {/* 03 — DELIVERY */}

      <section
        className={styles.section}
        id="delivery"
      >
        <header className={styles.sectionHeader}>
          <span>03</span>

          <div>
            <h2>Delivery &amp; Quality Verification</h2>
          </div>
        </header>

        <p className={styles.helper}>
          Describe the preferred delivery and quality verification arrangements, where applicable.
        </p>

        <div className={styles.grid}>
          <label className={styles.wide}>
            Preferred delivery terms
            <select
              name="deliveryPathway"
              defaultValue=""
            >
              <option value="">
                Select delivery terms
              </option>

              {deliveryPathwayOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
            <span className={styles.fieldHelp}>Identify the named place or port below. Proposed terms remain subject to agreement.</span>
          </label>

          <label>
            Destination
            <input name="destination" />
          </label>

          <label>
            Destination status
            <input
              name="destinationStatus"
              placeholder="Confirmed, proposed, TBD..."
            />
            <span className={styles.fieldHelp}>
              Indicate whether the receiving destination
              or facility is confirmed, proposed, or
              still under evaluation.
            </span>
          </label>

          <label className={styles.wide}>
            Named delivery location
            <input name="deliveryPoint" />
          </label>

          <label>
            Buyer attendance required?
            <select
              name="buyerRepresentativesPresent"
              defaultValue=""
            >
              <option value="">
                Select
              </option>
              <option value="Yes">
                Yes
              </option>
              <option value="No">
                No
              </option>
              <option value="To be confirmed">
                To be confirmed
              </option>
            </select>
          </label>

          <label>
            Representative 1
            <input name="buyerRepresentative1" />
          </label>

          <label>
            Representative 2
            <input name="buyerRepresentative2" />
          </label>

          <label>
            Preferred receiving / verification facility
            <input name="refineryPreference" />
          </label>

          <label>
            Facility jurisdiction
            <input name="refineryJurisdiction" />
          </label>

          <label className={styles.wide}>
            Quality verification procedure
            <select
              name="assayPosture"
              defaultValue=""
            >
              <option value="">
                Select verification procedure
              </option>

              {assayPostureOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className={styles.wide}>
            Additional verification requirements
            <textarea
              name="additionalAssayRequirements"
              rows={4}
            />
          </label>
        </div>
      </section>

      {/* 04 — SETTLEMENT */}

      <section
        className={styles.section}
        id="settlement"
      >
        <header className={styles.sectionHeader}>
          <span>04</span>

          <div>
            <h2>Financial Arrangements</h2>
          </div>
        </header>

        <p className={styles.helper}>
          Describe the proposed payment and settlement arrangements. Selection does not constitute acceptance by French-Ward.
        </p>

        <div className={styles.grid}>
          <label>
            Proposed settlement arrangement
            <select
              name="settlementPathway"
              defaultValue=""
            >
              <option value="">
                Select arrangement
              </option>

              {settlementPathwayOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
          </label>

          <label>
            Payment method
            <select
              name="settlementRail"
              value={settlementRail}
              onChange={(event) =>
                setSettlementRail(event.target.value)
              }
            >
              <option value="">
                Select method
              </option>

              {settlementRailOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
            <span className={styles.fieldHelp}>
              How payment is expected to be made.
            </span>
          </label>

          <label>
            Settlement currency / asset
            <input
              name="settlementCurrencyAsset"
              placeholder="USD, USDT..."
            />
          </label>

          <label>
            Payment timing and conditions
            <input name="settlementTimingRequirement" placeholder="Payment stage, timing, conditions, or other proposed arrangement" />
            <span className={styles.fieldHelp}>State when payment is proposed and any conditions. If selecting “Other proposed arrangement,” describe it here. Do not enter bank account numbers or wallet addresses.</span>
          </label>

          <label>
            Bank message / payment format
            <input
              name="bankMessageFormat"
              placeholder="MT103, ISO 20022 pacs.008..."
            />
          </label>

          {(settlementRail === "Digital asset" ||
            settlementRail ===
              "Bank transfer + digital asset") && (
            <div className={styles.conditionalGroup}>
              <p className={styles.conditionalLabel}>
                Digital asset details
              </p>

              <div className={styles.conditionalGrid}>
                <label>
                  Digital asset
                  <input
                    name="digitalAsset"
                    placeholder="USDT, USDC..."
                  />
                </label>

                <label>
                  Blockchain / network
                  <input
                    name="digitalAssetNetwork"
                    placeholder="Ethereum, Tron..."
                  />
                </label>
              </div>
            </div>
          )}

          <label>
            Third-party settlement approval required?
            <select
              name="additionalSettlementAuthorityRequired"
              value={
                additionalSettlementAuthorityRequired
              }
              onChange={(event) =>
                setAdditionalSettlementAuthorityRequired(
                  event.target.value,
                )
              }
            >
              <option value="">
                Select
              </option>
              <option value="Yes">
                Yes
              </option>
              <option value="No">
                No
              </option>
              <option value="Unknown">
                Unknown
              </option>
            </select>
            <span className={styles.fieldHelp}>
              Examples include a bank, escrow manager,
              custodian, refinery, treasury authority,
              or other required approver.
            </span>
          </label>

          {additionalSettlementAuthorityRequired ===
            "Yes" && (
            <label className={styles.wide}>
              Additional settlement authority /
              institution
              <input
                name="additionalSettlementAuthorityDetail"
              />
            </label>
          )}

          <label className={styles.wide}>
            Evidence of financial capacity
            <select
              name="financialCapacityStatus"
              defaultValue=""
            >
              <option value="">
                Select status
              </option>

              {financialCapacityOptions.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                ),
              )}
            </select>
            <span className={styles.fieldHelp}>
              This records whether evidence of financial
              capacity can be made available during
              review. It does not request transfer of
              funds through this form.
            </span>
          </label>
        </div>
      </section>

      {/* 05 — READINESS */}

      <section
        className={styles.section}
        id="readiness"
      >
        <header className={styles.sectionHeader}>
          <span>05</span>

          <div>
            <h2>Documentary Readiness</h2>
          </div>
        </header>

        <p className={styles.helper}>
          Select records that can be provided during review. Availability does not indicate verification or approval. Additional records may be requested.
        </p>

        <div className={styles.checkboxGrid}>
          <label className={styles.checkbox}>
            <input
              name="incorporationRecordAvailable"
              type="checkbox"
            />
            Certificate / incorporation record
            available
          </label>

          <label className={styles.checkbox}>
            <input
              name="kybRecordAvailable"
              type="checkbox"
            />
            Corporate information / KYB available
          </label>

          <label className={styles.checkbox}>
            <input
              name="representativeIdAvailable"
              type="checkbox"
            />
            Authorized representative ID available
          </label>

          <label className={styles.checkbox}>
            <input
              name="authorityDocumentAvailable"
              type="checkbox"
            />
            Mandate / authority documentation
            available
          </label>
        </div>

        <div className={styles.grid}>
          <label>
            Special compliance requirements
            <input
              name="specialComplianceRequirements"
              placeholder="Banking, customs, import, refinery..."
            />
          </label>

          <label className={styles.wide}>
            Compliance / documentary detail
            <textarea
              name="specialComplianceDetail"
              rows={5}
            />
          </label>
        </div>
      </section>

      {/* 06 — SUBMISSION */}

      <section
        className={styles.section}
        id="submission"
      >
        <header className={styles.sectionHeader}>
          <span>06</span>

          <div>
            <h2>Review &amp; Submission</h2>
          </div>
        </header>

        <p className={styles.helper}>Review the recorded Buyer and representative before confirming your declarations.</p>

        <div className={styles.grid}>
          <label>
            Buyer entity — as entered
            <input
              name="authorizedSubmitterEntity"
              value={buyerName}
              readOnly
            />
            <span className={styles.fieldHelp}>
              The purchasing entity, not necessarily your organization.
            </span>
          </label>

          <label>
            Buyer representative — as entered
            <input
              name="authorizedSubmitterRepresentative"
              value={buyerRepresentativeName}
              readOnly
            />
            <span className={styles.fieldHelp}>
              The Buyer’s representative, who may differ from the submitter.
            </span>
          </label>

          <label>
            Submission date
            <input
              name="authorizedSubmissionDate"
              type="date"
            />
          </label>
        </div>

        <div className={styles.declarations}>
          <h3 className={styles.declarationHeading}>Confirm your declarations</h3>
          <label className={styles.checkbox}>
            <input
              name="declarationAccuracy"
              type="checkbox"
              required
            />
            I confirm that the information supplied
            through this instrument is accurate to the
            best of my knowledge and that my authority
            or relationship to the proposed transaction
            has been accurately represented.
          </label>

          <label className={styles.checkbox}>
            <input
              name="declarationNoObligation"
              type="checkbox"
              required
            />
            I understand that this submission is a
            preliminary commercial intake only and
            does not create acceptance, allocation,
            contract formation, mandate recognition,
            agency authority, confirmation of supply,
            or obligation by French-Ward, Inc.
          </label>

          <label className={styles.checkbox}>
            <input
              name="declarationNoCommission"
              type="checkbox"
              required
            />
            I understand that disclosure of referral,
            mandate, representative, or external-party
            information does not itself establish or
            guarantee compensation, commission, or
            mandate rights.
          </label>
        </div>
      </section>

      {submitState.status === "error" && (
        <div className={styles.error}>
          {submitState.message}
        </div>
      )}

      <div className={styles.submitArea}>
        <div>
          <p className={styles.stageCode}>
            Controlled Intake / V4
          </p>
          <p className={styles.submitNote}>
            Submission places this instrument into
            French-Ward preliminary commercial review.
          </p>
        </div>

        <button
          className={styles.submit}
          type="submit"
          disabled={
            readOnly || interactivePreview || submitState.status === "submitting"
          }
        >
          {submitState.status === "submitting"
            ? "Submitting..."
            : "Submit for Review"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
