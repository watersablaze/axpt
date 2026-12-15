'use client'

import { usePathname } from 'next/navigation'
import OperationsSidebar from './OperationsSidebar'
import OperationsHeader from './OperationsHeader'
import styles from './OperationsShell.module.css'
import CommandPalette from '@/components/system/CommandPalette'

export default function OperationsShell({
  children,
  permissions,
}: {
  children: React.ReactNode
  permissions: readonly string[]
}) {
  const pathname = usePathname()
  // Profile previews use the recipient viewport and their own return control.
  if (pathname === '/admin/instruments/atelier/profile-edition-04/preview') {
    return <>{children}</>
  }

  const studioCanvas = /^\/admin\/instruments\/atelier\/[^/]+\/compose$/.test(pathname)
  const sharedSurface = pathname === '/admin' || pathname === '/admin/incoming'
  // FW-TXN-1B.6O: External Registration owns its full admin surface.
  const externalRegistrationSurface =
    pathname === '/admin/transaction-intakes/external-import'
  const controlCenterOwnsTopEdge =
    pathname === '/admin/control-center' ||
    pathname.startsWith('/admin/control-center/')

  const institutionalAccessOwnsSurface =
    pathname === '/admin/institutional-access'

  const communicationsOwnsSurface =
    pathname === '/admin/communications'

  return (
    <div
      className="flex overflow-hidden bg-black text-white"
      style={{
        height: "100dvh",
        width: "100%",
        minWidth: 0,
        overflow: "hidden",
      }}
    >
      {!studioCanvas && <OperationsSidebar permissions={permissions} />}
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        style={{
          minHeight: 0,
          minWidth: 0,
          flex: "1 1 0%",
          overflow: "hidden",
        }}
      >
        {!studioCanvas && <OperationsHeader />}
        <main
          className={`${externalRegistrationSurface ? styles.transactionImportSurface : sharedSurface ? styles.surface : controlCenterOwnsTopEdge ? styles.controlCenter : ""} min-h-0 min-w-0 flex-1 overflow-auto bg-neutral-950 ${
            studioCanvas || institutionalAccessOwnsSurface ||
            communicationsOwnsSurface
              ? 'p-0'
              : `px-3 pb-3 sm:px-6 sm:pb-6 ${
                  controlCenterOwnsTopEdge
                    ? 'pt-0 sm:pt-0'
                    : 'pt-3 sm:pt-6'
                }`
          }`}
          style={{
            minHeight: 0,
            minWidth: 0,
            flex: "1 1 0%",
            overflow: "auto",
          }}
        >
          {children}
        </main>
        {!studioCanvas && <CommandPalette permissions={permissions} />}
      </div>
    </div>
  )
}
