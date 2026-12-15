'use client'

import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Copy, Check, Webhook } from 'lucide-react'
import { toast } from 'sonner'

interface WebhookInfoModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function WebhookInfoModal({ open, onOpenChange }: WebhookInfoModalProps) {
  const [copied, setCopied] = useState(false)

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://erp.triplesproduction.com'
  const endpoint = `${origin}/api/sales/leads/webhook`

  const curlSnippet = `curl -X POST "${endpoint}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer YOUR_SALES_WEBHOOK_SECRET" \\
  -d '{
    "name": "Aarav Mehta",
    "businessName": "Mehta Studio",
    "contactNo": "+91 9876543210",
    "email": "aarav@mehtastudio.in",
    "location": "Mumbai, India",
    "requirements": ["Website Development", "SEO"],
    "extraDetails": "Looking for a new website + SEO retainer."
  }'`

  const handleCopy = async () => {
    await navigator.clipboard.writeText(curlSnippet)
    setCopied(true)
    toast.success('Webhook cURL snippet copied')
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90dvh] p-0 overflow-hidden flex flex-col gap-0">
        <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Webhook className="h-5 w-5 text-primary" />
            Website Contact Form Auto-Capture
          </DialogTitle>
          <DialogDescription>
            Connect your public website contact form to automatically create New leads in TripleS-ERP with Today&apos;s follow-up date.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3 text-sm">
          <div className="rounded-lg bg-muted/50 p-3 border border-border/60 space-y-1">
            <div className="text-xs font-semibold text-muted-foreground uppercase">Endpoint</div>
            <code className="text-xs break-all font-mono">POST {endpoint}</code>
          </div>

          <div className="rounded-lg bg-muted/50 p-3 border border-border/60 space-y-1">
            <div className="text-xs font-semibold text-muted-foreground uppercase">Authentication</div>
            <p className="text-xs text-muted-foreground">
              Set <code className="font-mono text-foreground">SALES_WEBHOOK_SECRET</code> in your server environment and send it via{' '}
              <code className="font-mono text-foreground">Authorization: Bearer &lt;secret&gt;</code> or{' '}
              <code className="font-mono text-foreground">x-sales-webhook-secret</code>.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase">Sample Request</span>
              <Button type="button" size="sm" variant="outline" onClick={handleCopy} className="h-7 text-xs">
                {copied ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                {copied ? 'Copied' : 'Copy cURL'}
              </Button>
            </div>
            <pre className="rounded-lg bg-zinc-950 text-zinc-100 p-3 text-[11px] overflow-x-auto font-mono leading-relaxed">
              {curlSnippet}
            </pre>
          </div>
        </div>

        <DialogFooter className="static mx-0 mb-0 mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
