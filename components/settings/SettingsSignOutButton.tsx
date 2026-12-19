'use client'

import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { logoutAction } from '@/actions/auth.actions'
import { clearNotificationSessionCache } from '@/lib/notifications-client'

export function SettingsSignOutButton() {
  return (
    <form
      action={logoutAction}
      onSubmit={() => clearNotificationSessionCache()}
      className="w-full"
    >
      <Button
        type="submit"
        variant="outline"
        className="w-full text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
      >
        <LogOut className="h-4 w-4 mr-2 shrink-0" />
        Sign out
      </Button>
    </form>
  )
}
