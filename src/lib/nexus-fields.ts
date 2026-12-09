/**
 * Shared catalogue of Nexus career fields and opportunity types.
 * One list drives the admin form, the AI collector, student filters and the
 * profile picker so every screen offers the same breadth of fields.
 */

export type OpportunityTypeOption = { value: string; label: string };

export const OPPORTUNITY_TYPES: OpportunityTypeOption[] = [
  { value: "bursary", label: "Bursary" },
  { value: "scholarship", label: "Scholarship" },
  { value: "internship", label: "Internship" },
  { value: "learnership", label: "Learnership" },
  { value: "apprenticeship", label: "Apprenticeship (trades)" },
  { value: "skills_programme", label: "Skills / short course" },
  { value: "work_placement", label: "Work placement / practicum" },
  { value: "graduate_programme", label: "Graduate programme" },
  { value: "job", label: "Job" },
  { value: "part_time", label: "Part-time / contract" },
  { value: "vacation_work", label: "Vacation work" },
  { value: "fellowship", label: "Fellowship / research" },
  { value: "volunteering", label: "Volunteering / community service" },
  { value: "entrepreneurship", label: "Entrepreneurship" },
];

export const OPPORTUNITY_TYPE_VALUES = OPPORTUNITY_TYPES.map((t) => t.value);

export function opportunityTypeLabel(value: string): string {
  return OPPORTUNITY_TYPES.find((t) => t.value === value)?.label ?? value.replace(/_/g, " ");
}

export type CareerField = {
  id: string;
  label: string;
  group:
    | "Professions"
    | "Business & technology"
    | "Science & health"
    | "Technical & vocational"
    | "Creative & services";
  /** Lower-case words matched against an opportunity's title, sector and description. */
  keywords: string[];
  /** Broad words trusted only in the sector box ("Education" as a sector is a
   *  teaching listing, but "higher education studies" in a description is not). */
  sectorKeywords?: string[];
};

export const CAREER_FIELDS: CareerField[] = [
  // Professions
  {
    id: "education",
    label: "Teaching & Education",
    group: "Professions",
    sectorKeywords: ["education"],
    keywords: [
      "teach",
      "teacher education",
      "bachelor of education",
      "educator",
      "foundation phase",
      "ecd",
      "early childhood",
      "lecturer",
      "tutor",
      "b.ed",
      "pgce",
      "funza lushaka",
      "school principal",
    ],
  },
  {
    id: "social_work",
    label: "Social Work & Community Development",
    group: "Professions",
    keywords: [
      "social work",
      "community development",
      "child and youth care",
      "welfare",
      "social development",
      "ngo",
      "counsell",
      "social auxiliary",
    ],
  },
  {
    id: "law",
    label: "Law & Legal Services",
    group: "Professions",
    keywords: [
      "law",
      "legal",
      "llb",
      "attorney",
      "advocate",
      "paralegal",
      "articles of clerkship",
      "magistrate",
      "justice",
      "conveyanc",
      "compliance officer",
      "litigation",
    ],
  },
  {
    id: "public_service",
    label: "Public Service & Government",
    group: "Professions",
    keywords: [
      "public service",
      "government",
      "municipal",
      "public administration",
      "public policy",
      "dpsa",
      "local government",
      "public sector",
    ],
  },
  {
    id: "psychology",
    label: "Psychology & Counselling",
    group: "Professions",
    keywords: ["psycholog", "counsell", "mental health", "therapist"],
  },
  {
    id: "safety_security",
    label: "Policing, Safety & Defence",
    group: "Professions",
    keywords: [
      "police",
      "saps",
      "defence",
      "sandf",
      "security officer",
      "correctional",
      "traffic officer",
      "emergency services",
      "firefight",
      "occupational health and safety",
    ],
  },

  // Business & technology
  {
    id: "finance",
    label: "Accounting, Finance & Banking",
    group: "Business & technology",
    keywords: [
      "accountant",
      "accounting",
      "finance",
      "financial",
      "audit",
      "banking",
      "taxation",
      "tax practitioner",
      "actuar",
      "investment",
      "ca(sa)",
      "saica",
      "bookkeep",
      "insurance",
    ],
  },
  {
    id: "business",
    label: "Business, Management & HR",
    group: "Business & technology",
    keywords: [
      "business administration",
      "business management",
      "business studies",
      "commerce",
      "bcom",
      "management trainee",
      "human resource",
      "hr",
      "office administration",
      "project manage",
      "supply chain",
      "logistics",
      "procurement",
    ],
  },
  {
    id: "marketing",
    label: "Marketing, Sales & Communications",
    group: "Business & technology",
    keywords: [
      "marketing",
      "sales",
      "corporate communications",
      "communication science",
      "public relations",
      "brand",
      "advertis",
    ],
  },
  {
    id: "ict",
    label: "ICT, Software & Data",
    group: "Business & technology",
    keywords: [
      "ict",
      "software",
      "developer",
      "programm",
      "data",
      "information technology",
      "it support",
      "it technician",
      "computer science",
      "cyber",
      "network engineer",
      "network admin",
      "cloud",
      "information systems",
    ],
  },
  {
    id: "entrepreneurship",
    label: "Entrepreneurship & Small Business",
    group: "Business & technology",
    keywords: [
      "entrepreneur",
      "startup",
      "start-up",
      "small business",
      "sme",
      "enterprise development",
      "nyda",
      "seda",
    ],
  },

  // Science & health
  {
    id: "engineering",
    label: "Engineering",
    group: "Science & health",
    keywords: [
      "engineer",
      "civil engineer",
      "mechanical engineer",
      "electrical engineer",
      "chemical engineer",
      "mechatronic",
      "industrial engineer",
    ],
  },
  {
    id: "health",
    label: "Health Sciences, Nursing & Medicine",
    group: "Science & health",
    sectorKeywords: ["health"],
    keywords: [
      "health science",
      "nurs",
      "medicine",
      "mbchb",
      "medical practitioner",
      "medical doctor",
      "pharmac",
      "clinical",
      "hospital",
      "radiograph",
      "physiotherap",
      "dental",
      "emergency care",
      "paramedic",
      "occupational therap",
      "dietetic",
    ],
  },
  {
    id: "science",
    label: "Natural Sciences & Research",
    group: "Science & health",
    keywords: [
      "natural science",
      "research",
      "biolog",
      "chemistry",
      "physics",
      "mathematic",
      "statistic",
      "laboratory",
      "bsc",
    ],
  },
  {
    id: "agriculture",
    label: "Agriculture, Environment & Forestry",
    group: "Science & health",
    keywords: [
      "agricultur",
      "farm",
      "environmental",
      "forestry",
      "conservation",
      "agri",
      "veterinar",
      "animal",
      "horticultur",
      "fisheries",
    ],
  },
  {
    id: "mining",
    label: "Mining, Energy & Built Environment",
    group: "Science & health",
    keywords: [
      "mining",
      "mine",
      "energy",
      "renewable",
      "solar",
      "architect",
      "quantity survey",
      "construction",
      "property",
      "town planning",
      "geolog",
      "built environment",
    ],
  },

  // Technical & vocational
  {
    id: "trades_electrical",
    label: "Electrical & Electronics Trades",
    group: "Technical & vocational",
    keywords: ["electrician", "electrical", "electronics", "solar install", "instrumentation"],
  },
  {
    id: "trades_mechanical",
    label: "Mechanical, Motor & Welding Trades",
    group: "Technical & vocational",
    keywords: [
      "fitter",
      "turner",
      "boilermaker",
      "weld",
      "motor mechanic",
      "diesel mechanic",
      "millwright",
      "automotive",
      "panel beat",
      "rigger",
      "mechanic",
    ],
  },
  {
    id: "trades_building",
    label: "Building, Plumbing & Carpentry",
    group: "Technical & vocational",
    keywords: [
      "plumb",
      "carpent",
      "joiner",
      "bricklay",
      "tiling",
      "painter",
      "artisan",
      "construction worker",
    ],
  },
  {
    id: "tvet",
    label: "TVET, NCV & Artisan Programmes",
    group: "Technical & vocational",
    keywords: [
      "tvet",
      "ncv",
      "n1",
      "n2",
      "n3",
      "n4",
      "n5",
      "n6",
      "nated",
      "artisan",
      "trade test",
      "seta",
      "apprentice",
      "vocational",
      "occupational certificate",
      "qcto",
    ],
  },
  {
    id: "transport",
    label: "Transport, Aviation & Maritime",
    group: "Technical & vocational",
    keywords: [
      "transport and logistics",
      "transport management",
      "aviation",
      "pilot",
      "maritime",
      "rail",
      "freight",
      "airport",
      "cabin crew",
      "code 10",
      "code 14",
    ],
  },
  {
    id: "manufacturing",
    label: "Manufacturing & Production",
    group: "Technical & vocational",
    keywords: [
      "manufactur",
      "production",
      "factory",
      "machine operator",
      "quality control",
      "process technician",
    ],
  },

  // Creative & services
  {
    id: "hospitality",
    label: "Hospitality, Tourism & Culinary",
    group: "Creative & services",
    keywords: [
      "hospitality",
      "tourism",
      "hotel",
      "chef",
      "culinary",
      "cook",
      "food and beverage",
      "events",
    ],
  },
  {
    id: "creative",
    label: "Creative Arts, Media & Design",
    group: "Creative & services",
    keywords: [
      "fine art",
      "visual art",
      "arts",
      "graphic design",
      "designer",
      "interior design",
      "media",
      "journalism",
      "film",
      "music",
      "photograph",
      "fashion",
      "content creat",
      "broadcast",
      "animation",
    ],
  },
  {
    id: "beauty_wellness",
    label: "Hair, Beauty & Wellness",
    group: "Creative & services",
    keywords: ["hair", "beauty", "cosmetolog", "nail", "salon", "fitness", "sport"],
  },
  {
    id: "languages",
    label: "Languages, Humanities & Social Sciences",
    group: "Creative & services",
    keywords: [
      "languages",
      "translat",
      "interpreter",
      "humanities",
      "historian",
      "sociolog",
      "political",
      "anthropolog",
      "linguist",
      "social science",
    ],
  },
];

export const CAREER_FIELD_GROUPS = Array.from(new Set(CAREER_FIELDS.map((f) => f.group)));

export function careerFieldLabel(id: string): string {
  return CAREER_FIELDS.find((f) => f.id === id)?.label ?? id;
}

type OpportunityText = {
  title?: string | null;
  sector?: string | null;
  description?: string | null;
  provider_org?: string | null;
};

const patternCache = new Map<string, RegExp>();
// Keywords match at the start of a word, so "tax" never matches "taxi" and
// "art" style prefixes cannot leak into words like "department".
function keywordPattern(keyword: string): RegExp {
  let re = patternCache.get(keyword);
  if (!re) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    re = new RegExp(`(^|[^a-z0-9])${escaped}`);
    patternCache.set(keyword, re);
  }
  return re;
}

/** True when an opportunity belongs to the given career field. */
export function opportunityInField(o: OpportunityText, fieldId: string): boolean {
  const field = CAREER_FIELDS.find((f) => f.id === fieldId);
  if (!field) return false;
  const sector = (o.sector ?? "").trim().toLowerCase();
  // An admin-chosen field label is an exact, reliable signal.
  if (sector && sector === field.label.toLowerCase()) return true;
  if (sector && field.sectorKeywords?.some((k) => keywordPattern(k).test(sector))) return true;
  const hay =
    `${o.title ?? ""} ${o.sector ?? ""} ${o.description ?? ""} ${o.provider_org ?? ""}`.toLowerCase();
  return field.keywords.some((k) => keywordPattern(k).test(hay));
}

/** All career fields an opportunity belongs to. */
export function fieldsForOpportunity(o: OpportunityText): string[] {
  return CAREER_FIELDS.filter((f) => opportunityInField(o, f.id)).map((f) => f.id);
}

/** Field labels as a plain list, for AI prompts. */
export const CAREER_FIELD_LABELS = CAREER_FIELDS.map((f) => f.label);

/** Students rank their disciplines: at least a 1st, 2nd and 3rd choice. */
export const MIN_DISCIPLINE_CHOICES = 3;
export const MAX_DISCIPLINE_CHOICES = 5;

export function choiceOrdinal(index: number): string {
  const n = index + 1;
  const suffix = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
  return `${n}${suffix} choice`;
}

/** Returns a plain-language problem with the ranked choices, or null when valid. */
export function validateDisciplineChoices(choices: string[]): string | null {
  const picked = choices.map((c) => c.trim()).filter(Boolean);
  for (let i = 0; i < MIN_DISCIPLINE_CHOICES; i++) {
    if (!choices[i]?.trim()) return `Please pick your ${choiceOrdinal(i)} discipline.`;
  }
  if (picked.length > MAX_DISCIPLINE_CHOICES)
    return `You can rank up to ${MAX_DISCIPLINE_CHOICES} disciplines.`;
  if (picked.some((c) => !CAREER_FIELDS.some((f) => f.id === c)))
    return "One of your disciplines is not recognised.";
  if (new Set(picked).size !== picked.length) return "Each choice must be a different discipline.";
  return null;
}

/** Extra ranking points for a listing in a student's ranked discipline (1st choice counts most). */
export function disciplineChoiceBoost(o: OpportunityText, choices: string[]): number {
  const weights = [20, 14, 10, 6, 4];
  const rank = choices.findIndex((c) => c && opportunityInField(o, c));
  return rank === -1 ? 0 : (weights[rank] ?? 0);
}

/**
 * Kinds of help a student can ask Nexus for. A student picks one or more, and
 * matches are produced separately for each so no chosen category comes back empty.
 */
export type AssistanceCategory = {
  id: string;
  label: string;
  description: string;
  types: string[];
};

export const ASSISTANCE_CATEGORIES: AssistanceCategory[] = [
  {
    id: "bursary",
    label: "Bursaries",
    description: "Bursaries and scholarships to pay for study",
    types: ["bursary", "scholarship"],
  },
  {
    id: "internship",
    label: "Internships",
    description: "Internships, vacation work and work placements",
    types: ["internship", "vacation_work", "work_placement"],
  },
  {
    id: "graduate_programme",
    label: "Graduate programmes",
    description: "Graduate and trainee programmes after you qualify",
    types: ["graduate_programme"],
  },
  {
    id: "job",
    label: "Jobs",
    description: "Full-time, part-time and contract jobs",
    types: ["job", "part_time"],
  },
  {
    id: "learnership",
    label: "Learnerships",
    description: "Paid learnerships and skills programmes",
    types: ["learnership", "skills_programme"],
  },
  {
    id: "apprenticeship",
    label: "Apprenticeships",
    description: "Artisan and trade apprenticeships",
    types: ["apprenticeship"],
  },
];

export function assistanceLabel(id: string): string {
  return ASSISTANCE_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

/** Keeps known categories in catalogue order, without duplicates. */
export function cleanAssistanceChoices(ids: string[]): string[] {
  const wanted = new Set(ids);
  return ASSISTANCE_CATEGORIES.filter((c) => wanted.has(c.id)).map((c) => c.id);
}

/** Problem with the chosen help categories, or null when at least one is picked. */
export function validateAssistanceChoices(ids: string[]): string | null {
  return cleanAssistanceChoices(ids).length
    ? null
    : "Pick at least one thing you want help with, for example Bursaries or Jobs.";
}

/** The assistance category an opportunity type belongs to, if any. */
export function assistanceForType(type: string): string | null {
  return ASSISTANCE_CATEGORIES.find((c) => c.types.includes(type))?.id ?? null;
}

/** Opportunity types covered by the chosen categories. */
export function typesForAssistance(ids: string[]): string[] {
  return ASSISTANCE_CATEGORIES.filter((c) => ids.includes(c.id)).flatMap((c) => c.types);
}

/**
 * Picks listings to score so every chosen category is represented: up to
 * `perCategory` listings of each category, earliest closing first.
 */
export function pickListingsPerCategory<T extends { id: string; type: string }>(
  listings: T[],
  categories: string[],
  perCategory: number,
): T[] {
  const picked = new Map<string, T>();
  for (const cat of cleanAssistanceChoices(categories)) {
    const types = typesForAssistance([cat]);
    for (const o of listings.filter((l) => types.includes(l.type)).slice(0, perCategory))
      picked.set(o.id, o);
  }
  return [...picked.values()];
}
