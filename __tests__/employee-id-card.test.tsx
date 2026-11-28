import React from 'react'
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  EmployeeIdCard,
  EmployeeIdCardData,
  parseEmergencyContactDetails,
  formatBadgeDate,
  calculateExpiryDate,
  DEFAULT_COMPANY
} from '../components/id-card/EmployeeIdCard'

describe('EmployeeIdCard UI Component Tests (Landscape Design)', () => {
  const sampleEmployee: EmployeeIdCardData = {
    id: 'b9efcbda-434b-422c-9d49-f178e91c6d8a',
    firstName: 'Harishchandra',
    lastName: 'Nanavare',
    fullName: 'Harishchandra Nanavare',
    employeeId: 'EMP-002',
    designation: 'Senior Full-Stack Engineer',
    department: 'Engineering',
    dob: '1995-04-12',
    joiningDate: '2023-08-01',
    bloodGroup: 'B+',
    phone: '+91 98765 12345',
    email: 'harish@triplesproduction.com',
    emergencyContact: 'Sunita Nanavare - Spouse - +91-98220-45678',
    status: 'Working',
    workLocation: 'OFFICE',
  }

  describe('Front Face Rendering', () => {
    it('renders employee name, ID number, department, location and brand headers', () => {
      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} isFlipped={false} />
      )

      expect(html).toContain('Harishchandra Nanavare')
      expect(html).toContain('EMP-002')
      expect(html).toContain('Engineering')
      expect(html).toContain('Triple S Production')
      expect(html).toContain('AGENCY PERSONNEL')
      expect(html).toContain('EMPLOYEE')
      expect(html).toContain('ID NUMBER')
      expect(html).toContain('DEPARTMENT')
      expect(html).toContain('JOINED')
      expect(html).toContain('LOCATION')
      expect(html).toContain('OFFICE')
      expect(html).toContain('VALID THRU')
      expect(html).toContain('AUTHORIZED SIGNATURE')
      expect(html).toContain('Triple S Admin')
      expect(html).toContain('HN') // Initials fallback when no profile photo
      expect(html).not.toContain('#7c3aed') // Replaced with black/white theme colors
    })

    it('renders white header in dark theme and black header in light theme', () => {
      const darkHtml = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} theme="dark" isFlipped={false} />
      )
      expect(darkHtml).toContain('bg-white text-black')
      expect(darkHtml).toContain('bg-[#121316] text-white')

      const lightHtml = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} theme="light" isFlipped={false} />
      )
      expect(lightHtml).toContain('bg-black text-white')
      expect(lightHtml).toContain('bg-white text-zinc-900')
    })

    it('renders profile photo image when profilePhoto url is supplied', () => {
      const employeeWithPhoto: EmployeeIdCardData = {
        ...sampleEmployee,
        profilePhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
      }

      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={employeeWithPhoto} isFlipped={false} />
      )

      expect(html).toContain('src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200"')
      expect(html).toContain('alt="Harishchandra Nanavare"')
    })
  })

  describe('Back Face Rendering', () => {
    it('renders emergency contact, blood group, signature strip and disclaimer in back view', () => {
      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} isFlipped={true} />
      )

      expect(html).toContain('Triple S Production')
      expect(html).toContain('AGENCY PERSONNEL')
      expect(html).toContain('EMERGENCY CONTACT &amp; MEDICAL')
      expect(html).toContain('CONTACT NAME / PHONE')
      expect(html).toContain('Sunita Nanavare')
      expect(html).toContain('(Spouse)')
      expect(html).toContain('+91-98220-45678')
      expect(html).toContain('BLOOD GROUP')
      expect(html).toContain('B+')
      expect(html).toContain('Authorizing Digital Signature...')
      expect(html).toContain('This ID remains property of Triple S Production.')
      expect(html).toContain('REF:')
    })

    it('renders JSON emergency contact cleanly without displaying raw JSON', () => {
      const employeeWithJsonContact: EmployeeIdCardData = {
        ...sampleEmployee,
        emergencyContact: '{"name":"Ramesh Sawant","relationship":"Father","phone":"9834009467"}',
      }

      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={employeeWithJsonContact} isFlipped={true} />
      )

      expect(html).toContain('Ramesh Sawant')
      expect(html).toContain('(Father)')
      expect(html).toContain('9834009467')
      expect(html).toContain('contact 9834009467')
      expect(html).not.toContain('{"name"')
      expect(html).not.toContain('{"relationship"')
    })
  })

  describe('Static Print Face Rendering', () => {
    it('renders clean 2D static front face without 3D flip container or back face', () => {
      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} staticFace="front" interactive={false} />
      )

      expect(html).toContain('Harishchandra Nanavare')
      expect(html).toContain('EMP-002')
      expect(html).toContain('AUTHORIZED SIGNATURE')
      expect(html).not.toContain('rotateY(180deg)')
      expect(html).not.toContain('EMERGENCY CONTACT &amp; MEDICAL')
    })

    it('renders clean 2D static back face without 3D flip container or front face', () => {
      const html = renderToStaticMarkup(
        <EmployeeIdCard employee={sampleEmployee} staticFace="back" interactive={false} />
      )

      expect(html).toContain('EMERGENCY CONTACT &amp; MEDICAL')
      expect(html).toContain('Sunita Nanavare')
      expect(html).toContain('+91-98220-45678')
      expect(html).toContain('REF:')
      expect(html).not.toContain('rotateY(180deg)')
      expect(html).not.toContain('ID NUMBER')
    })
  })

  describe('Helper Utilities', () => {
    it('parses JSON string emergency contact correctly', () => {
      const parsed = parseEmergencyContactDetails('{"name":"Ramesh Sawant","relationship":"Father","phone":"9834009467"}')
      expect(parsed.name).toBe('Ramesh Sawant')
      expect(parsed.relation).toBe('Father')
      expect(parsed.phone).toBe('9834009467')
    })

    it('parses emergency contact with hyphens in telephone number without chopping digits', () => {
      const parsed = parseEmergencyContactDetails('Kavita Sharma - Mother - +91-98765-43210')
      expect(parsed.name).toBe('Kavita Sharma')
      expect(parsed.relation).toBe('Mother')
      expect(parsed.phone).toBe('+91-98765-43210')
    })

    it('falls back gracefully on empty or null emergency contact string', () => {
      const parsed = parseEmergencyContactDetails(undefined)
      expect(parsed.name).toBe('HR Desk')
      expect(parsed.relation).toBe('Office')
      expect(parsed.phone).toBe('+91 8956183973')
    })

    it('formats badge dates cleanly', () => {
      expect(formatBadgeDate('2024-03-15')).toBe('3/15/2024')
      expect(formatBadgeDate('')).toBe('N/A')
      expect(formatBadgeDate('-')).toBe('N/A')
    })

    it('calculates 4-year card expiry date accurately', () => {
      const expiry = calculateExpiryDate('2024-05-10')
      expect(expiry).toBe('05/2028')
    })
  })
})
