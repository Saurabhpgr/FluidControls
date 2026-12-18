import * as XLSX from 'xlsx'

export interface ExportColumn {
  key: string
  label: string
  formatter?: (value: unknown) => string
}

const DEFAULT_DEPARTMENTS = ['Information Technology', 'Operations', 'Finance']
const TEMPLATE_HEADERS = ['Employee Code', 'Name', 'Email', 'Department', 'Designation', 'Status']

function buildSampleEmployeeRows(existingDepartments: string[]) {
  const depts = existingDepartments.length > 0 ? existingDepartments : DEFAULT_DEPARTMENTS
  return [
    {
      'Employee Code': 'FC101',
      Name: 'Vikram Malhotra',
      Email: 'vikram.malhotra@fluidcontrol.com',
      Department: depts[0] || DEFAULT_DEPARTMENTS[0],
      Designation: 'Senior System Engineer',
      Status: 'Active',
    },
    {
      'Employee Code': 'FC102',
      Name: 'Meera Sen',
      Email: 'meera.sen@fluidcontrol.com',
      Department: depts[1] || DEFAULT_DEPARTMENTS[1],
      Designation: 'Quality Inspector',
      Status: 'Active',
    },
    {
      'Employee Code': 'FC103',
      Name: 'Rohan Deshmukh',
      Email: 'rohan.deshmukh@fluidcontrol.com',
      Department: depts[2] || DEFAULT_DEPARTMENTS[2],
      Designation: 'Financial Analyst',
      Status: 'Active',
    },
  ]
}

function triggerCsvDownload(csvBody: string, filename: string) {
  const csvContent = '\uFEFF' + csvBody
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', `${filename}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Sanitizes cell values to prevent CSV / Excel Formula Injection (DDE attack vectors).
 * Cells starting with '=', '+', '-', '@', '\t', '\r' are prefixed with an apostrophe.
 */
export function sanitizeCellValue(val: unknown): unknown {
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (
      trimmed.startsWith('=') ||
      trimmed.startsWith('+') ||
      trimmed.startsWith('-') ||
      trimmed.startsWith('@') ||
      trimmed.startsWith('\t') ||
      trimmed.startsWith('\r')
    ) {
      return `'${val}`
    }
  }
  return val
}

export function exportToExcel<T extends Record<string, unknown>>(
  data: T[],
  columns: ExportColumn[],
  filename: string,
  sheetName = 'Sheet1'
) {
  const rows = data.map(item =>
    Object.fromEntries(
      columns.map(col => {
        const rawVal = col.formatter ? col.formatter(item[col.key]) : (item[col.key] ?? '')
        return [col.label, sanitizeCellValue(rawVal)]
      })
    )
  )

  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, `${filename}.xlsx`)
}

/**
 * Exports data as CSV with UTF-8 BOM for Microsoft Excel / Google Sheets compatibility.
 */
export function exportToCsv<T extends Record<string, unknown>>(
  data: T[],
  columns: ExportColumn[],
  filename: string
) {
  const headers = columns.map(c => `"${c.label.replace(/"/g, '""')}"`).join(',')
  const rows = data.map(item =>
    columns
      .map(col => {
        const raw = col.formatter ? col.formatter(item[col.key]) : (item[col.key] ?? '')
        const sanitized = String(sanitizeCellValue(raw)).replace(/"/g, '""')
        return `"${sanitized}"`
      })
      .join(',')
  )

  triggerCsvDownload([headers, ...rows].join('\r\n'), filename)
}

/**
 * Generates and downloads an Excel template (.xlsx) for importing employees.
 */
export function downloadEmployeeTemplate(existingDepartments: string[] = DEFAULT_DEPARTMENTS) {
  const sampleData = buildSampleEmployeeRows(existingDepartments)
  const ws = XLSX.utils.json_to_sheet(sampleData)
  ws['!cols'] = [
    { wch: 18 },
    { wch: 24 },
    { wch: 36 },
    { wch: 28 },
    { wch: 28 },
    { wch: 14 },
  ]

  const instructionsData = [
    ['FluidControl ETMS — Employee Import Guide'],
    [''],
    ['Column', 'Required', 'Description', 'Example'],
    ['Employee Code', 'YES', 'Unique ID for the employee. Duplicate codes in DB will be updated.', 'FC101'],
    ['Name', 'YES', 'Full name of the employee.', 'Vikram Malhotra'],
    ['Email', 'YES', 'Valid corporate or personal email address.', 'vikram@fluidcontrol.com'],
    ['Department', 'YES', 'Department name. New departments will be created automatically.', existingDepartments[0] || DEFAULT_DEPARTMENTS[0]],
    ['Designation', 'YES', 'Job title or role of the employee.', 'Senior Engineer'],
    ['Status', 'NO', 'Active or Inactive (defaults to Active if blank).', 'Active'],
    [''],
    ['Available Departments in System:'],
    ...existingDepartments.map(d => [d]),
  ]
  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionsData)
  wsInstructions['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 45 }, { wch: 30 }]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Employees')
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions & Depts')
  XLSX.writeFile(wb, 'FluidControl_Employee_Import_Template.xlsx')
}

/**
 * Generates and downloads a CSV template for importing employees.
 */
export function downloadEmployeeCsvTemplate(existingDepartments: string[] = DEFAULT_DEPARTMENTS) {
  const sampleRows = buildSampleEmployeeRows(existingDepartments).map(row =>
    TEMPLATE_HEADERS.map(h => `"${row[h as keyof typeof row]}"`).join(',')
  )
  triggerCsvDownload([TEMPLATE_HEADERS.join(','), ...sampleRows].join('\r\n'), 'FluidControl_Employee_Import_Template')
}

/**
 * Parses an uploaded Excel or CSV file into an array of JSON objects.
 */
export function parseExcelFile(file: File): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = e => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer)
        const workbook = XLSX.read(data, { type: 'array' })
        const firstSheetName = workbook.SheetNames[0]
        const worksheet = workbook.Sheets[firstSheetName]
        const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '', raw: false })

        const cleaned = rawJson
          .map(row => {
            const normalizedRow: Record<string, unknown> = {}
            for (const [k, v] of Object.entries(row)) {
              normalizedRow[k.trim()] = typeof v === 'string' ? v.trim() : v
            }
            return normalizedRow
          })
          .filter(row => Object.values(row).some(v => v !== '' && v !== null && v !== undefined))

        resolve(cleaned)
      } catch (err) {
        reject(err)
      }
    }
    reader.onerror = err => reject(err)
    reader.readAsArrayBuffer(file)
  })
}
