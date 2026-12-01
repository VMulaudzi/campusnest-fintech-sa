import { describe, expect, it } from "vitest";
import {
  captureIdFromName, describeDevice, formatDeviceId, formatStampTime, isDeviceId, isImageFile,
  residencePinAccepted, stampedFileName, stampLines,
} from "@/lib/photo-stamp";

const ID = "3f2a9c1e-55b0-4a7e-9d21-0c8e6f7a1b2c";

describe("photo stamp", () => {
  it("prints location, date, time, device identifier and Photo ID on every photo", () => {
    const lines = stampLines({
      captureId: ID, capturedAt: new Date("2026-11-16T13:42:07Z"), latitude: -25.43901, longitude: 30.98112,
      accuracyM: 8.4, deviceId: "GL-7F3K-92QD", deviceLabel: "Android 14 · Chrome", context: "Maintenance",
    });
    expect(lines).toEqual([
      "Grow-Link · Maintenance",
      "16 Nov 2026 15:42:07 SAST",
      "GPS 25.43901° S, 30.98112° E (±8 m)",
      "Device GL-7F3K-92QD · Android 14 · Chrome",
      "Photo ID GLP-3F2A9C1E55",
    ]);
  });

  it("uses South African time whatever the clock zone", () => {
    expect(formatStampTime(new Date("2026-12-31T22:30:00Z"))).toBe("01 Jan 2027 00:30:00 SAST");
  });

  it("device identifiers are readable and stable in format", () => {
    const id = formatDeviceId(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(isDeviceId(id)).toBe(true);
    expect(isDeviceId("not-an-id")).toBe(false);
  });

  it("describes the device from the browser", () => {
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"))
      .toBe("Android 14 · SM-A546E · Chrome");
  });

  it("the file name carries the Photo ID so it can be traced to the register", () => {
    expect(captureIdFromName(`abc/123_${stampedFileName(ID)}`)).toBe(ID);
    expect(captureIdFromName("holiday.jpg")).toBeNull();
  });

  it("treats any picture file as a photo that must come from the camera", () => {
    expect(isImageFile({ name: "IMG_001.HEIC", type: "" })).toBe(true);
    expect(isImageFile({ name: "plans.pdf", type: "application/pdf" })).toBe(false);
  });
});

describe("residence location taken on site", () => {
  it("accepts a GPS pin only when accurate to 100 m or better", () => {
    expect(residencePinAccepted(12)).toBe(true);
    expect(residencePinAccepted(100)).toBe(true);
    expect(residencePinAccepted(101)).toBe(false);
    expect(residencePinAccepted(null)).toBe(false);
  });
});

describe("no gallery photos", () => {
  it("document pickers refuse gallery photos but keep PDFs and stamped camera photos", async () => {
    const { refuseGalleryPhotos } = await import("@/lib/photo-stamp");
    const r = refuseGalleryPhotos([
      { name: "certificate.pdf", type: "application/pdf" },
      { name: "IMG_2041.jpg", type: "image/jpeg" },
      { name: `GLP-${ID}.jpg`, type: "image/jpeg" },
    ]);
    expect(r.allowed.map((f) => f.name)).toEqual(["certificate.pdf", `GLP-${ID}.jpg`]);
    expect(r.refused).toBe(1);
  });
});

describe("photoTitle", () => {
  it("names stamped photos by their Photo ID and keeps document names", async () => {
    const { photoTitle } = await import("@/lib/photo-stamp");
    expect(photoTitle("GLP-3f2a9c1e-55aa-4bcd-8e9f-0123456789ab.jpg")).toBe("Photo GLP-3F2A9C1E55");
    expect(photoTitle("lease.pdf")).toBe("lease.pdf");
  });
});
