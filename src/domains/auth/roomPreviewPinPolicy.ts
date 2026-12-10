type PreviewEnvironment = Record<string, string | undefined>

const allowedEmails = new Set([
  'mayasvisions@pm.me',
  'connect@axpt.io',
])

const allowedHosts = new Set([
  'ep-morning-rain-bdh0g0v0.c-8.us-east-2.aws.neon.tech',
  'ep-morning-rain-bdh0g0v0-pooler.c-8.us-east-2.aws.neon.tech',
])

export function roomPreviewPinEnabled(
  env: PreviewEnvironment,
): boolean {
  if (
    env.VERCEL !== '1' ||
    env.VERCEL_ENV !== 'preview' ||
    env.AXPT_ROOM_QA_PIN_ENABLED !== '1' ||
    env.VERCEL_PROJECT_ID !==
      'prj_aZSRuyXOVeMunhM3SPyQQzTJltHw' ||
    env.VERCEL_GIT_COMMIT_REF !==
      'qa/studio-room-01k-custody'
  ) {
    return false
  }

  try {
    const db = new URL(env.DATABASE_URL ?? '')

    return (
      (db.protocol === 'postgresql:' ||
        db.protocol === 'postgres:') &&
      allowedHosts.has(db.hostname) &&
      db.pathname === '/custody_qa' &&
      decodeURIComponent(db.username) ===
        'custody_qa_owner'
    )
  } catch {
    return false
  }
}

export function roomPreviewPinIdentityAllowed(
  email: string,
): boolean {
  return allowedEmails.has(email)
}
