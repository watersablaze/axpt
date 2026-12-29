import {
  loadPrincipalUserWithClient,
} from "../loadPrincipalUserWithClient";

import {
  resolveInstitutionalSignInEligibility,
} from "../resolveInstitutionalSignInEligibility";

import {
  resolveInstitutionalAccessWithClient,
} from "../../institutional-access/resolveInstitutionalAccessWithClient";

import {
  projectFrenchWardInstitutionalProfile,
} from "../../institutions/french-ward/projectFrenchWardInstitutionalProfile";

import {
  edition04,
} from "../../institutions/french-ward/profileEdition04/composition";

import type {
  RecipientAuthorityResolver,
} from "./transactionalAdapter";

type AuthorityClient =
  Parameters<RecipientAuthorityResolver>[0];

type AuthorityInput =
  Parameters<RecipientAuthorityResolver>[1];

export type ProfilePublicationVerifier = (
  client: AuthorityClient,
  now: Date,
) => Promise<boolean>;

export function permitsRestrictedProfileAudience(input: {
  isAdmin: boolean;
  roles: string[];
  permissions: string[];
  frenchWardGoverningStanding?: {
    status: string;
    endedAt?: Date | null;
  } | null;
  frenchWardInstitutionalParticipant?: {
    status: string;
    endedAt?: Date | null;
  } | null;
  representativeProgramParticipants: Array<{
    standing: string;
  }>;
}): boolean {
  if (input.isAdmin !== false) return false;

  // Initial restricted Profile adoption is visitor-only.
  // Unknown or newly introduced active roles fail closed.
  if (
    input.roles.length !== 0 ||
    input.permissions.length !== 0
  ) return false;

  return !resolveInstitutionalSignInEligibility(
    input,
  ).eligible;
}

export function resolveProfileEntranceResource(
  destination: string,
) {
  if (destination === "/french-ward/profile") {
    const profile =
      projectFrenchWardInstitutionalProfile();

    return {
      scope: "PROFILE_VIEW" as const,
      resourceReference: profile.reference,
      resourceVersion: profile.version,
    };
  }

  if (
    destination ===
    "/french-ward/profile/edition-04"
  ) {
    return {
      scope: "PROFILE_VIEW" as const,
      resourceReference:
        edition04.resource.resourceReference,
      resourceVersion:
        edition04.resource.resourceVersion,
    };
  }

  return null;
}

export function createProfileRecipientAuthority(
  verifyEdition04: ProfilePublicationVerifier,
): RecipientAuthorityResolver {
  return async (
    client: AuthorityClient,
    input: AuthorityInput,
  ): Promise<boolean> => {
    try {
      const resource =
        resolveProfileEntranceResource(
          input.destination,
        );

      if (
        !resource ||
        !input.userId ||
        !input.email ||
        input.email !==
          input.email.trim().toLowerCase() ||
        !Number.isFinite(input.now.getTime())
      ) return false;

      const identity =
        await loadPrincipalUserWithClient(
          client,
          input.userId,
        );

      if (
        !identity ||
        identity.id !== input.userId ||
        identity.email !== input.email
      ) return false;

      const standing =
        await client.user.findUnique({
          where: { id: input.userId },
          select: {
            email: true,
            isAdmin: true,
            frenchWardGoverningOfficer: {
              select: {
                status: true,
                endedAt: true,
              },
            },
            frenchWardInstitutionalParticipant: {
              select: {
                status: true,
                endedAt: true,
              },
            },
          },
        });

      if (
        !standing ||
        standing.email !== input.email
      ) return false;

      const permitted =
        permitsRestrictedProfileAudience({
          isAdmin: standing.isAdmin,
          roles: identity.userRoles.map(
            item => item.role.key,
          ),
          permissions: identity.userRoles.flatMap(
            item => item.role.rolePermissions.map(
              entry => entry.permission.key,
            ),
          ),
          frenchWardGoverningStanding:
            standing.frenchWardGoverningOfficer,
          frenchWardInstitutionalParticipant:
            standing.frenchWardInstitutionalParticipant,
          representativeProgramParticipants:
            identity.representativeProgramParticipants,
        });

      if (!permitted) return false;

      const access =
        await resolveInstitutionalAccessWithClient({
          client,
          identity: {
            userId: input.userId,
            email: input.email,
          },
          ...resource,
          action: "VIEW",
          now: input.now,
        });

      if (!access.allowed) return false;

      if (
        input.destination ===
        "/french-ward/profile/edition-04"
      ) {
        return (
          await verifyEdition04(
            client,
            input.now,
          )
        ) === true;
      }

      return true;
    } catch {
      return false;
    }
  };
}
