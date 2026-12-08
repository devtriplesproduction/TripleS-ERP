import type { ScreenshotItem } from '@/lib/actions/time-tracking'
import { isIdleScreenshot, type ScreenshotPdfMetadata } from './screenshot-export'

interface ConvertedImage {
  dataUrl: string
  width: number
  height: number
}

const MAX_IMAGE_WIDTH = 1400
const JPEG_QUALITY = 0.88
const CONCURRENCY_BATCH_SIZE = 5

function loadImageElement(src: string, useCrossOrigin: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (useCrossOrigin) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load image'))
    img.src = src
  })
}

function drawImageToJpegDataUrl(img: HTMLImageElement): ConvertedImage {
  const origW = img.naturalWidth || img.width || 1280
  const origH = img.naturalHeight || img.height || 800
  const scale = origW > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / origW : 1
  const targetW = Math.max(1, Math.round(origW * scale))
  const targetH = Math.max(1, Math.round(origH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable')
  }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, targetW, targetH)
  ctx.drawImage(img, 0, 0, targetW, targetH)

  return {
    dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY),
    width: targetW,
    height: targetH,
  }
}

async function fetchImageAsJpegDataUrl(url: string): Promise<ConvertedImage | null> {
  if (!url || !url.trim()) return null

  // Attempt 1: fetch with CORS -> ObjectURL -> Image -> Canvas (avoids tainted canvas)
  try {
    const res = await fetch(url, { mode: 'cors' })
    if (res.ok) {
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      try {
        const img = await loadImageElement(objectUrl, false)
        return drawImageToJpegDataUrl(img)
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }
  } catch {
    // Fall through to Attempt 2
  }

  // Attempt 2: direct <img crossOrigin="anonymous">
  try {
    const img = await loadImageElement(url, true)
    return drawImageToJpegDataUrl(img)
  } catch {
    return null
  }
}

export async function generateScreenshotsPdf(params: {
  screenshots: ScreenshotItem[]
  metadata: ScreenshotPdfMetadata
  onProgress?: (completed: number, total: number) => void
}): Promise<void> {
  const { screenshots, metadata, onProgress } = params
  const total = screenshots.length
  if (total === 0) return

  // Dynamic import so jsPDF stays out of initial page bundle
  const { jsPDF } = await import('jspdf')

  // Convert images in small concurrent batches
  const convertedImages: Array<ConvertedImage | null> = new Array(total).fill(null)
  let completed = 0
  onProgress?.(0, total)

  for (let i = 0; i < total; i += CONCURRENCY_BATCH_SIZE) {
    const batch = screenshots.slice(i, i + CONCURRENCY_BATCH_SIZE)
    const results = await Promise.all(batch.map((shot) => fetchImageAsJpegDataUrl(shot.imageUrl)))
    for (let j = 0; j < results.length; j++) {
      convertedImages[i + j] = results[j]
    }
    completed = Math.min(total, i + batch.length)
    onProgress?.(completed, total)
  }

  // A4 Portrait (210mm x 297mm) with 2 large stacked landscape cards per page
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const pageWidth = doc.internal.pageSize.getWidth() // 210
  const pageHeight = doc.internal.pageSize.getHeight() // 297
  const marginX = 12
  const contentWidth = pageWidth - marginX * 2 // 186

  const drawPage1Header = (): number => {
    const startY = 10
    const boxHeight = metadata.isSingleEmployee ? 34 : 28

    doc.setFillColor(15, 23, 42) // slate-900
    doc.roundedRect(marginX, startY, contentWidth, boxHeight, 2.5, 2.5, 'F')

    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text('TripleS ERP - Time Tracking Screenshots Report', marginX + 4, startY + 6.5)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(226, 232, 240) // slate-200

    if (metadata.isSingleEmployee) {
      const row1 = `Employee: ${metadata.employeeName}   |   Employee ID: ${metadata.employeeId}   |   Department: ${metadata.department}`
      const row2 = `Screenshot Date: ${metadata.reportDateFormatted}   |   Generated: ${metadata.generatedDateFormatted}   |   Total: ${metadata.totalScreenshots}`
      doc.text(doc.splitTextToSize(row1, contentWidth - 8)[0] || row1, marginX + 4, startY + 13.5)
      doc.text(doc.splitTextToSize(row2, contentWidth - 8)[0] || row2, marginX + 4, startY + 19.5)

      doc.setFontSize(8)
      doc.setTextColor(148, 163, 184) // slate-400
      const filterLine = doc.splitTextToSize(`Filters: ${metadata.filterSummary}`, contentWidth - 8)[0] || ''
      doc.text(filterLine, marginX + 4, startY + 26)
    } else {
      const row1 = `Scope: All Employees   |   Screenshot Date: ${metadata.reportDateFormatted}   |   Generated: ${metadata.generatedDateFormatted}   |   Total: ${metadata.totalScreenshots}`
      doc.text(doc.splitTextToSize(row1, contentWidth - 8)[0] || row1, marginX + 4, startY + 13.5)

      doc.setFontSize(8)
      doc.setTextColor(148, 163, 184)
      const filterLine = doc.splitTextToSize(`Filters: ${metadata.filterSummary}`, contentWidth - 8)[0] || ''
      doc.text(filterLine, marginX + 4, startY + 20)
    }

    return startY + boxHeight + 5
  }

  const drawContinuationHeader = (): number => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(71, 85, 105) // slate-600
    const leftText = metadata.isSingleEmployee
      ? `${metadata.employeeName} (${metadata.employeeId}) - ${metadata.department}`
      : 'All Employees'
    doc.text(leftText, marginX, 12)
    doc.setFont('helvetica', 'normal')
    doc.text(`Screenshot Date: ${metadata.reportDateFormatted}`, pageWidth - marginX, 12, { align: 'right' })

    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.3)
    doc.line(marginX, 14.5, pageWidth - marginX, 14.5)
    return 18
  }

  const drawCard = (
    shot: ScreenshotItem,
    imgData: ConvertedImage | null,
    cardY: number,
    cardHeight: number,
    index: number
  ) => {
    // Card outer border
    doc.setFillColor(255, 255, 255)
    doc.setDrawColor(203, 213, 225) // slate-300
    doc.setLineWidth(0.35)
    doc.roundedRect(marginX, cardY, contentWidth, cardHeight, 2, 2, 'FD')

    // Card header strip
    const headerStripH = 13
    doc.setFillColor(248, 250, 252) // slate-50
    doc.roundedRect(marginX, cardY, contentWidth, headerStripH, 2, 2, 'F')
    doc.setDrawColor(226, 232, 240)
    doc.line(marginX, cardY + headerStripH, marginX + contentWidth, cardY + headerStripH)

    // Left: App Name (+ Employee Name when All Users)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    const appLabel = `#${index + 1}  ${shot.appName || 'Active Screen'}`
    const empSuffix = !metadata.isSingleEmployee && shot.employeeName ? `  •  ${shot.employeeName}` : ''
    const titleLine = doc.splitTextToSize(`${appLabel}${empSuffix}`, contentWidth - 54)[0] || appLabel
    doc.text(titleLine, marginX + 3.5, cardY + 5.2)

    // Sub-line: Window Title
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(100, 116, 139) // slate-500
    const rawWindowTitle = shot.windowTitle?.trim() || 'No window title'
    const windowLine = doc.splitTextToSize(rawWindowTitle, contentWidth - 54)[0] || rawWindowTitle
    doc.text(windowLine, marginX + 3.5, cardY + 10.2)

    // Right: Captured Time (IST) + Active/Idle badge
    const isIdle = isIdleScreenshot(shot)
    const badgeText = isIdle ? 'Idle' : 'Active'
    const badgeW = 14
    const badgeH = 4.8
    const badgeX = marginX + contentWidth - badgeW - 3.5
    const badgeY = cardY + 2.2

    if (isIdle) {
      doc.setFillColor(254, 226, 226) // red-100
      doc.setTextColor(185, 28, 28) // red-700
    } else {
      doc.setFillColor(220, 252, 231) // green-100
      doc.setTextColor(21, 128, 61) // green-700
    }
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.2, 1.2, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.text(badgeText, badgeX + badgeW / 2, badgeY + 3.4, { align: 'center' })

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(30, 41, 59)
    doc.text(`${shot.capturedAtFormatted || '00:00'} IST`, marginX + contentWidth - 3.5, cardY + 10.5, {
      align: 'right',
    })

    // Image area
    const imgPadX = 3.5
    const imgPadY = 3
    const availW = contentWidth - imgPadX * 2
    const availH = cardHeight - headerStripH - imgPadY * 2
    const frameX = marginX + imgPadX
    const frameY = cardY + headerStripH + imgPadY

    if (imgData) {
      const imgAspect = imgData.width / imgData.height
      const boxAspect = availW / availH
      let drawW = availW
      let drawH = availH
      if (imgAspect > boxAspect) {
        drawW = availW
        drawH = availW / imgAspect
      } else {
        drawH = availH
        drawW = availH * imgAspect
      }
      const drawX = frameX + (availW - drawW) / 2
      const drawY = frameY + (availH - drawH) / 2

      doc.addImage(imgData.dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST')
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.25)
      doc.rect(drawX, drawY, drawW, drawH)
    } else {
      doc.setFillColor(241, 245, 249) // slate-100
      doc.roundedRect(frameX, frameY, availW, availH, 1.5, 1.5, 'F')
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(148, 163, 184)
      doc.text('Preview unavailable', frameX + availW / 2, frameY + availH / 2, { align: 'center' })
    }
  }

  // Render 2 cards per page
  const footerReserve = 12
  for (let i = 0; i < total; i += 2) {
    if (i > 0) {
      doc.addPage()
    }
    const contentTop = i === 0 ? drawPage1Header() : drawContinuationHeader()
    const cardGap = 5
    const usableHeight = pageHeight - contentTop - footerReserve
    const cardHeight = (usableHeight - cardGap) / 2

    drawCard(screenshots[i], convertedImages[i], contentTop, cardHeight, i)
    if (i + 1 < total) {
      drawCard(screenshots[i + 1], convertedImages[i + 1], contentTop + cardHeight + cardGap, cardHeight, i + 1)
    }
  }

  // Add Page X of Y footers
  const totalPages = doc.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(148, 163, 184)
    doc.text('TripleS ERP • Time Tracking & Activity Analytics', marginX, pageHeight - 6)
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 6, { align: 'right' })
  }

  doc.save(metadata.filename)
}
