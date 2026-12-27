/**
 * RFC-4180 compliant zero-dependency CSV encoder and parser with
 * default spreadsheet formula-injection neutralization (OWASP CSV Injection defense).
 */

export type CSVCellValue = string | number | boolean | null | undefined;

export interface CSVEncodeOptions {
  /**
   * Neutralize potential Excel/Calc formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`)
   * on non-numeric strings by prepending `'`. Defaults to `true`.
   */
  protectFormulaInjection?: boolean;
}

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const PURE_NUMBER_STRING_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

export function escapeCSVCell(
  value: CSVCellValue,
  protectFormulaInjection = true,
): string {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);

  if (
    protectFormulaInjection &&
    typeof value === 'string' &&
    FORMULA_TRIGGER_RE.test(str) &&
    !PURE_NUMBER_STRING_RE.test(str)
  ) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCSV(
  headers: readonly string[],
  rows: readonly (readonly CSVCellValue[])[],
  options?: CSVEncodeOptions,
): string {
  const protect = options?.protectFormulaInjection ?? true;
  const lines: string[] = [headers.map((h) => escapeCSVCell(h, protect)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCSVCell(cell, protect)).join(','));
  }
  return lines.join('\n');
}

/**
 * Parses an RFC-4180 CSV string into a 2D array of string cells.
 */
export function parseCSV(csv: string): string[][] {
  if (csv.length === 0) {
    return [];
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (csv[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  rows.push(row);
  return rows;
}
