/**
 * Alumni management rules shared by the university Alumni tab and the
 * student/alumni Nexus page: employment statuses, CSV import, outcome totals
 * and invite links.
 */

export const EMPLOYMENT_STATUSES = [
  { id: "employed", label: "Employed" },
  { id: "self_employed", label: "Self-employed / own business" },
  { id: "internship", label: "Internship / learnership" },
  { id: "further_study", label: "Further study" },
  { id: "seeking", label: "Looking for work" },
  { id: "not_seeking", label: "Not looking for work" },
  { id: "unknown", label: "Not yet reported" },
] as const;

export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number]["id"];

const STATUS_IDS = new Set<string>(EMPLOYMENT_STATUSES.map((s) => s.id));

export function employmentLabel(id: string | null | undefined): string {
  return EMPLOYMENT_STATUSES.find((s) => s.id === id)?.label ?? "Not yet reported";
}

/** Statuses that count as "in work" for the employment rate. */
export const IN_WORK: ReadonlySet<string> = new Set(["employed", "self_employed", "internship"]);

export const MENTOR_TOPICS = [
  "Career advice",
  "CV and interviews",
  "Starting a business",
  "Postgraduate study",
  "Workplace skills",
  "Getting into my industry",
] as const;

export type AlumniImportRow = {
  full_name: string;
  email: string | null;
  phone: string | null;
  student_number: string | null;
  qualification: string | null;
  faculty: string | null;
  field_of_study: string | null;
  graduation_year: number | null;
  employment_status: EmploymentStatus;
  employer_name: string | null;
  job_title: string | null;
};

export type ImportError = { line: number; message: string };

/** Quote-aware CSV splitter (handles commas and new lines inside quotes). */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const HEADER_ALIASES: Record<keyof AlumniImportRow | "first_name" | "last_name", string[]> = {
  full_name: ["full name", "name", "full_name", "graduate name", "student name"],
  first_name: ["first name", "first_name", "firstname", "name(s)"],
  last_name: ["last name", "last_name", "surname", "lastname"],
  email: ["email", "email address", "e-mail", "personal email"],
  phone: ["phone", "cell", "cellphone", "mobile", "phone number", "contact number"],
  student_number: ["student number", "student_number", "student no", "student no.", "student id"],
  qualification: ["qualification", "degree", "diploma", "programme", "program"],
  faculty: ["faculty", "school", "department"],
  field_of_study: ["field", "field of study", "field_of_study", "major", "discipline"],
  graduation_year: ["graduation year", "graduation_year", "year graduated", "grad year", "year"],
  employment_status: ["employment status", "employment_status", "status", "current status"],
  employer_name: ["employer", "employer name", "company", "organisation", "organization"],
  job_title: ["job title", "job_title", "position", "role", "occupation"],
};

const STATUS_WORDS: Array<[RegExp, EmploymentStatus]> = [
  [/self|own business|entrepreneur/i, "self_employed"],
  [/intern|learnership|apprentice/i, "internship"],
  [/study|postgrad|honours|masters|phd/i, "further_study"],
  [/not (looking|seeking)/i, "not_seeking"],
  [/unemploy|looking|seeking/i, "seeking"],
  [/employ|working|job/i, "employed"],
];

export function normaliseStatus(raw: string | null | undefined): EmploymentStatus | null {
  const v = (raw ?? "").trim();
  if (!v) return "unknown";
  const id = v.toLowerCase().replace(/[\s-]+/g, "_");
  if (STATUS_IDS.has(id)) return id as EmploymentStatus;
  for (const [re, status] of STATUS_WORDS) if (re.test(v)) return status;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Parse a university's graduate list. Line numbers match the spreadsheet (header = line 1). */
export function parseAlumniCsv(text: string, now = new Date()): { rows: AlumniImportRow[]; errors: ImportError[] } {
  const table = splitCsv(text);
  const errors: ImportError[] = [];
  if (table.length < 2) return { rows: [], errors: [{ line: 1, message: "The file has no graduate rows under the header." }] };

  const header = table[0].map((h) => h.trim().toLowerCase());
  const col = (key: keyof typeof HEADER_ALIASES) => header.findIndex((h) => HEADER_ALIASES[key].includes(h));
  const idx = Object.fromEntries(
    (Object.keys(HEADER_ALIASES) as Array<keyof typeof HEADER_ALIASES>).map((k) => [k, col(k)]),
  ) as Record<keyof typeof HEADER_ALIASES, number>;

  if (idx.full_name < 0 && idx.first_name < 0) {
    return { rows: [], errors: [{ line: 1, message: "Add a 'Full name' column (or 'First name' and 'Surname')." }] };
  }

  const maxYear = now.getFullYear() + 1;
  const rows: AlumniImportRow[] = [];
  const seenEmails = new Set<string>();

  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (k: keyof typeof HEADER_ALIASES) => (idx[k] >= 0 ? (cells[idx[k]] ?? "").trim() : "");
    const opt = (k: keyof typeof HEADER_ALIASES) => get(k) || null;

    const name = get("full_name") || [get("first_name"), get("last_name")].filter(Boolean).join(" ");
    if (name.length < 2) {
      errors.push({ line, message: "Name is missing." });
      return;
    }
    const email = get("email").toLowerCase() || null;
    if (email && !EMAIL_RE.test(email)) {
      errors.push({ line, message: `Email "${email}" is not valid.` });
      return;
    }
    if (email) {
      if (seenEmails.has(email)) {
        errors.push({ line, message: `Email ${email} appears twice in this file.` });
        return;
      }
    }
    let year: number | null = null;
    const yearRaw = get("graduation_year");
    if (yearRaw) {
      year = Number(yearRaw.match(/\d{4}/)?.[0]);
      if (!Number.isInteger(year) || year < 1950 || year > maxYear) {
        errors.push({ line, message: `Graduation year "${yearRaw}" must be between 1950 and ${maxYear}.` });
        return;
      }
    }
    const status = normaliseStatus(get("employment_status"));
    if (!status) {
      errors.push({ line, message: `Employment status "${get("employment_status")}" is not recognised.` });
      return;
    }
    if (email) seenEmails.add(email);
    rows.push({
      full_name: name,
      email,
      phone: opt("phone"),
      student_number: opt("student_number"),
      qualification: opt("qualification"),
      faculty: opt("faculty"),
      field_of_study: opt("field_of_study"),
      graduation_year: year,
      employment_status: status,
      employer_name: opt("employer_name"),
      job_title: opt("job_title"),
    });
  });
  return { rows, errors };
}

export type OutcomeInput = {
  employment_status: string;
  graduation_year: number | null;
  user_id: string | null;
  open_to_mentor: boolean;
};

export type OutcomeSummary = {
  total: number;
  joined: number;
  reported: number;
  inWork: number;
  furtherStudy: number;
  seeking: number;
  mentors: number;
  /** Share of graduates who reported a status that are in work (0–100). */
  employmentRate: number;
  /** Share of all graduates who have reported a status (0–100). */
  responseRate: number;
  byStatus: Record<string, number>;
  byYear: Array<{ year: number | null; total: number; inWork: number; furtherStudy: number; seeking: number }>;
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

export function summariseOutcomes(rows: OutcomeInput[]): OutcomeSummary {
  const byStatus: Record<string, number> = Object.fromEntries(EMPLOYMENT_STATUSES.map((s) => [s.id, 0]));
  const years = new Map<number | null, { total: number; inWork: number; furtherStudy: number; seeking: number }>();
  let joined = 0;
  let mentors = 0;
  for (const r of rows) {
    const status = STATUS_IDS.has(r.employment_status) ? r.employment_status : "unknown";
    byStatus[status] += 1;
    if (r.user_id) joined += 1;
    if (r.open_to_mentor) mentors += 1;
    const y = years.get(r.graduation_year) ?? { total: 0, inWork: 0, furtherStudy: 0, seeking: 0 };
    y.total += 1;
    if (IN_WORK.has(status)) y.inWork += 1;
    if (status === "further_study") y.furtherStudy += 1;
    if (status === "seeking") y.seeking += 1;
    years.set(r.graduation_year, y);
  }
  const total = rows.length;
  const reported = total - byStatus.unknown;
  const inWork = byStatus.employed + byStatus.self_employed + byStatus.internship;
  return {
    total,
    joined,
    reported,
    inWork,
    furtherStudy: byStatus.further_study,
    seeking: byStatus.seeking,
    mentors,
    employmentRate: pct(inWork, reported),
    responseRate: pct(reported, total),
    byStatus,
    byYear: [...years.entries()]
      .map(([year, v]) => ({ year, ...v }))
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0)),
  };
}

/** Sign-up link a university sends to an uploaded graduate; their record links once they verify this email. */
export function alumniInviteLink(origin: string): string {
  return `${origin.replace(/\/$/, "")}/auth?mode=signup&as=graduate`;
}

export function alumniInviteMessage(origin: string, universityName: string, fullName: string, email: string | null): string {
  const first = fullName.split(/\s+/)[0] || "there";
  return [
    `Hi ${first},`,
    ``,
    `${universityName} invites you to join our alumni network on Grow-Link Nexus.`,
    `You'll get job and graduate-programme matches, a LinkedIn profile builder, alumni events, and the chance to mentor current students.`,
    ``,
    `Create your free account here${email ? ` using ${email}` : ""}: ${alumniInviteLink(origin)}`,
    `Choose "Graduate" when you sign up and your alumni record will link automatically once you confirm your email.`,
  ].join("\n");
}
