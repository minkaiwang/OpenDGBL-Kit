/**
 * RFC-4180 compliant zero-dependency CSV encoder and parser.
 */

export type CSVCellValue = string | number | boolean | null | undefined;

export function escapeCSVCell(value: CSVCellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCSV(
  headers: readonly string[],
  rows: readonly (readonly CSVCellValue[])[],
): string {
  const lines: string[] = [headers.map((h) => escapeCSVCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCSVCell(cell)).join(','));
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
