import fs from 'fs'
import os from 'os'
import path from 'path'
import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'

dotenv.config({ path: '.env.local' })
dotenv.config({ path: '.env' })

const EXPECTED_SUMMARIES = {
  '2026-01': { revenue: 32633, expenses: 40987, net: -8354 },
  '2026-02': { revenue: 95133, expenses: 78663, net: 16470 },
  '2026-03': { revenue: 83233, expenses: 104079, net: -20846 },
  '2026-04': { revenue: 103933, expenses: 70012, net: 33921 },
}

// ============================================================================
// PARSED PDF DATA (January 2026 – April 2026 P&L Statements)
// ============================================================================

const PDF_REVENUE = [
  // --- JANUARY 2026 ---
  { date: '2026-01-02', client: 'Janseva Health Club', category: 'Graphic Desinging', amount: 2000 },
  { date: '2026-01-06', client: 'Sirang decoraters', category: 'Graphic Desinging', amount: 2400 },
  { date: '2026-01-10', client: 'Ajinkya Satara', category: 'Graphic Desinging', amount: 400 },
  { date: '2026-01-20', client: 'Vishaved Real Estate', category: 'Graphic Desinging', amount: 500 },
  { date: '2026-01-20', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 3300 },
  { date: '2026-01-06', client: 'Pastel Pink', category: 'Digital Marketing', amount: 7500 },
  { date: '2026-01-21', client: 'Agronova', category: 'Other', amount: 500 },
  { date: '2026-01-25', client: 'Ankita Fadtare', category: 'Content Creation', amount: 5000 },
  { date: '2026-01-28', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 700 },
  { date: '2026-01-28', client: 'Padar', category: 'Digital Marketing', amount: 7500 },
  { date: '2026-01-30', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 1000 },
  { date: '2026-01-01', client: 'RX Hiring Agency', category: 'Retainer', amount: 533 },
  { date: '2026-01-01', client: 'Mukta Global Associates', category: 'Retainer', amount: 500 },
  { date: '2026-01-15', client: 'Mukta Global Associates', category: 'RETAINER', amount: 500 },
  { date: '2026-01-15', client: 'Earthly Flavours', category: 'RETAINER', amount: 300 },

  // --- FEBRUARY 2026 ---
  { date: '2026-02-06', client: 'Janseva Health Club', category: 'Graphic Desinging', amount: 13000 },
  { date: '2026-02-13', client: 'Skytag Sys', category: 'Graphic Desinging', amount: 2000 },
  { date: '2026-02-13', client: 'Skytag Sys', category: 'Video Editing', amount: 1700 },
  { date: '2026-02-08', client: 'Ankita Fadtare', category: 'Content Creation', amount: 10000 },
  { date: '2026-02-28', client: 'Padar', category: 'Digital Marketing', amount: 25000 },
  { date: '2026-02-21', client: 'Muscle Factory', category: 'Graphic Desinging', amount: 300 },
  { date: '2026-02-09', client: 'Suyash Relekar', category: 'Graphic Desinging', amount: 300 },
  { date: '2026-02-10', client: 'Bolbo Global', category: 'Digital Marketing', amount: 5000 },
  { date: '2026-02-09', client: 'Mauli Construction', category: 'Graphic Desinging', amount: 1000 },
  { date: '2026-02-18', client: 'Mauli Construction', category: 'Graphic Desinging', amount: 1500 },
  { date: '2026-02-24', client: 'Kalavistar', category: 'Digital Marketing', amount: 3000 },
  { date: '2026-02-09', client: 'Bolbo Global', category: 'Digital Marketing', amount: 7000 },
  { date: '2026-02-24', client: 'Kartikey Real Estate', category: 'Graphic Desinging', amount: 1000 },
  { date: '2026-02-26', client: 'Kalavistar', category: 'Digital Marketing', amount: 3000 },
  { date: '2026-02-22', client: 'Padar', category: 'Digital Marketing', amount: 7500 },
  { date: '2026-02-18', client: 'Constrotrait', category: 'Photoshoot & Video Production', amount: 4000 },
  { date: '2026-02-28', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 3000 },
  { date: '2026-02-01', client: 'RX Hiring Agency', category: 'Retainer', amount: 533 },
  { date: '2026-02-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
  { date: '2026-02-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
  { date: '2026-02-01', client: 'Mukta Global Associates', category: 'Retainer', amount: 500 },
  { date: '2026-02-15', client: 'Mukta Global Associates', category: 'RETAINER', amount: 500 },
  { date: '2026-02-15', client: 'Earthly Flavours', category: 'RETAINER', amount: 300 },
  { date: '2026-02-15', client: 'Bolbo Global', category: 'RETAINER', amount: 3000 },

  // --- MARCH 2026 ---
  { date: '2026-03-01', client: 'RX Hiring Agency', category: 'Retainer', amount: 533 },
  { date: '2026-03-12', client: 'Ankita Fadtare', category: 'Content Creation', amount: 15000 },
  { date: '2026-03-22', client: 'sabale building', category: 'Graphic Desinging', amount: 300 },
  { date: '2026-03-10', client: 'SkinFix Clinic', category: 'Graphic Desinging', amount: 1800 },
  { date: '2026-03-20', client: 'Kalavistar', category: 'Content Creation', amount: 3000 },
  { date: '2026-03-06', client: 'Wyanta Makeup Academy', category: 'Digital Marketing', amount: 5000 },
  { date: '2026-03-17', client: 'Shriprasad', category: 'Graphic Desinging', amount: 2000 },
  { date: '2026-03-26', client: 'Fashion Point', category: 'Digital Marketing', amount: 5000 },
  { date: '2026-03-15', client: 'Madhuri Interior', category: 'Graphic Desinging', amount: 800 },
  { date: '2026-03-26', client: 'Padar', category: 'Digital Marketing', amount: 25000 },
  { date: '2026-03-07', client: 'Marcia MIDC', category: 'Graphic Desinging', amount: 2500 },
  { date: '2026-03-28', client: 'Kartikey Real Estate', category: 'Graphic Desinging', amount: 600 },
  { date: '2026-03-15', client: 'Kartikey Real Estate', category: 'Graphic Desinging', amount: 800 },
  { date: '2026-03-25', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 1500 },
  { date: '2026-03-04', client: 'Teqvion', category: 'website development', amount: 14000 },
  { date: '2026-03-24', client: 'Galaxy Spa', category: 'Video Editing', amount: 600 },
  { date: '2026-03-30', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 1500 },
  { date: '2026-03-01', client: 'Mukta Global Associates', category: 'Retainer', amount: 500 },
  { date: '2026-03-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
  { date: '2026-03-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
  { date: '2026-03-15', client: 'Mukta Global Associates', category: 'RETAINER', amount: 500 },
  { date: '2026-03-15', client: 'Earthly Flavours', category: 'RETAINER', amount: 300 },

  // --- APRIL 2026 ---
  { date: '2026-04-01', client: 'Mukta Global Associates', category: 'Retainer', amount: 500 },
  { date: '2026-04-15', client: 'Aromastra', category: 'Startup Kit', amount: 8000 },
  { date: '2026-04-20', client: 'Mauli jewellery', category: 'Graphic Desinging', amount: 600 },
  { date: '2026-04-23', client: 'Manmilan', category: 'website development', amount: 11000 },
  { date: '2026-04-30', client: 'Vishal Injekar Software', category: 'Video Editing', amount: 2800 },
  { date: '2026-04-21', client: 'Om kirdat', category: 'Graphic Desinging', amount: 1000 },
  { date: '2026-04-16', client: 'Teqvion', category: 'website development', amount: 6000 },
  { date: '2026-04-04', client: 'Bolbo Global', category: 'Digital Marketing', amount: 7000 },
  { date: '2026-04-03', client: 'Bolbo Global', category: 'Graphic Desinging', amount: 2000 },
  { date: '2026-04-18', client: 'Ajinkya Satara', category: 'website development', amount: 18000 },
  { date: '2026-04-30', client: 'Om kirdat', category: 'Graphic Desinging', amount: 1400 },
  { date: '2026-04-04', client: 'SkinFix Clinic', category: 'website development', amount: 12000 },
  { date: '2026-04-04', client: 'Bolbo Global', category: 'Other', amount: 4000 },
  { date: '2026-04-13', client: 'BuysaleIndia', category: 'website development', amount: 15000 },
  { date: '2026-04-19', client: 'SkinFix Clinic', category: 'website development', amount: 5000 },
  { date: '2026-04-22', client: 'NB Fitness', category: 'Photoshoot & Video Production', amount: 2500 },
  { date: '2026-04-29', client: 'NB Fitness', category: 'Photoshoot & Video Production', amount: 2500 },
  { date: '2026-04-01', client: 'Ajinkya Satara', category: 'Graphic Desinging', amount: 1300 },
  { date: '2026-04-01', client: 'Earthly Flavours', category: 'Retainer', amount: 300 },
  { date: '2026-04-01', client: 'Mukta Global Associates', category: 'Retainer', amount: 500 },
  { date: '2026-04-01', client: 'RX Hiring Agency', category: 'Retainer', amount: 533 },
  { date: '2026-04-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
  { date: '2026-04-01', client: 'Bolbo Global', category: 'Retainer', amount: 1000 },
]

const PDF_EXPENSES = [
  // --- JANUARY 2026 ---
  { date: '2026-01-27', vendor: 'labour', category: 'labour', amount: 4000 },
  { date: '2026-01-01', vendor: 'Adobe', category: 'Software', amount: 799 },
  { date: '2026-01-05', vendor: 'Justdial Kolhapur', category: 'Marketing', amount: 2071 },
  { date: '2026-01-05', vendor: 'Siddhant Kaka', category: 'Software', amount: 10000 },
  { date: '2026-01-02', vendor: 'Shivam', category: 'EMI', amount: 2417 },
  { date: '2026-01-05', vendor: 'Shivendrasinh raje', category: 'Rent', amount: 5500 },
  { date: '2026-01-05', vendor: 'Justdial Karad', category: 'Marketing', amount: 1250 },
  { date: '2026-01-05', vendor: 'Justdial Satara', category: 'Marketing', amount: 1300 },
  { date: '2026-01-23', vendor: 'materials', category: 'materials', amount: 5000 },
  { date: '2026-01-02', vendor: 'furniture', category: 'furniture', amount: 900 },
  { date: '2026-01-02', vendor: 'Amazon', category: 'furniture', amount: 1615 },
  { date: '2026-01-04', vendor: 'Amazon', category: 'furniture', amount: 1135 },
  { date: '2026-01-05', vendor: 'Prince', category: 'Salary', amount: 5000 },

  // --- FEBRUARY 2026 ---
  { date: '2026-02-26', vendor: 'materials', category: 'materials', amount: 9435 },
  { date: '2026-02-28', vendor: 'labour', category: 'labour', amount: 5100 },
  { date: '2026-02-05', vendor: 'Office Setup', category: 'office', amount: 600 },
  { date: '2026-02-05', vendor: 'Justdial Kolhapur', category: 'Marketing', amount: 2071 },
  { date: '2026-02-05', vendor: 'Siddhant Kaka', category: 'Software', amount: 10000 },
  { date: '2026-02-01', vendor: 'Adobe', category: 'Software', amount: 799 },
  { date: '2026-02-02', vendor: 'Shivam', category: 'EMI', amount: 2417 },
  { date: '2026-02-23', vendor: 'Mouse', category: 'office', amount: 394 },
  { date: '2026-02-16', vendor: 'Shivendrasinh raje', category: 'Rent', amount: 5500 },
  { date: '2026-02-05', vendor: 'Justdial Karad', category: 'Marketing', amount: 1250 },
  { date: '2026-02-10', vendor: 'Office Cleaning', category: 'Cleaning', amount: 200 },
  { date: '2026-02-20', vendor: 'infrastructure', category: 'infrastructure', amount: 3000 },
  { date: '2026-02-05', vendor: 'Justdial Satara', category: 'Marketing', amount: 1815 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 364 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 118 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 58 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 62 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 51 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Accommodation', amount: 800 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 120 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 300 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 117 },
  { date: '2026-02-27', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 105 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 170 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 50 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 330 },
  { date: '2026-02-28', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 40 },
  { date: '2026-02-28', vendor: 'Feb Month End', category: 'variable_cost', amount: 7790 },
  { date: '2026-02-05', vendor: 'Light Palace', category: 'equipment', amount: 600 },
  { date: '2026-02-06', vendor: 'Amazon', category: 'equipment', amount: 124 },
  { date: '2026-02-05', vendor: 'Amazon', category: 'equipment', amount: 4817 },
  { date: '2026-02-22', vendor: 'Planet Furniture', category: 'equipment', amount: 5200 },
  { date: '2026-02-22', vendor: 'transport', category: 'transport', amount: 600 },
  { date: '2026-02-24', vendor: 'materials', category: 'materials', amount: 1300 },
  { date: '2026-02-24', vendor: 'materials', category: 'materials', amount: 1100 },
  { date: '2026-02-23', vendor: 'Amazon', category: 'equipment', amount: 262 },
  { date: '2026-02-12', vendor: 'Amazon', category: 'equipment', amount: 4204 },
  { date: '2026-02-05', vendor: 'Prince', category: 'Salary', amount: 5000 },
  { date: '2026-02-04', vendor: 'Janakalyan Bank', category: 'EMI', amount: 2400 },

  // --- MARCH 2026 ---
  { date: '2026-03-07', vendor: 'Wireless Mic', category: 'office', amount: 1200 },
  { date: '2026-03-08', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 103 },
  { date: '2026-03-10', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 135 },
  { date: '2026-03-10', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 334 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 401 },
  { date: '2026-03-10', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 80 },
  { date: '2026-03-12', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 230 },
  { date: '2026-03-14', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 135 },
  { date: '2026-03-21', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 45 },
  { date: '2026-03-15', vendor: 'Adobe', category: 'Software', amount: 799 },
  { date: '2026-03-19', vendor: 'Gimbal', category: 'variable_cost', amount: 7000 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 225 },
  { date: '2026-03-20', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 180 },
  { date: '2026-03-21', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 138 },
  { date: '2026-03-22', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 130 },
  { date: '2026-03-23', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 150 },
  { date: '2026-03-05', vendor: 'Siddhant Kaka', category: 'EMI', amount: 10000 },
  { date: '2026-03-07', vendor: 'materials', category: 'materials', amount: 6260 },
  { date: '2026-03-12', vendor: 'utilities', category: 'utilities', amount: 1400 },
  { date: '2026-03-11', vendor: 'transport', category: 'transport', amount: 250 },
  { date: '2026-03-05', vendor: 'Justdial Satara', category: 'Marketing', amount: 1815 },
  { date: '2026-03-04', vendor: 'UV Filter', category: 'variable_cost', amount: 500 },
  { date: '2026-03-08', vendor: 'Mobile Holder', category: 'variable_cost', amount: 150 },
  { date: '2026-03-08', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 60 },
  { date: '2026-03-10', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 100 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 126 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 513 },
  { date: '2026-03-14', vendor: 'Padar Opening Campaign', category: 'Campaign - Accommodation', amount: 800 },
  { date: '2026-03-14', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 254 },
  { date: '2026-03-18', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 55 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 940 },
  { date: '2026-03-20', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 62 },
  { date: '2026-03-22', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 80 },
  { date: '2026-03-23', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 50 },
  { date: '2026-03-24', vendor: 'Padar Opening Campaign', category: 'Campaign - Accommodation', amount: 400 },
  { date: '2026-03-02', vendor: 'Shivam', category: 'EMI', amount: 2417 },
  { date: '2026-03-12', vendor: 'Local Shop', category: 'infrastructure', amount: 3800 },
  { date: '2026-03-28', vendor: 'Chair Repair', category: 'variable_cost', amount: 3200 },
  { date: '2026-03-20', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 480 },
  { date: '2026-03-10', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 76 },
  { date: '2026-03-07', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 120 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 94 },
  { date: '2026-03-12', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 250 },
  { date: '2026-03-14', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 190 },
  { date: '2026-03-13', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 584 },
  { date: '2026-03-18', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 70 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 221 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 56 },
  { date: '2026-03-20', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 79 },
  { date: '2026-03-13', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 60 },
  { date: '2026-03-22', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 57 },
  { date: '2026-03-23', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 245 },
  { date: '2026-03-27', vendor: 'Justdial', category: 'Marketing', amount: 5323 },
  { date: '2026-03-06', vendor: 'Shivendrasinh raje', category: 'Rent', amount: 5500 },
  { date: '2026-03-07', vendor: 'Office Cleaning', category: 'Cleaning', amount: 200 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 600 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 51 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 80 },
  { date: '2026-03-05', vendor: 'infrastructure', category: 'infrastructure', amount: 4360 },
  { date: '2026-03-07', vendor: 'materials', category: 'materials', amount: 680 },
  { date: '2026-03-05', vendor: 'materials', category: 'materials', amount: 1090 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 120 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 61 },
  { date: '2026-03-01', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 160 },
  { date: '2026-03-01', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 350 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 80 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 300 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 40 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 40 },
  { date: '2026-03-07', vendor: 'Padar Opening Campaign', category: 'Campaign - Accommodation', amount: 800 },
  { date: '2026-03-03', vendor: 'Hard Disk', category: 'office', amount: 2500 },
  { date: '2026-03-08', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 354 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Other Expense', amount: 22 },
  { date: '2026-03-06', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 140 },
  { date: '2026-03-12', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 78 },
  { date: '2026-03-12', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 168 },
  { date: '2026-03-13', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 140 },
  { date: '2026-03-18', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 444 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 46 },
  { date: '2026-03-19', vendor: 'Padar Opening Campaign', category: 'Campaign - Accommodation', amount: 1200 },
  { date: '2026-03-20', vendor: 'Padar Opening Campaign', category: 'Campaign - Food', amount: 130 },
  { date: '2026-03-21', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 46 },
  { date: '2026-03-22', vendor: 'Padar Opening Campaign', category: 'Campaign - Other Expense', amount: 5893 },
  { date: '2026-03-23', vendor: 'Padar Opening Campaign', category: 'Campaign - Travel', amount: 480 },
  { date: '2026-03-21', vendor: 'Padar Opening Campaign', category: 'Campaign - Other Expense', amount: 1600 },
  { date: '2026-03-10', vendor: 'materials', category: 'materials', amount: 160 },
  { date: '2026-03-13', vendor: 'materials', category: 'materials', amount: 140 },
  { date: '2026-03-13', vendor: 'materials', category: 'materials', amount: 887 },
  { date: '2026-03-10', vendor: 'Golden Traders', category: 'furniture', amount: 2160 },
  { date: '2026-03-11', vendor: 'Sachin Electronics', category: 'materials', amount: 2100 },
  { date: '2026-03-12', vendor: 'transport', category: 'transport', amount: 1500 },
  { date: '2026-03-12', vendor: 'transport', category: 'transport', amount: 400 },
  { date: '2026-03-04', vendor: 'Janakalyan Bank', category: 'EMI', amount: 2400 },
  { date: '2026-03-13', vendor: 'materials', category: 'materials', amount: 160 },
  { date: '2026-03-12', vendor: 'Account Maintaince', category: 'office', amount: 597 },
  { date: '2026-03-10', vendor: 'Justdial', category: 'Marketing', amount: 5000 },
  { date: '2026-03-27', vendor: 'Naresh kaka', category: 'labour', amount: 4000 },
  { date: '2026-03-28', vendor: 'Amazon', category: 'materials', amount: 900 },
  { date: '2026-03-22', vendor: 'furniture', category: 'furniture', amount: 3500 },

  // --- APRIL 2026 ---
  { date: '2026-04-19', vendor: 'Siddhant Kaka', category: 'EMI', amount: 10000 },
  { date: '2026-04-05', vendor: 'Shivendrasinh raje', category: 'Rent', amount: 5500 },
  { date: '2026-04-05', vendor: 'Justdial', category: 'Marketing', amount: 1815 },
  { date: '2026-04-14', vendor: 'Adobe', category: 'Software', amount: 799 },
  { date: '2026-04-27', vendor: 'Shivam', category: 'EMI', amount: 2417 },
  { date: '2026-04-20', vendor: 'Theme Purchase', category: 'variable_cost', amount: 6850 },
  { date: '2026-04-24', vendor: 'Photographer Adv', category: 'variable_cost', amount: 2500 },
  { date: '2026-04-15', vendor: 'Shoot Breakfast', category: 'variable_cost', amount: 150 },
  { date: '2026-04-14', vendor: 'Airtel Wifi', category: 'Internet', amount: 248 },
  { date: '2026-04-19', vendor: 'Amazon', category: 'materials', amount: 3231 },
  { date: '2026-04-29', vendor: 'videographer', category: 'variable_cost', amount: 3000 },
  { date: '2026-04-14', vendor: 'Light Palace', category: 'infrastructure', amount: 200 },
  { date: '2026-04-12', vendor: 'transport', category: 'transport', amount: 250 },
  { date: '2026-04-18', vendor: 'Amazon', category: 'materials', amount: 1757 },
  { date: '2026-04-29', vendor: 'Light bill', category: 'office', amount: 1500 },
  { date: '2026-04-30', vendor: 'infrastructure', category: 'infrastructure', amount: 800 },
  { date: '2026-04-29', vendor: 'mom', category: 'infrastructure', amount: 250 },
  { date: '2026-04-04', vendor: 'Prince', category: 'Salary', amount: 5000 },
  { date: '2026-04-02', vendor: 'Domain Registartion', category: 'variable_cost', amount: 1200 },
  { date: '2026-04-05', vendor: 'Light Palace', category: 'materials', amount: 220 },
  { date: '2026-04-05', vendor: 'Aditi Arts', category: 'infrastructure', amount: 3600 },
  { date: '2026-04-05', vendor: 'Satara Ply', category: 'materials', amount: 50 },
  { date: '2026-04-05', vendor: 'labour', category: 'labour', amount: 300 },
  { date: '2026-04-05', vendor: 'labour', category: 'labour', amount: 1400 },
  { date: '2026-04-02', vendor: 'Office Cleaning', category: 'Cleaning', amount: 200 },
  { date: '2026-04-07', vendor: 'Light palace', category: 'materials', amount: 100 },
  { date: '2026-04-14', vendor: 'Airtel Wifi', category: 'Internet', amount: 588 },
  { date: '2026-04-08', vendor: 'furniture', category: 'furniture', amount: 2200 },
  { date: '2026-04-09', vendor: 'Amazon', category: 'materials', amount: 1467 },
  { date: '2026-04-12', vendor: 'materials', category: 'materials', amount: 1600 },
  { date: '2026-04-06', vendor: 'Janakalyan Bank', category: 'EMI', amount: 2400 },
  { date: '2026-04-15', vendor: 'Shoot Lunch', category: 'variable_cost', amount: 460 },
  { date: '2026-04-14', vendor: 'Shoot Travel siddhi', category: 'marketing', amount: 500 },
  { date: '2026-04-12', vendor: 'Golden Trader', category: 'materials', amount: 2560 },
  { date: '2026-04-06', vendor: 'Janakalyan Bank', category: 'EMI', amount: 100 },
  { date: '2026-04-30', vendor: 'Personal', category: 'variable', amount: 4800 },
]

function verifyTotals() {
  let ok = true
  for (const [ym, expected] of Object.entries(EXPECTED_SUMMARIES)) {
    const revRows = PDF_REVENUE.filter((r) => r.date.startsWith(ym))
    const expRows = PDF_EXPENSES.filter((e) => e.date.startsWith(ym))
    const revSum = revRows.reduce((s, r) => s + r.amount, 0)
    const expSum = expRows.reduce((s, e) => s + e.amount, 0)
    const net = revSum - expSum
    const match = revSum === expected.revenue && expSum === expected.expenses && net === expected.net
    if (!match) ok = false
    console.log(
      `${ym} | rev: ${revSum}/${expected.revenue} (${revRows.length} rows) | exp: ${expSum}/${expected.expenses} (${expRows.length} rows) | net: ${net}/${expected.net} | ${match ? 'OK' : 'MISMATCH'}`
    )
  }
  const totalRev = PDF_REVENUE.reduce((s, r) => s + r.amount, 0)
  const totalExp = PDF_EXPENSES.reduce((s, e) => s + e.amount, 0)
  console.log(`GRAND TOTAL: rev=${totalRev} (${PDF_REVENUE.length} rows), exp=${totalExp} (${PDF_EXPENSES.length} rows), net=${totalRev - totalExp}`)
  return ok
}

if (process.argv.includes('--verify-only')) {
  const ok = verifyTotals()
  process.exit(ok ? 0 : 1)
}

async function runImport() {
  if (!verifyTotals()) {
    throw new Error('PDF verification failed! Aborting before touching any data.')
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  }
  const sb = createClient(url, key, { auth: { persistSession: false } })

  const scratchPath = path.join(process.cwd(), 'scratch', 'accounting_store.json')
  const tmpDir = path.join(os.tmpdir(), 'triples-accounting')
  const tmpPath = path.join(tmpDir, 'accounting_store.json')
  const backupDir = path.join(process.cwd(), 'scratch', `backup_accounting_${Date.now()}`)
  fs.mkdirSync(backupDir, { recursive: true })
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true })

  // 1. BACKUP
  if (fs.existsSync(scratchPath)) {
    fs.copyFileSync(scratchPath, path.join(backupDir, 'scratch_accounting_store.json'))
  }
  if (fs.existsSync(tmpPath)) {
    fs.copyFileSync(tmpPath, path.join(backupDir, 'tmp_accounting_store.json'))
  }
  let baseStore = fs.existsSync(tmpPath)
    ? JSON.parse(fs.readFileSync(tmpPath, 'utf8'))
    : fs.existsSync(scratchPath)
      ? JSON.parse(fs.readFileSync(scratchPath, 'utf8'))
      : {}

  const { data: cloudBlob } = await sb.storage
    .from('accounting-attachments')
    .download('system/accounting_store.json')
  if (cloudBlob) {
    const cloudText = await cloudBlob.text()
    fs.writeFileSync(path.join(backupDir, 'cloud_accounting_store.json'), cloudText, 'utf8')
    try {
      const parsedCloud = JSON.parse(cloudText)
      if (parsedCloud && typeof parsedCloud === 'object') {
        baseStore = parsedCloud
      }
    } catch {
      // keep local baseStore
    }
  }

  const [{ data: oldCamps }, { data: oldCampExps }] = await Promise.all([
    sb.from('accounting_campaigns').select('*'),
    sb.from('accounting_campaign_expenses').select('*'),
  ])
  fs.writeFileSync(
    path.join(backupDir, 'supabase_campaigns_backup.json'),
    JSON.stringify({ campaigns: oldCamps || [], campaignExpenses: oldCampExps || [] }, null, 2),
    'utf8'
  )
  console.log('Backup saved to:', backupDir)

  // Fetch existing ERP clients & an admin user ID for created_by
  const [{ data: erpClients }, { data: adminProfiles }] = await Promise.all([
    sb.from('clients').select('id, name'),
    sb.from('profiles').select('id, role').limit(20),
  ])
  const clientByName = new Map(
    (erpClients || []).map((c) => [String(c.name || '').trim().toLowerCase(), c])
  )
  const adminProfile =
    (adminProfiles || []).find((p) =>
      ['admin', 'super admin', 'superadmin'].includes(String(p.role || '').toLowerCase())
    ) || (adminProfiles || [])[0]
  const createdBy = adminProfile?.id || '00000000-0000-0000-0000-000000000000'

  // 2. CLEAR EXISTING ACCOUNTING TRANSACTIONAL DATA ONLY
  const { error: delExpErr } = await sb
    .from('accounting_campaign_expenses')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')
  if (delExpErr) throw new Error('Failed clearing accounting_campaign_expenses: ' + delExpErr.message)

  const { error: delCampErr } = await sb
    .from('accounting_campaigns')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')
  if (delCampErr) throw new Error('Failed clearing accounting_campaigns: ' + delCampErr.message)

  // Reset preserved ledgerAccounts balances to 0
  const preservedLedgerAccounts = Array.isArray(baseStore.ledgerAccounts)
    ? baseStore.ledgerAccounts.map((acc) => ({
        ...acc,
        current_balance: 0,
      }))
    : []

  const nowIso = new Date().toISOString()

  // 3. BUILD NEW INCOME RECORDS
  const importedIncome = PDF_REVENUE.map((r, idx) => {
    const matchedClient = clientByName.get(r.client.trim().toLowerCase())
    return {
      id: `inc-pdf-${r.date}-${idx + 1}`,
      income_number: `INC-${r.date.slice(0, 7).replace('-', '')}-${String(idx + 1).padStart(4, '0')}`,
      income_date: r.date,
      client_id: matchedClient?.id || null,
      customer_name: matchedClient?.name || r.client,
      description: `${r.category} (${r.date})`,
      category: r.category,
      amount: r.amount,
      tax_type: 'No Tax',
      tax_rate: 0,
      tax_amount: 0,
      total_amount: r.amount,
      payment_method: 'Bank Transfer',
      cheque_status: 'Cleared',
      income_scope: r.category.toLowerCase() === 'retainer' ? 'RETAINER' : 'IN_HOUSE_OTHER',
      status: 'Received',
      received_amount: r.amount,
      pending_amount: 0,
      created_by: createdBy,
      created_at: nowIso,
      updated_at: nowIso,
    }
  }).sort((a, b) => b.income_date.localeCompare(a.income_date))

  // 4. SEPARATE CAMPAIGN EXPENSES vs REGULAR EXPENSES
  const campaignRows = PDF_EXPENSES.filter((e) => e.category.startsWith('Campaign - '))
  const regularExpenseRows = PDF_EXPENSES.filter((e) => !e.category.startsWith('Campaign - '))

  // Insert Padar Opening Campaign into Supabase
  const padarClient = clientByName.get('padar')
  const campTotals = { TRAVEL: 0, ACCOMMODATION: 0, FOOD: 0, OTHER: 0 }
  const campCatMap = {
    'Campaign - Travel': 'TRAVEL',
    'Campaign - Accommodation': 'ACCOMMODATION',
    'Campaign - Food': 'FOOD',
    'Campaign - Other Expense': 'OTHER',
  }
  for (const row of campaignRows) {
    const cat = campCatMap[row.category] || 'OTHER'
    campTotals[cat] += row.amount
  }
  const campDates = campaignRows.map((r) => r.date).sort()
  const { data: insertedCamp, error: insCampErr } = await sb
    .from('accounting_campaigns')
    .insert({
      name: 'Padar Opening Campaign',
      client_id: padarClient?.id || null,
      client_name: padarClient?.name || 'Padar',
      total_budget: 50000,
      start_date: campDates[0] || '2026-02-01',
      end_date: campDates[campDates.length - 1] || '2026-03-31',
      status: 'ACTIVE',
      travel_budget: Math.ceil(campTotals.TRAVEL / 1000) * 1000,
      accommodation_budget: Math.ceil(campTotals.ACCOMMODATION / 1000) * 1000,
      food_budget: Math.ceil(campTotals.FOOD / 1000) * 1000,
      other_budget: Math.ceil(campTotals.OTHER / 1000) * 1000,
      created_by: createdBy,
    })
    .select('*')
    .single()

  if (insCampErr || !insertedCamp) {
    throw new Error('Failed inserting Padar Opening Campaign: ' + (insCampErr?.message || 'unknown'))
  }

  const campaignExpenseInserts = campaignRows.map((row) => ({
    campaign_id: insertedCamp.id,
    expense_date: row.date,
    category: campCatMap[row.category] || 'OTHER',
    description: `${row.category.replace('Campaign - ', '')} expense`,
    amount: row.amount,
    payment_method: 'ONLINE',
    created_by: createdBy,
  }))

  const { error: insCampExpErr } = await sb
    .from('accounting_campaign_expenses')
    .insert(campaignExpenseInserts)
  if (insCampExpErr) {
    throw new Error('Failed inserting campaign expenses: ' + insCampExpErr.message)
  }

  // 5. BUILD REGULAR EXPENSES & VENDORS
  const genericVendorNames = new Set([
    'labour', 'materials', 'utilities', 'transport', 'furniture', 'infrastructure',
    'office setup', 'mouse', 'office cleaning', 'wireless mic', 'gimbal', 'uv filter',
    'mobile holder', 'hard disk', 'chair repair', 'account maintaince', 'feb month end',
    'theme purchase', 'photographer adv', 'shoot breakfast', 'videographer', 'light bill',
    'mom', 'domain registartion', 'shoot lunch', 'shoot travel siddhi', 'personal',
  ])
  const vendorMap = new Map()
  for (const e of regularExpenseRows) {
    const clean = e.vendor.trim()
    if (!clean || genericVendorNames.has(clean.toLowerCase())) continue
    const key = clean.toLowerCase()
    if (!vendorMap.has(key)) {
      vendorMap.set(key, {
        id: `vnd-pdf-${vendorMap.size + 1}`,
        name: clean,
        payment_terms: 'Net 30',
        status: 'Active',
        created_at: nowIso,
        updated_at: nowIso,
      })
    }
  }

  const importedExpenses = regularExpenseRows.map((e, idx) => {
    const v = vendorMap.get(e.vendor.trim().toLowerCase())
    return {
      id: `exp-pdf-${e.date}-${idx + 1}`,
      expense_number: `EXP-${e.date.slice(0, 7).replace('-', '')}-${String(idx + 1).padStart(4, '0')}`,
      expense_date: e.date,
      vendor_payee: e.vendor,
      vendor_id: v?.id || null,
      description: e.vendor,
      category: e.category,
      amount: e.amount,
      tax_type: 'No Tax',
      tax_rate: 0,
      tax_amount: 0,
      total_amount: e.amount,
      payment_method: 'Bank Transfer',
      cheque_status: 'Cleared',
      expense_scope: 'IN_HOUSE_OVERHEAD',
      status: 'Paid',
      paid_amount: e.amount,
      pending_amount: 0,
      created_by: createdBy,
      created_at: nowIso,
      updated_at: nowIso,
    }
  }).sort((a, b) => b.expense_date.localeCompare(a.expense_date))

  const nextStore = {
    ...baseStore,
    // Preserved definitions
    companySettings: baseStore.companySettings || { company_name: 'Triple S Production' },
    ledgerAccounts: preservedLedgerAccounts,
    costCenters: baseStore.costCenters || [],
    documentSeries: baseStore.documentSeries || [],
    accountingCategories: baseStore.accountingCategories || { income: [], expense: [] },
    bankAccounts: Array.isArray(baseStore.bankAccounts) ? baseStore.bankAccounts : [],
    // Cleared & replaced transactional data
    income: importedIncome,
    expenses: importedExpenses,
    vendors: Array.from(vendorMap.values()),
    ledger: [],
    journalEntries: [],
    receivables: [],
    recurringExpenses: [],
    retainers: [],
    invoices: [],
    quotations: [],
    receipts: [],
    vouchers: [],
    creditNotes: [],
    bankStatements: [],
    bankStatementLines: [],
    bankReconciliations: [],
    reconciliationMatches: [],
    reconciliationAuditLogs: [],
    email_logs: [],
    _metaUpdatedAt: Date.now(),
  }

  const serialized = JSON.stringify(nextStore, null, 2)
  fs.writeFileSync(tmpPath, serialized, 'utf8')
  fs.writeFileSync(scratchPath, serialized, 'utf8')

  const { error: uploadErr } = await sb.storage
    .from('accounting-attachments')
    .upload('system/accounting_store.json', Buffer.from(serialized, 'utf8'), {
      contentType: 'application/json',
      upsert: true,
    })
  if (uploadErr) {
    throw new Error('Failed uploading accounting_store.json to Supabase Storage: ' + uploadErr.message)
  }

  // 6. RECONCILE
  const { count: dbCampExpCount, data: dbCampExps } = await sb
    .from('accounting_campaign_expenses')
    .select('amount, expense_date', { count: 'exact' })

  const dbCampSum = (dbCampExps || []).reduce((s, r) => s + Number(r.amount || 0), 0)
  const storeIncSum = importedIncome.reduce((s, r) => s + Number(r.total_amount || 0), 0)
  const storeExpSum = importedExpenses.reduce((s, r) => s + Number(r.total_amount || 0), 0)

  console.log('--- RECONCILIATION ---')
  console.log(`Income: ${importedIncome.length} rows, ₹${storeIncSum} (Expected ₹314932)`)
  console.log(`Regular Expenses: ${importedExpenses.length} rows, ₹${storeExpSum}`)
  console.log(`Campaign Expenses (Supabase): ${dbCampExpCount} rows, ₹${dbCampSum}`)
  console.log(`Combined Expenses: ${importedExpenses.length + (dbCampExpCount || 0)} rows, ₹${storeExpSum + dbCampSum} (Expected ₹293741)`)
  console.log(`Vendors: ${nextStore.vendors.length}`)
}

runImport().catch((err) => {
  console.error('IMPORT FAILED:', err)
  process.exit(1)
})

