/**
 * Reconstructs drizzle/schema.ts from the historical migration SQL and the
 * generated Supabase types. Code-only reconstruction: run `bun run
 * scripts/generate-drizzle-schema.ts` to regenerate. The output is
 * best-effort — column types, nullability, defaults and primary keys come
 * from CREATE TABLE statements in supabase/migrations and
 * drizzle/migrations; anything unparseable falls back to the coarse types
 * in src/integrations/supabase/types.ts and is flagged in the report.
 *
 * Database functions, triggers, views, policies and grants are NOT table
 * definitions; they are carried into owned SQL migrations separately (see
 * drizzle/migrations and PROVIDER_CONNECTIONS.md section 2).
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

type Col = {
  name: string;
  pg: string; // pg type or best-effort guess
  array?: boolean;
  notNull?: boolean;
  hasDefault?: boolean;
  primaryKey?: boolean;
  source: "sql" | "fallback";
};

type Table = { name: string; cols: Map<string, Col> };

const warn: string[] = [];

// ---------- 1. Parse CREATE TABLE statements from every migration SQL file
const sqlDirs = ["supabase/migrations", "drizzle/migrations"];
const tables = new Map<string, Table>();
const enumsFound = new Map<string, string[]>(); // enum name -> labels
const dropped = new Set<string>();

const pgTypeRe =
  /^\s*"?([a-zA-Z_0-9]+)"?\s+(public\.)?(timestamptz|timetz|[a-zA-Z_0-9\[\]]+|character varying\([0-9]+\)|numeric\([0-9, ]+\)|varchar\([0-9]+\)|timestamp with(out )? time zone|double precision|time with(out )? time zone)(\[\])?\s*(.*)$/;

function parseCreateTable(sql: string, fname: string) {
  // strip comments
  sql = sql.replace(/--[^\n]*/g, "");
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_0-9]+)"?\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) {
    const name = m[1];
    // find matching close paren
    let depth = 0;
    let i = re.lastIndex - 1; // at the '('
    let end = -1;
    for (; i < sql.length; i++) {
      const c = sql[i];
      if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) {
      warn.push(`${fname}: unbalanced CREATE TABLE for ${name}`);
      continue;
    }
    const body = sql.slice(re.lastIndex, end);
    const t: Table = { name, cols: new Map() };
    // split top-level commas
    const parts: string[] = [];
    let d = 0;
    let cur = "";
    for (const c of body) {
      if (c === "(") d++;
      if (c === ")") d--;
      if (c === "," && d === 0) {
        parts.push(cur);
        cur = "";
      } else cur += c;
    }
    if (cur.trim()) parts.push(cur);
    const pkCols = new Set<string>();
    for (const p of parts) {
      const pk = p.match(/PRIMARY\s+KEY\s*\(\s*"?([a-zA-Z_0-9,\s"]+?)"?\s*\)/i);
      if (pk) {
        for (const c of pk[1].split(",")) pkCols.add(c.trim().replace(/"/g, ""));
        continue;
      }
      if (/^(PRIMARY\s+KEY|UNIQUE|CHECK|CONSTRAINT|FOREIGN\s+KEY|EXCLUDE)/i.test(p.trim()))
        continue;
      const cm = p.match(pgTypeRe);
      if (!cm) {
        warn.push(`${fname}/${name}: unparsed column line: ${p.trim().slice(0, 80)}`);
        continue;
      }
      const colName = cm[1];
      let pg = cm[3].trim();
      const isArray = pg.endsWith("[]") || cm[5] === "[]";
      if (isArray) pg = pg.replace(/\[\]$/, "");
      pg = pg.replace(/^character varying$/, "varchar");
      if (/^'/i.test(p.trim())) continue; // enum default continuation lines
      const rest = (cm[6] || "").toLowerCase();
      const col: Col = {
        name: colName,
        pg,
        array: isArray,
        notNull: /NOT\s+NULL/.test(rest) || pkCols.has(colName),
        hasDefault: /DEFAULT/.test(rest),
        primaryKey: pkCols.has(colName),
        source: "sql",
      };
      if (pkCols.has(colName)) col.notNull = true;
      t.cols.set(colName, col);
    }
    // apply inline PRIMARY KEY flags found earlier (pk constraint may come after cols)
    for (const c of pkCols) {
      const col = t.cols.get(c);
      if (col) {
        col.primaryKey = true;
        col.notNull = true;
      }
    }
    tables.set(name, t);
  }
  // drops and enum creates
  for (const d of sql.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_0-9]+)"?/gi))
    dropped.add(d[1]);
  for (const e of sql.matchAll(
    /CREATE\s+TYPE\s+(?:public\.)?"?([a-zA-Z_0-9]+)"?\s+AS\s+ENUM\s*\(([^)]*)\)/gis,
  )) {
    const labels = [...e[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    if (!enumsFound.has(e[1])) enumsFound.set(e[1], labels);
  }
}

for (const dir of sqlDirs) {
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    parseCreateTable(readFileSync(join(dir, f), "utf8"), f);
  }
}
for (const name of dropped) tables.delete(name);

// ---------- 2. Fallback: coarse types from generated supabase types.ts
const typesSrc = readFileSync("src/integrations/supabase/types.ts", "utf8");
const tablesBlock = typesSrc.slice(typesSrc.indexOf("  public: {"), typesSrc.indexOf("    Views: {"));
const tableRe = /^      "?([a-zA-Z_0-9]+)"?: \{/gm;
const rowRe = /^          "?([a-zA-Z_0-9]+)"?\??: (string \| null|string|number \| null|number|boolean \| null|boolean|unknown|Json|string\[\] \| null|number\[\] \| null|Record<string, unknown>\| null.*|.*\[\] \| null.*)$/gm;

let tm: RegExpExecArray | null;
const genTables = new Map<string, Map<string, string>>();
while ((tm = tableRe.exec(tablesBlock))) {
  const tName = tm[1];
  // capture until next table header
  const next = tablesBlock.indexOf("\n      ", tm.index + 10);
  const chunk = tablesBlock.slice(tm.index, next > 0 ? next : undefined);
  const rowStart = chunk.indexOf("        Row: {");
  if (rowStart < 0) continue;
  const rowEnd = chunk.indexOf("        Insert: {", rowStart);
  const rowBody = chunk.slice(rowStart, rowEnd > 0 ? rowEnd : undefined);
  const cols = new Map<string, string>();
  let rm: RegExpExecArray | null;
  rowRe.lastIndex = 0;
  while ((rm = rowRe.exec(rowBody))) cols.set(rm[1], rm[2].trim());
  genTables.set(tName, cols);
}

let fallbackCount = 0;
for (const [tName, cols] of genTables) {
  if (!tables.has(tName)) {
    const t: Table = { name: tName, cols: new Map() };
    for (const [c, tsType] of cols) {
      let pg = "text";
      if (/^(number)/.test(tsType)) pg = "numeric";
      else if (/boolean/.test(tsType)) pg = "boolean";
      else if (/Json|Record|unknown|\{\}|any/.test(tsType)) pg = "jsonb";
      else if (/string\[\]|number\[\]|.*\[\]/.test(tsType)) {
        pg = "text";
        t.cols.set(c, { name: c, pg, array: true, source: "fallback" });
        fallbackCount++;
        continue;
      } else pg = "text";
      const nullable = /\| null/.test(tsType) || /\?/.test("");
      t.cols.set(c, { name: c, pg, array: false, notNull: !nullable, source: "fallback" });
      fallbackCount++;
    }
    tables.set(tName, t);
    warn.push(`table ${tName}: no CREATE TABLE in any migration — types.ts fallback (verify)`);
  } else {
    // add columns present in types but not SQL (changed outside migrations?)
    const t = tables.get(tName)!;
    for (const [c] of cols) {
      if (!t.cols.has(c)) {
        t.cols.set(c, { name: c, pg: "text", source: "fallback" });
        warn.push(`table ${tName}: column ${c} only in types.ts — added as text (verify)`);
      }
    }
  }
}

// ---------- 3. Emit drizzle schema
function drizzleType(col: Col): string {
  const base = col.pg.toLowerCase();
  const map: Record<string, string> = {
    uuid: "uuid",
    text: "text",
    varchar: "varchar",
    boolean: "boolean",
    integer: "integer",
    int: "integer",
    int4: "integer",
    int8: "bigint",
    bigint: "bigint",
    smallint: "smallint",
    int2: "smallint",
    numeric: "numeric",
    decimal: "numeric",
    real: "real",
    "double precision": "doublePrecision",
    float4: "real",
    float8: "doublePrecision",
    json: "jsonb",
    jsonb: "jsonb",
    date: "date",
    time: "time",
    "time without time zone": "time",
    "time with time zone": "time",
    timestamp: "timestamp",
    timestamptz: "timestamp",
    "timestamp without time zone": "timestamp",
    "timestamp with time zone": "timestamp",
    interval: "text",
    inet: "inet",
    cidr: "inet",
    macaddr: "text",
    bytea: "bytea",
    money: "numeric",
    serial: "serial",
    bigserial: "bigserial",
  };
  let fn = map[base];
  if (!fn) {
    if (/^varchar\(/.test(col.pg)) fn = "varchar";
    else if (/^numeric\(/.test(col.pg)) fn = "numeric";
    else if (/enums/.test(base) || enumsFound.has(col.pg)) fn = "enumRef";
    else {
      warn.push(`column ${col.name}: unknown pg type "${col.pg}" — mapped to text (verify)`);
      fn = "text";
    }
  }
  return fn;
}

const enumNames = [...enumsFound.keys()].sort();
const out: string[] = [];
out.push("// AUTO-GENERATED by scripts/generate-drizzle-schema.ts — do not edit by hand.");
out.push("// Reconstructed from supabase/migrations + drizzle/migrations SQL");
out.push("// (types.ts fallback where SQL was unavailable). Database functions,");
out.push("// triggers, views, policies and grants live in owned SQL migrations.");
out.push('import {');
out.push(
  "  pgTable, pgEnum, text, varchar, uuid, integer, bigint, smallint, boolean, numeric, real, doublePrecision, jsonb, date, time, timestamp, inet, bytea, serial, bigserial,",
);
out.push("} from \"drizzle-orm/pg-core\";\n");

for (const e of enumNames) {
  out.push(
    `export const ${e}Enum = pgEnum("${e}", [${(enumsFound.get(e) || [])
      .map((l) => JSON.stringify(l))
      .join(", ")}]);`,
  );
}
if (enumNames.length) out.push("");

const usedImports = new Set<string>();
const lines: string[] = [];
const sorted = [...tables.keys()].sort();
for (const tName of sorted) {
  const t = tables.get(tName)!;
  const varName = tName; // sqlName preserved via pgTable name
  lines.push(`export const ${varName} = pgTable("${tName}", {`);
  for (const col of [...t.cols.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const fn = drizzleType(col);
    let expr: string;
    if (fn === "enumRef") {
      usedImports.add(col.pg);
      expr = `${col.pg}Enum("${col.name}")`;
    } else {
      if (fn === "varchar") expr = `varchar("${col.name}")`;
      else if (fn === "numeric") expr = `numeric("${col.name}")`;
      else if (fn === "timestamp")
        expr = /tz|with time zone/.test(col.pg.toLowerCase())
          ? `timestamp("${col.name}", { withTimezone: true })`
          : `timestamp("${col.name}")`;
      else expr = `${fn}("${col.name}")`;
    }
    if (col.array) expr += `.array()`;
    if (col.primaryKey) expr += `.primaryKey()`;
    else if (col.notNull) expr += `.notNull()`;
    lines.push(`  ${col.name}: ${expr},`);
  }
  lines.push("});\n");
}

// fix import list to what is used (line 5 holds the types line)
out[5] = "  pgTable, pgEnum, " + [...usedImports].sort().join(", ") + ",";

writeFileSync("drizzle/schema.ts", out.join("\n") + "\n" + lines.join("\n") + "\n");

console.log(
  `Generated drizzle/schema.ts: ${sorted.length} tables, ${enumNames.length} enums, ` +
    `${fallbackCount} fallback columns, ${warn.length} warnings.`,
);
writeFileSync(
  "drizzle/schema-generation-report.txt",
  warn.sort().join("\n") + "\n",
);
