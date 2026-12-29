import {
  loadPrincipalUserWithClient,
} from "../loadPrincipalUserWithClient";

import {
  resolveInstitutionalAccessWithClient,
} from "../../institutional-access/resolveInstitutionalAccessWithClient";

import type {
  RecipientAuthorityResolver,
} from "./transactionalAdapter";

type AuthorityClient =
  Parameters<RecipientAuthorityResolver>[0];

type AuthorityInput =
  Parameters<RecipientAuthorityResolver>[1];

export type RecipientAuthorizationBinding = Readonly<{
  institutionalGrantId: string;
  publicationAuthorityId: string | null;
}>;

export type AttributedRecipientAuthorityResolver = (
  client: AuthorityClient,
  input: AuthorityInput & {
    expectedAuthorization?: RecipientAuthorizationBinding;
  },
) => Promise<RecipientAuthorizationBinding | null>;

export type ProfilePublicationVerifier = (
  client: AuthorityClient,
  now: Date,
) => Promise<{ authorityId: string } | null>;

import {
  permitsRestrictedProfileAudience,
  resolveProfileEntranceResource,
} from "./profileAuthority";

export function createAttributedProfileRecipientAuthority(
  verifyEdition04: ProfilePublicationVerifier,
): AttributedRecipientAuthorityResolver {
  return async (
    client: AuthorityClient,
    input: AuthorityInput & {
      expectedAuthorization?: RecipientAuthorizationBinding;
    },
  ): Promise<RecipientAuthorizationBinding | null> => {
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
      ) return null;

      const identity =
        await loadPrincipalUserWithClient(
          client,
          input.userId,
        );

      if (
        !identity ||
        identity.id !== input.userId ||
        identity.email !== input.email
      ) return null;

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
      ) return null;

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

      if (!permitted) return null;

      const expected = input.expectedAuthorization;

      if (expected && (
        !expected.institutionalGrantId ||
        expected.institutionalGrantId.trim() !==
          expected.institutionalGrantId ||
        (
          expected.publicationAuthorityId !== null &&
          (
            !expected.publicationAuthorityId ||
            expected.publicationAuthorityId.trim() !==
              expected.publicationAuthorityId
          )
        )
      )) return null;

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
          grantId: expected?.institutionalGrantId,
        });

      if (!access.allowed) return null;

      if (
        input.destination ===
        "/french-ward/profile/edition-04"
      ) {
        const publication = await verifyEdition04(
          client,
          input.now,
        );

        if (!publication?.authorityId) return null;

        if (expected &&
          expected.publicationAuthorityId !==
            publication.authorityId
        ) return null;

        return {
          institutionalGrantId: access.grant.id,
          publicationAuthorityId: publication.authorityId,
        };
      }

      if (expected &&
        expected.publicationAuthorityId !== null
      ) return null;

      return {
        institutionalGrantId: access.grant.id,
        publicationAuthorityId: null,
      };
    } catch {
      return null;
    }
  };
}
