import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { decodeJwt, jwtVerify } from 'jose'

import { prisma } from '@/infrastructure/db/prisma'
import { SIGNING_SECRET } from '@/infrastructure/env/secrets'
import { SESSION_COOKIE_NAME } from '@/shared/constants/cookies'
import { isSameOriginMutation } from '@/domains/auth/isSameOriginMutation'
import { RECIPIENT_CONFIRMATION_COOKIE } from '@/domains/auth/recipientEntrance/confirmationResponse'
import { verifyRecipientSessionEnvelope } from '@/domains/auth/recipientEntrance/sessionSigning'
import { containRecipientSession } from '@/domains/auth/recipientEntrance/sessionContainment'
import { permitsConventionalSession } from '@/domains/auth/recipientEntrance/sessionPolicy'

export const runtime = 'nodejs'

async function retireConventional(token: string | undefined) {
  if (!token) return
  // Match the canonical persisted-session verifier's signature and time policy.
  let claims
  try {
    claims = (await jwtVerify(token, SIGNING_SECRET, {
      algorithms: ['HS256'], clockTolerance: 60,
    })).payload
  } catch {
    return
  }
  if (typeof claims.userId !== 'string' || !claims.userId ||
      typeof claims.tokenId !== 'string' || !claims.tokenId) return

  // Inspect the exact persisted conventional record separately from JWT
  // verification; a database error must not look like an absent credential.
  const session = await prisma.session.findUnique({
    where: { tokenId: claims.tokenId },
    select: {
      id: true, userId: true, authenticationMethod: true,
      invalidatedAt: true, endedAt: true, status: true,
    },
  })
  if (!session) return
  if (session.userId !== claims.userId ||
      !permitsConventionalSession(session.authenticationMethod)) {
    throw new Error('CONVENTIONAL_SESSION_BINDING_MISMATCH')
  }
  if (session.invalidatedAt !== null || session.endedAt !== null ||
      session.status !== 'active') return

  const now = new Date()
  const changed = await prisma.session.updateMany({
    where: {
      id: session.id, tokenId: claims.tokenId, userId: claims.userId,
      authenticationMethod: session.authenticationMethod,
      invalidatedAt: null, endedAt: null, status: 'active',
    },
    data: { status: 'invalidated', invalidatedAt: now, endedAt: now },
  })
  if (changed.count !== 1) {
    const retained = await prisma.session.findUnique({
      where: { id: session.id },
      select: { invalidatedAt: true, endedAt: true, status: true },
    })
    if (retained && retained.invalidatedAt === null &&
        retained.endedAt === null && retained.status === 'active') {
      throw new Error('CONVENTIONAL_SESSION_RETIREMENT_INCOMPLETE')
    }
  }
}

async function retireRecipient(token: string | undefined) {
  if (!token) return
  if (!await verifyRecipientSessionEnvelope(token, SIGNING_SECRET)) return
  // Decode only the exact envelope whose signature and claims just passed.
  const claims = decodeJwt(token)
  if (typeof claims.userId !== 'string' ||
      typeof claims.tokenId !== 'string' ||
      typeof claims.email !== 'string') throw new Error('RECIPIENT_CLAIM_MISMATCH')

  // Do not depend on current resource authority or current invitation standing.
  // Sign-out is also available for a previously withdrawn recipient.
  const session = await prisma.session.findUnique({
    where: { tokenId: claims.tokenId },
    select: {
      id: true, userId: true, authenticationMethod: true, expiresAt: true,
      invalidatedAt: true, status: true, endedAt: true,
      recipientEntranceChallenge: {
        select: { destination: true },
      },
    },
  })
  if (!session) return
  if (session.userId !== claims.userId ||
      session.authenticationMethod !== 'RECIPIENT_EMAIL_LINK') {
    throw new Error('RECIPIENT_SESSION_BINDING_MISMATCH')
  }
  if (session.invalidatedAt !== null || session.status !== 'active' ||
      session.endedAt !== null) return
  if (!session.expiresAt || !session.recipientEntranceChallenge) {
    throw new Error('RECIPIENT_SESSION_BINDING_MISMATCH')
  }
  const retired = await containRecipientSession({
    sessionId: session.id,
    tokenId: claims.tokenId,
    userId: claims.userId,
    email: claims.email,
    destination: session.recipientEntranceChallenge.destination,
    expiresAt: session.expiresAt,
  })
  // The containment mechanism confirms the exact persisted binding, including
  // idempotent retirement. Never report success based solely on cookie removal.
  if (!retired) throw new Error('RECIPIENT_SESSION_RETIREMENT_INCOMPLETE')
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, {
      status: 403, headers: { 'Cache-Control': 'no-store' },
    })
  }
  const store = await cookies()
  let failed = false
  const conventional = store.get(SESSION_COOKIE_NAME)?.value
  const recipient = store.get(RECIPIENT_CONFIRMATION_COOKIE)?.value

  if ((conventional || recipient) && SIGNING_SECRET.byteLength === 0) {
    failed = true
  } else {
    // Attempt both independently, even when one persisted retirement fails.
    try { await retireConventional(conventional) }
    catch { failed = true; console.error('[auth/logout] conventional retirement incomplete') }
    try { await retireRecipient(recipient) }
    catch { failed = true; console.error('[auth/logout] recipient retirement incomplete') }
  }

  const response = NextResponse.json(
    failed
      ? { success: false, error: 'Session invalidation was incomplete.' }
      : { success: true, message: '[AXPT] Session cleared.' },
    { status: failed ? 500 : 200, headers: { 'Cache-Control': 'no-store' } },
  )
  // Match issuance scope exactly. Cleanup is independent of database success.
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', path: '/', expires: new Date(0), maxAge: 0,
  })
  response.cookies.set(RECIPIENT_CONFIRMATION_COOKIE, '', {
    httpOnly: true, secure: true, sameSite: 'strict',
    path: '/', expires: new Date(0), maxAge: 0,
  })
  return response
}
