import * as XLSX from "xlsx";
import { saveBlob } from "@/lib/download";

/**
 * Writes a workbook through the shared blob download path.
 *
 * `XLSX.writeFile` uses its own anchor trick that is silently blocked in
 * embedded previews and produces files with no MIME type, so templates often
 * downloaded but refused to open. Routing through `saveBlob` gives every
 * template the same correct extension, MIME type and open-in-tab fallback.
 */
export function saveWorkbook(wb: XLSX.WorkBook, filename: string) {
  const bookType = filename.toLowerCase().endsWith(".csv") ? "csv" : "xlsx";
  const out = XLSX.write(wb, { type: "array", bookType });
  const type =
    bookType === "csv"
      ? "text/csv;charset=utf-8;"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  saveBlob(new Blob([out], { type }), filename);
}

/** Build a one-sheet workbook from rows of cells and download it (used by templates and checks). */
export function saveSheet(rows: (string | number | null)[][], filename: string, sheetName = "Sheet1") {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
  saveWorkbook(wb, filename);
}
