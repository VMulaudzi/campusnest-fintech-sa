/**
 * Minimal renderer for the lease / house-rules markdown we store in the database.
 * Supports headings (#, ##, ###), **bold** and plain paragraphs — no external deps.
 */
function inline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>,
  );
}

export function LeaseDocumentText({ body }: { body: string }) {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith("### ")) return <h4 key={i} className="pt-2 font-semibold">{inline(line.slice(4))}</h4>;
        if (line.startsWith("## ")) return <h3 key={i} className="pt-3 font-serif text-base font-semibold">{inline(line.slice(3))}</h3>;
        if (line.startsWith("# ")) return <h2 key={i} className="pt-2 font-serif text-lg font-semibold">{inline(line.slice(2))}</h2>;
        return <p key={i} className="text-muted-foreground">{inline(line)}</p>;
      })}
    </div>
  );
}
