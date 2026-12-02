-- Candidate only. Installation and execution require separate authorization.
-- Cross-table key, class, instrument and competence are NOT enforced by this CHECK.
BEGIN;
ALTER TABLE "InstrumentDelegationAcceptance"
  DROP CONSTRAINT "ida_contract_ck",
  ADD CONSTRAINT "ida_contract_ck" CHECK (
    "contractVersion" = 1 AND (
      ("action" = 'ENTER_KOMAAS_CHAMBER' AND "resourceReference" = '/chambers/komaas' AND "capability" = 'VIEW')
      OR
      ("action" = 'NOMINATE_LOE_RECIPIENT' AND "resourceReference" = 'french-ward:loe-intake:v1' AND "capability" = 'NOMINATE')
    )
  );
COMMIT;
