import { jwtVerify } from 'jose'

import type { SessionPayload, VerifiedSessionPayload } from '@/shared/types/auth'
import {
  isActivePersistedSession,
  type PersistedSessionRecord,
} from './sessionRecordPolicy'

export type SessionLookup = (
  tokenId: string
) => Promise<PersistedSessionRecord | null>

export async function verifySignedPersistedSession(
  token: string,
  signingSecret: Uint8Array,
  lookup: SessionLookup,
  now: Date = new Date(),
): Promise<VerifiedSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, signingSecret, {
      algorithms: ['HS256'],
      clockTolerance: 60,
    })

    if (
      typeof payload.userId !== 'string' ||
      !payload.userId ||
      typeof payload.tokenId !== 'string' ||
      !payload.tokenId ||
      typeof payload.email !== 'string' ||
      !payload.email ||
      typeof payload.tier !== 'string' ||
      !payload.tier ||
      typeof payload.displayName !== 'string' ||
      !payload.displayName
    ) {
      return null
    }

    const session = await lookup(payload.tokenId)

    if (
      !isActivePersistedSession(
        session,
        payload.userId,
        now,
      )
    ) {
      return null
    }

    const id = session?.id
    return {
      ...(payload as unknown as SessionPayload),
      persistedSessionId: typeof id === "string" && id.trim() === id && id.length > 0 ? id : null,
    }
  } catch {
    return null
  }
}
