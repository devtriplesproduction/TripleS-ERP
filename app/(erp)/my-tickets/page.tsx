import { requireRole } from '@/lib/auth'
import { MyTicketsWorkspace } from '@/components/tickets/MyTicketsWorkspace'
import { Suspense } from 'react'

export const metadata = {
  title: 'My Tickets | TripleS ERP',
  description: 'Manage and track project requests raised by you or assigned to you.',
}

export default async function MyTicketsPage() {
  const user = await requireRole('/my-tickets')

  return (
    <div className="max-w-7xl mx-auto py-2 sm:py-4 px-2 sm:px-0">
      <Suspense fallback={<div className="p-8 text-center text-muted-foreground">Loading tickets...</div>}>
        <MyTicketsWorkspace
          currentUser={{
            id: user.id,
            role: user.role,
            is_hod: user.is_hod,
          }}
        />
      </Suspense>
    </div>
  )
}
