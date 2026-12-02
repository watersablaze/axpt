/** Physical foundation vocabulary only. No authority or admission is conferred. */
export const INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 = {
  contractVersion: 1,
  instrumentReference: "KG-FWI-PA-2026-001",
  authorityKey: "KOMAAS_CHAMBER_ENTRY_V1",
  authorityClass: "DELEGATED",
  action: "ENTER_KOMAAS_CHAMBER",
  resourceReference: "/chambers/komaas",
  capability: "VIEW",
  governingActions: {
    issue: "ISSUE_INDIVIDUAL_DELEGATION",
    accept: "ACCEPT_INDIVIDUAL_DELEGATION",
    withdraw: "WITHDRAW_INDIVIDUAL_DELEGATION",
  },
  // Emergency security competence remains unqualified.
  ordinaryWithdrawalMode: "INSTITUTIONAL",
} as const;

/** Selected in 1I; persistence blocked by ida_contract_ck until separately corrected. */
export const INDIVIDUAL_LOE_NOMINATION_V1 = {
  ...INDIVIDUAL_DELEGATION_ACCEPTANCE_V1,
  authorityKey: "KOMAAS_LOE_NOMINATION_V1",
  action: "NOMINATE_LOE_RECIPIENT",
  resourceReference: "french-ward:loe-intake:v1",
  capability: "NOMINATE",
} as const;

export function findIndividualDelegationContract(authorityKey: string) {
  switch (authorityKey) {
    case INDIVIDUAL_DELEGATION_ACCEPTANCE_V1.authorityKey:
      return INDIVIDUAL_DELEGATION_ACCEPTANCE_V1;
    case INDIVIDUAL_LOE_NOMINATION_V1.authorityKey:
      return INDIVIDUAL_LOE_NOMINATION_V1;
    default:
      return null;
  }
}

/** Reserved vocabulary: no generic writer may establish protected competence. */
export function isProtectedIndividualDelegationAuthority(authorityKey: string, action: string): boolean {
  const protectedKeys: readonly string[] = [INDIVIDUAL_DELEGATION_ACCEPTANCE_V1.authorityKey, INDIVIDUAL_LOE_NOMINATION_V1.authorityKey];
  const protectedActions: readonly string[] = [
    INDIVIDUAL_DELEGATION_ACCEPTANCE_V1.action, INDIVIDUAL_LOE_NOMINATION_V1.action,
    ...Object.values(INDIVIDUAL_DELEGATION_ACCEPTANCE_V1.governingActions),
    "REVIEW_LOE_NOMINATION", "ISSUE_LOE_INVITATION", "REVIEW_LOE_SUBMISSION", "REVOKE_LOE_INVITATION", "SEND_LOE",
  ];
  return protectedKeys.includes(authorityKey.trim()) || protectedActions.includes(action.trim()) || protectedActions.includes(authorityKey.trim());
}
