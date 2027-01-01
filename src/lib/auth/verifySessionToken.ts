import { permitsConventionalSession } from '@/domains/auth/recipientEntrance/sessionPolicy'
import { prisma } from '@/infrastructure/db/prisma'
import { SIGNING_SECRET } from '@/infrastructure/env/secrets'
import type { VerifiedSessionPayload } from '@/shared/types/auth'
import {
  verifySignedPersistedSession,
} from './verifySignedPersistedSession'

export async function verifySessionToken(
  token: string
): Promise<VerifiedSessionPayload | null> {
  const verified = await verifySignedPersistedSession(
    token,
    SIGNING_SECRET,
    async (tokenId) => {
      const session = await prisma.session.findUnique({
        where: { tokenId },
        select: {
          id: true,
          userId: true,
          status: true,
          expiresAt: true,
          invalidatedAt: true,
          endedAt: true,
          authenticationMethod: true,
        },
      })

      if (
        !session ||
        !permitsConventionalSession(
          session.authenticationMethod,
        )
      ) {
        return null
      }

      return session
    },
  )
  return verified?.persistedSessionId ? verified : null
}
