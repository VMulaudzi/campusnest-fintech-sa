/**
 * File-format assertions shared by the download integrity checks.
 *
 * A download is only correct when three things agree:
 *   1. the filename extension,
 *   2. the MIME type the app tagged the blob with, and
 *   3. the actual bytes on disk (the file signature / magic number).
 *
 * A PDF served as `application/octet-stream`, or an `.xlsx` that is really a
 * CSV, both open as garbage on the user's machine — so we check all three.
 */

export type FormatKind = "pdf" | "xlsx" | "csv";

export type FormatSpec = {
  extensions: string[];
  /** Accepted MIME types, ignoring any `; charset=` suffix. */
  mimes: string[];
  /** Human description of the expected signature, used in failure output. */
  signature: string;
  check: (bytes: Uint8Array) => string | null;
};

const startsWith = (bytes: Uint8Array, ascii: string) =>
  ascii.split("").every((ch, i) => bytes[i] === ch.charCodeAt(0));

const hex = (bytes: Uint8Array, n = 8) =>
  Array.from(bytes.slice(0, n))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export const FORMATS: Record<FormatKind, FormatSpec> = {
  pdf: {
    extensions: [".pdf"],
    mimes: ["application/pdf"],
    signature: "%PDF-",
    check: (bytes) => {
      if (!startsWith(bytes, "%PDF-")) return `expected %PDF- header, got 0x${hex(bytes)}`;
      return null;
    },
  },
  xlsx: {
    extensions: [".xlsx"],
    mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    // XLSX is an OOXML ZIP container: local file header PK\x03\x04.
    signature: "PK\\x03\\x04 (zip container)",
    check: (bytes) => {
      const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
      if (!zip) return `expected zip/OOXML header 504b0304, got 0x${hex(bytes, 4)}`;
      return null;
    },
  },
  csv: {
    extensions: [".csv"],
    mimes: ["text/csv"],
    signature: "UTF-8 text (optional BOM), no binary container header",
    check: (bytes) => {
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "file is a zip container, not CSV text";
      if (startsWith(bytes, "%PDF-")) return "file is a PDF, not CSV text";
      let body = bytes;
      if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) body = bytes.slice(3);
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(body);
      } catch {
        return "file is not valid UTF-8 text";
      }
      if (!text.trim()) return "file is empty";
      const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
      if (!firstLine.includes(",")) return `header row has no delimiter: ${JSON.stringify(firstLine.slice(0, 80))}`;
      // eslint-disable-next-line no-control-regex
      if (/[\x00-\x08\x0e-\x1f]/.test(text.slice(0, 4096))) return "file contains binary control characters";
      return null;
    },
  },
};

export function baseMime(mime: string) {
  return (mime || "").split(";")[0].trim().toLowerCase();
}

/** Validate a downloaded artefact against its expected format. Returns problems. */
export function verifyArtifact(
  kind: FormatKind,
  input: { filename: string; mime: string; bytes: Uint8Array },
): string[] {
  const spec = FORMATS[kind];
  const problems: string[] = [];
  const name = input.filename.toLowerCase();

  if (!spec.extensions.some((ext) => name.endsWith(ext))) {
    problems.push(`filename "${input.filename}" does not end in ${spec.extensions.join(" | ")}`);
  }
  const mime = baseMime(input.mime);
  if (!mime) problems.push("no MIME type set on the download (browser will guess)");
  else if (!spec.mimes.includes(mime)) problems.push(`MIME "${mime}" is not one of ${spec.mimes.join(" | ")}`);

  if (input.bytes.length === 0) problems.push("file is 0 bytes");
  else {
    const sig = spec.check(input.bytes);
    if (sig) problems.push(`signature mismatch (want ${spec.signature}): ${sig}`);
  }
  return problems;
}
