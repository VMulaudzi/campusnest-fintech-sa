import { Document, Page, Text, View, StyleSheet, Image, pdf } from "@react-pdf/renderer";
import { supabase } from "@/integrations/supabase/client";

type Condition = "new" | "good" | "fair" | "poor" | "damaged" | "missing";

type Item = {
  id: string;
  asset_name: string;
  quantity: number;
  condition: Condition;
  remarks: string | null;
  photos: string[];
};

export type ReportData = {
  verification: {
    id: string;
    verification_type: "intake" | "exit";
    performed_at: string;
    notes: string | null;
  };
  allocation: {
    lease_start: string;
    lease_end: string;
  };
  student: { first_name: string; last_name: string; email: string | null; student_number: string | null } | null;
  room: { room_number: string; accommodation_name: string } | null;
  items: (Item & { photo_urls: string[] })[];
};

const BUCKET = "verification-photos";

const CONDITION_COLORS: Record<Condition, string> = {
  new: "#dbeafe", good: "#d1fae5", fair: "#fef3c7", poor: "#fed7aa", damaged: "#fecaca", missing: "#e5e7eb",
};

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, fontFamily: "Helvetica", color: "#111827" },
  header: { borderBottom: "2 solid #111827", paddingBottom: 8, marginBottom: 12 },
  h1: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  meta: { flexDirection: "row", justifyContent: "space-between", marginTop: 4, fontSize: 9, color: "#4b5563" },
  section: { marginTop: 10, marginBottom: 10 },
  sectionTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 4, color: "#374151" },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  infoBox: { border: "1 solid #e5e7eb", padding: 6, borderRadius: 3, width: "48%" },
  infoLabel: { fontSize: 8, color: "#6b7280", textTransform: "uppercase" },
  infoValue: { fontSize: 10, marginTop: 2 },
  itemRow: { border: "1 solid #e5e7eb", borderRadius: 4, padding: 8, marginBottom: 8 },
  itemHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  itemName: { fontSize: 11, fontFamily: "Helvetica-Bold" },
  condBadge: { fontSize: 9, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 3, fontFamily: "Helvetica-Bold" },
  itemMeta: { fontSize: 9, color: "#4b5563", marginBottom: 4 },
  remarks: { fontSize: 9, fontStyle: "italic", color: "#4b5563", marginBottom: 4 },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  photo: { width: 90, height: 90, objectFit: "cover", border: "1 solid #e5e7eb", borderRadius: 2 },
  footer: { position: "absolute", bottom: 20, left: 32, right: 32, fontSize: 8, color: "#6b7280", textAlign: "center", borderTop: "1 solid #e5e7eb", paddingTop: 6 },
});

function ReportDoc({ data }: { data: ReportData }) {
  const label = data.verification.verification_type === "intake" ? "Intake" : "Exit";
  const phase = data.verification.verification_type === "intake" ? "Before" : "After";
  const studentName = data.student ? `${data.student.first_name} ${data.student.last_name}` : "—";
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.h1}>{label} verification report</Text>
          <View style={styles.meta}>
            <Text>Ref: {data.verification.id.slice(0, 8).toUpperCase()}</Text>
            <Text>Performed: {new Date(data.verification.performed_at).toLocaleString("en-ZA")}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          <View style={styles.infoGrid}>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Student</Text><Text style={styles.infoValue}>{studentName}</Text></View>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Student number</Text><Text style={styles.infoValue}>{data.student?.student_number || "—"}</Text></View>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Accommodation</Text><Text style={styles.infoValue}>{data.room?.accommodation_name || "—"}</Text></View>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Room</Text><Text style={styles.infoValue}>{data.room?.room_number || "—"}</Text></View>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Lease start</Text><Text style={styles.infoValue}>{data.allocation.lease_start}</Text></View>
            <View style={styles.infoBox}><Text style={styles.infoLabel}>Lease end</Text><Text style={styles.infoValue}>{data.allocation.lease_end}</Text></View>
          </View>
        </View>

        {data.verification.notes && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <Text>{data.verification.notes}</Text>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Assets ({data.items.length}) — {phase} photos</Text>
          {data.items.map((it) => (
            <View key={it.id} style={styles.itemRow} wrap={false}>
              <View style={styles.itemHead}>
                <Text style={styles.itemName}>{it.asset_name}</Text>
                <Text style={{ ...styles.condBadge, backgroundColor: CONDITION_COLORS[it.condition] }}>
                  {it.condition.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.itemMeta}>Qty: {it.quantity}</Text>
              {it.remarks && <Text style={styles.remarks}>Remarks: {it.remarks}</Text>}
              {it.photo_urls.length > 0 ? (
                <View style={styles.photoRow}>
                  {it.photo_urls.map((u, i) => <Image key={i} src={u} style={styles.photo} />)}
                </View>
              ) : (
                <Text style={{ fontSize: 9, color: "#dc2626" }}>No {phase.toLowerCase()} photo on record</Text>
              )}
            </View>
          ))}
          {data.items.length === 0 && <Text style={{ color: "#6b7280" }}>No items recorded.</Text>}
        </View>

        <Text style={styles.footer} fixed>
          Grow-Link — {label} verification for {studentName}. Keep this document for your records.
        </Text>
      </Page>
    </Document>
  );
}

/** Fetch a photo and inline it as a data URL so PDF rendering can't fail on network/CORS. */
async function toDataUrl(path: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(data);
    });
  } catch {
    return null;
  }
}

export async function loadReportData(verificationId: string): Promise<ReportData> {
  const { data: v, error: ve } = await supabase
    .from("asset_verifications")
    .select("id, verification_type, performed_at, notes, allocation_id")
    .eq("id", verificationId)
    .maybeSingle();
  if (ve) throw new Error(`Could not load the verification record: ${ve.message}`);
  if (!v) throw new Error("This verification report is no longer available to your account.");

  const { data: alloc, error: ae } = await supabase
    .from("allocations")
    .select("lease_start, lease_end, student_id, room_id")
    .eq("id", v.allocation_id)
    .maybeSingle();
  if (ae) throw new Error(`Could not load the room allocation for this report: ${ae.message}`);

  const [studentRes, roomRes, itemsRes] = await Promise.all([
    alloc?.student_id
      ? supabase.from("students").select("first_name,last_name,email,student_number").eq("id", alloc.student_id).maybeSingle()
      : Promise.resolve({ data: null }),
    alloc?.room_id
      ? supabase.from("rooms").select("room_number, accommodations(name)").eq("id", alloc.room_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("asset_verification_items").select("*").eq("verification_id", verificationId).order("asset_name"),
  ]);

  if (itemsRes.error) throw new Error(`Could not load the asset items for this report: ${itemsRes.error.message}`);

  const items = (itemsRes.data ?? []).map((r) => ({
    ...r,
    photos: Array.isArray(r.photos) ? (r.photos as string[]) : [],
  })) as Item[];

  // Inline photos as data URLs; a broken photo must never block the download.
  const withPhotos = await Promise.all(items.map(async (it) => {
    const urls = (await Promise.all(it.photos.map(toDataUrl))).filter((u): u is string => !!u);
    return { ...it, photo_urls: urls };
  }));

  const roomRow = roomRes.data as { room_number: string; accommodations: { name: string } | null } | null;

  return {
    verification: { id: v.id, verification_type: v.verification_type as "intake" | "exit", performed_at: v.performed_at, notes: v.notes },
    allocation: { lease_start: alloc?.lease_start ?? "—", lease_end: alloc?.lease_end ?? "—" },
    student: (studentRes.data as ReportData["student"]) ?? null,
    room: roomRow ? { room_number: roomRow.room_number, accommodation_name: roomRow.accommodations?.name ?? "—" } : null,
    items: withPhotos,
  };
}

export function reportFilename(data: ReportData) {
  const type = data.verification.verification_type;
  const studentSlug = data.student
    ? `${data.student.first_name}-${data.student.last_name}`.toLowerCase().replace(/[^a-z0-9-]/g, "")
    : "student";
  return `${type}-report-${studentSlug}-${data.verification.id.slice(0, 8)}.pdf`;
}

/** Render an already-loaded report (used by the preview screen so we don't refetch photos). */
export async function renderVerificationPdf(data: ReportData): Promise<{ blob: Blob; filename: string }> {
  const blob = await pdf(<ReportDoc data={data} />).toBlob();
  return { blob, filename: reportFilename(data) };
}

export async function generateVerificationPdf(verificationId: string): Promise<{ blob: Blob; filename: string; data: ReportData }> {
  const data = await loadReportData(verificationId);
  const blob = await pdf(<ReportDoc data={data} />).toBlob();
  const type = data.verification.verification_type;
  const studentSlug = data.student ? `${data.student.first_name}-${data.student.last_name}`.toLowerCase().replace(/[^a-z0-9-]/g, "") : "student";
  const filename = `${type}-report-${studentSlug}-${verificationId.slice(0, 8)}.pdf`;
  return { blob, filename, data };
}

export async function uploadVerificationReport(verificationId: string, blob: Blob, filename: string) {
  const path = `reports/${verificationId}/${Date.now()}-${filename}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "application/pdf" });
  if (error) throw error;
  const { data, error: se } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 30); // 30 days
  if (se) throw se;
  return { path, signedUrl: data.signedUrl };
}
