'use client'

import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  EmployeeIdCard,
  EmployeeIdCardData,
  CompanyCardSettings,
  DEFAULT_COMPANY
} from './EmployeeIdCard'
import {
  RotateCw,
  Download,
  X
} from 'lucide-react'

interface EmployeeIdCardModalProps {
  isOpen: boolean
  onClose: () => void
  employee: EmployeeIdCardData
  company?: CompanyCardSettings
}

export function EmployeeIdCardModal({
  isOpen,
  onClose,
  employee,
  company = DEFAULT_COMPANY,
}: EmployeeIdCardModalProps) {
  const [isFlipped, setIsFlipped] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleExportPDF = () => {
    window.print()
  }

  const employeeName =
    employee.fullName ||
    [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||
    'Staff Member'

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          showCloseButton={false}
          className="w-[96vw] sm:max-w-xl md:max-w-2xl p-6 sm:p-8 overflow-hidden border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#0b0c0e]/95 backdrop-blur-2xl flex flex-col items-center justify-center shadow-2xl rounded-3xl"
        >
          {/* Printable Section Style Sheet */}
          <style jsx global>{`
            #triples-print-badge-container {
              display: none;
            }

            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm 10mm;
              }

              /* Hide all page content except the print portal container */
              body > *:not(#triples-print-badge-container) {
                display: none !important;
              }

              html,
              body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                width: 100% !important;
                height: auto !important;
                overflow: visible !important;
              }

              #triples-print-badge-container {
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                justify-content: flex-start !important;
                width: 100% !important;
                margin: 0 auto !important;
                padding: 4mm 0 !important;
                gap: 7mm !important;
                background: #ffffff !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
                color-adjust: exact !important;
              }

              #triples-print-badge-container * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
                color-adjust: exact !important;
              }

              .id-card-print-header {
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                text-align: center !important;
                gap: 1.5mm !important;
                margin-bottom: 1mm !important;
              }

              .id-card-print-item {
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                gap: 2mm !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }

              .id-card-print-label {
                display: block !important;
                font-size: 8.5px !important;
                font-weight: 700 !important;
                letter-spacing: 0.18em !important;
                color: #71717a !important;
                text-transform: uppercase !important;
                font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
              }

              .id-card-print-card {
                box-shadow: none !important;
                border: 1px solid #27272a !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }
            }
          `}</style>

          {/* Top Header Row with Centered Title & Right Close */}
          <div className="w-full relative flex items-center justify-center mb-2">
            {/* Centered Pill & Title */}
            <div className="flex flex-col items-center justify-center text-center">
              <span className="inline-flex items-center px-3 py-0.5 rounded-full text-[10.5px] font-semibold tracking-widest uppercase border border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200">
                OFFICIAL DOCUMENT
              </span>
              <DialogTitle className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white mt-1.5">
                Digital Identity Card
              </DialogTitle>
              <DialogDescription className="sr-only">
                Official digital identity badge for {employeeName}
              </DialogDescription>
            </div>

            {/* Top Right Dedicated Close Button */}
            <div className="absolute right-0 top-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="h-8 w-8 rounded-full text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800/80 cursor-pointer"
                title="Close modal"
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </Button>
            </div>
          </div>

          {/* Center Card Container */}
          <div className="my-4 sm:my-5 flex justify-center items-center w-full overflow-hidden">
            <div className="w-[540px] max-w-full flex justify-center items-center">
              <div className="origin-top sm:origin-center scale-[0.58] min-[400px]:scale-[0.72] min-[520px]:scale-[0.85] sm:scale-100 transition-transform h-[195px] min-[400px]:h-[240px] min-[520px]:h-[285px] sm:h-[330px]">
                <EmployeeIdCard
                  employee={employee}
                  company={company}
                  isFlipped={isFlipped}
                  onFlip={() => setIsFlipped(!isFlipped)}
                  interactive={true}
                />
              </div>
            </div>
          </div>

          {/* Bottom Action Buttons */}
          <div className="flex items-center justify-center gap-3 mt-1">
            {/* Flip Card Pill: Black in Light theme, White in Dark theme */}
            <Button
              type="button"
              onClick={() => setIsFlipped(!isFlipped)}
              className="h-10 px-5 rounded-xl font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 shadow-md gap-2 cursor-pointer transition-all"
              title="Click to flip ID card"
            >
              <RotateCw className="w-4 h-4" />
              <span>Flip Card</span>
            </Button>

            {/* Export as PDF Pill */}
            <Button
              type="button"
              variant="outline"
              onClick={handleExportPDF}
              className="h-10 px-5 rounded-xl font-medium border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white shadow-sm gap-2 cursor-pointer transition-all"
              title="Print or export ID badge as PDF"
            >
              <Download className="w-4 h-4" />
              <span>Export as PDF</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dedicated Portal Print Container (Rendered directly to body so no modal overflow or transform can clip or mirror it) */}
      {mounted && isOpen && createPortal(
        <div id="triples-print-badge-container">
          <div className="id-card-print-header">
            <h1 className="text-xs font-bold tracking-widest uppercase text-zinc-800 font-mono">
              {company.companyName || 'Triple S Production'} &bull; Official Digital Identity Badge
            </h1>
            <p className="text-[11px] text-zinc-500 font-medium">
              Personnel: {employeeName} &bull; ID: {employee.employeeId || employee.id || 'EMP-001'} &bull; Dept: {employee.department || 'Operations'}
            </p>
          </div>

          {/* Front Badge */}
          <div className="id-card-print-item">
            <span className="id-card-print-label">BADGE FRONT</span>
            <EmployeeIdCard
              employee={employee}
              company={company}
              staticFace="front"
              interactive={false}
              className="id-card-print-card"
            />
          </div>

          {/* Back Badge */}
          <div className="id-card-print-item">
            <span className="id-card-print-label">BADGE BACK</span>
            <EmployeeIdCard
              employee={employee}
              company={company}
              staticFace="back"
              interactive={false}
              className="id-card-print-card"
            />
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
