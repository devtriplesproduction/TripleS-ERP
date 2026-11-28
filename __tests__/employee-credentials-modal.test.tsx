import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

let capturedRootProps: any = null

vi.mock('@base-ui/react/dialog', () => ({
  Dialog: {
    Root: ({ children, ...props }: any) => {
      capturedRootProps = props
      return <div data-testid="credentials-dialog-root">{children}</div>
    },
    Portal: ({ children }: any) => <>{children}</>,
    Backdrop: ({ className }: any) => <div data-slot="credentials-dialog-overlay" className={className} />,
    Popup: ({ className, children }: any) => (
      <div data-slot="credentials-dialog-content" className={className}>
        {children}
      </div>
    ),
    Title: ({ className, children }: any) => <h2 className={className}>{children}</h2>,
    Description: ({ className, children }: any) => <p className={className}>{children}</p>,
  },
}))

vi.mock('next/image', () => ({
  default: (props: any) => <img src={props.src} alt={props.alt} className={props.className} />,
}))

import { EmployeeCredentialsModal } from '@/components/hr/onboarding/employee-credentials-modal'

describe('EmployeeCredentialsModal', () => {
  const sampleCredentials = {
    work_email: 'aniket.pawar.very.long.email@tsp-production.example.com',
    temp_password: 'k7!Zcnu2B9',
    employee_id: 'EMP-009',
  }

  it('renders a single glassmorphic modal on its own dark blurred backdrop with pointer dismissal disabled', () => {
    const html = renderToStaticMarkup(
      <EmployeeCredentialsModal
        credentials={sampleCredentials}
        onFinishClose={vi.fn()}
      />
    )

    expect(capturedRootProps?.open).toBe(true)
    expect(capturedRootProps?.modal).toBe(true)
    expect(capturedRootProps?.disablePointerDismissal).toBe(true)

    expect(html).toContain('bg-black/70 backdrop-blur-md')
    expect(html).toContain('dark:bg-white/5')
    expect(html).toContain('max-w-md')
    expect(html).toContain('w-[92vw]')
    expect(html).toContain('max-h-[90vh]')
    expect(html).toContain('rounded-2xl')
    // Ensure only one popup container (no extra nested card/ring-1 wrapper)
    expect((html.match(/data-slot="credentials-dialog-content"/g) || []).length).toBe(1)
  })

  it('renders header branding, success message, hint, and all 3 credential rows with inline copy buttons and hidden monospace password', () => {
    const html = renderToStaticMarkup(
      <EmployeeCredentialsModal
        credentials={sampleCredentials}
        onFinishClose={vi.fn()}
      />
    )

    expect(html).toContain('TripleS ERP')
    expect(html).toContain('Employee account created successfully')
    expect(html).toContain('Share these credentials securely. The password is shown only once.')

    // Email truncation + tooltip title
    expect(html).toContain(`title="${sampleCredentials.work_email}"`)
    expect(html).toContain('truncate')

    // All three copy buttons present
    expect(html).toContain('aria-label="Copy work email"')
    expect(html).toContain('aria-label="Copy password"')
    expect(html).toContain('aria-label="Copy employee ID"')

    // Password hidden by default and rendered in monospace with show toggle
    expect(html).toContain('font-mono')
    expect(html).toContain('••••••••••••')
    expect(html).not.toContain(sampleCredentials.temp_password)
    expect(html).toContain('aria-label="Show password"')

    // Primary & secondary action buttons with focus rings & border contrast
    expect(html).toContain('Copy Login Details')
    expect(html).toContain('Finish &amp; Close')
    expect(html).toContain('dark:border-white/15')
    expect(html).toContain('focus-visible:ring-2')
  })
})
