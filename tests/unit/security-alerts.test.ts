import { describe, expect, it } from "vitest";
import {
  HOLD_TO_SEND_MS,
  REPEAT_WINDOW_MINUTES,
  SA_EMERGENCY_NUMBERS,
  isActiveAlert,
  mapLink,
  needsNote,
  parseAlertStatus,
  staffNextStatuses,
  telHref,
} from "@/lib/security-alerts";

describe("security alert rules", () => {
  it("needs a 2-second hold before sending", () => {
    expect(HOLD_TO_SEND_MS).toBe(2000);
  });
  it("treats a second press within 2 minutes as the same alert", () => {
    expect(REPEAT_WINDOW_MINUTES).toBe(2);
  });
  it("lets staff acknowledge or close a new alert", () => {
    expect(staffNextStatuses("open")).toEqual(["acknowledged", "resolved", "false_alarm"]);
  });
  it("does not let staff re-acknowledge an alert already being handled", () => {
    expect(staffNextStatuses("acknowledged")).toEqual(["resolved", "false_alarm"]);
  });
  it("offers no actions on closed or cancelled alerts", () => {
    expect(staffNextStatuses("resolved")).toEqual([]);
    expect(staffNextStatuses("cancelled")).toEqual([]);
  });
  it("needs a note to resolve or mark false alarm, not to acknowledge", () => {
    expect(needsNote("resolved")).toBe(true);
    expect(needsNote("false_alarm")).toBe(true);
    expect(needsNote("acknowledged")).toBe(false);
  });
  it("counts only open and acknowledged alerts as active", () => {
    expect(isActiveAlert("open")).toBe(true);
    expect(isActiveAlert("acknowledged")).toBe(true);
    expect(isActiveAlert("cancelled")).toBe(false);
  });
  it("rejects unknown database alert statuses instead of treating them as valid", () => {
    expect(parseAlertStatus("open")).toBe("open");
    expect(() => parseAlertStatus("unexpected")).toThrow("Unknown security alert status");
  });
  it("shows SAPS 10111, ambulance 10177 and 112", () => {
    expect(SA_EMERGENCY_NUMBERS.map((n) => n.number)).toEqual(["10111", "10177", "112"]);
  });
  it("builds call links and map links safely", () => {
    expect(telHref("082 555 0101")).toBe("tel:0825550101");
    expect(telHref("")).toBeNull();
    expect(mapLink(-22.97, 30.44)).toBe("https://www.google.com/maps?q=-22.970000,30.440000");
    expect(mapLink(null, 30)).toBeNull();
    expect(mapLink(200, 30)).toBeNull();
  });
});

import {
  companyAcceptOverdue,
  companyNextActions,
  validEta,
  COMPANY_ACCEPT_TIMEOUT_MINUTES,
} from "@/lib/security-alerts";

describe("security company response rules", () => {
  it("lets the company only accept a fresh alert", () => {
    expect(companyNextActions("open", "notified")).toEqual(["accept"]);
  });
  it("lets the company mark arrival or close once accepted", () => {
    expect(companyNextActions("acknowledged", "accepted")).toEqual([
      "on_scene",
      "resolved",
      "false_alarm",
    ]);
  });
  it("offers no company actions when no company was alerted or the alert is closed", () => {
    expect(companyNextActions("open", "none")).toEqual([]);
    expect(companyNextActions("cancelled", "accepted")).toEqual([]);
  });
  it("needs an arrival time of 1 to 180 whole minutes", () => {
    expect(validEta(6)).toBe(true);
    expect(validEta(0)).toBe(false);
    expect(validEta(181)).toBe(false);
    expect(validEta(2.5)).toBe(false);
  });
  it("tells people to phone the company after 3 minutes without acceptance", () => {
    expect(COMPANY_ACCEPT_TIMEOUT_MINUTES).toBe(3);
    const sent = "2026-11-14T18:00:00Z";
    expect(companyAcceptOverdue("notified", sent, Date.parse("2026-11-14T18:02:59Z"))).toBe(false);
    expect(companyAcceptOverdue("notified", sent, Date.parse("2026-11-14T18:03:00Z"))).toBe(true);
    expect(companyAcceptOverdue("accepted", sent, Date.parse("2026-11-14T18:10:00Z"))).toBe(false);
  });
});
