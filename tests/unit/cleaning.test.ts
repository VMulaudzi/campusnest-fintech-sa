import { describe, expect, it } from "vitest";
import {
  AREA_TYPES, areaTodayStatus, cleaningPhotoPath, parseChecklist, saToday, tidyMessage, validateCleanLog, validateRating,
} from "@/lib/cleaning";

// Wed 4 Nov 2026, 10:30 in South Africa (08:30 UTC)
const WED_1030 = new Date("2026-11-04T08:30:00Z");

describe("residence cleaning rules", () => {
  it("covers shared areas, study and TV rooms, passages, grounds and bins", () => {
    const ids = AREA_TYPES.map((a) => a.id);
    for (const id of ["kitchen", "study_room", "tv_room", "passage", "grounds", "bins"]) expect(ids).toContain(id);
  });

  it("a clean needs at least one photo", () => {
    expect(validateCleanLog({ photoCount: 0, tasksDone: 4, tasksTotal: 4 })).not.toBeNull();
    expect(validateCleanLog({ photoCount: 1, tasksDone: 4, tasksTotal: 4 })).toBeNull();
  });

  it("a clean needs at least one ticked task", () => {
    expect(validateCleanLog({ photoCount: 2, tasksDone: 0, tasksTotal: 3 })).not.toBeNull();
  });

  it("ratings are whole stars from 1 to 5", () => {
    expect(validateRating(0)).not.toBeNull();
    expect(validateRating(6)).not.toBeNull();
    expect(validateRating(null)).not.toBeNull();
    expect(validateRating(4)).toBeNull();
  });

  it("uses South African dates and weekdays", () => {
    expect(saToday(new Date("2026-11-04T22:30:00Z"))).toEqual({ date: "2026-11-05", day: "Thu" });
  });

  it("an area scheduled at 08:00 with nothing recorded by 10:30 is not done", () => {
    expect(areaTodayStatus({ days: ["Wed"], clean_time: "08:00:00" }, [], WED_1030)).toBe("overdue");
    expect(areaTodayStatus({ days: ["Wed"], clean_time: "09:00:00" }, [], WED_1030)).toBe("due");
  });

  it("an area with a full checklist logged today is cleaned; partial is partly cleaned", () => {
    expect(areaTodayStatus({ days: ["Wed"], clean_time: "08:00" }, [{ tasks_done: 4, tasks_total: 4 }], WED_1030)).toBe("done");
    expect(areaTodayStatus({ days: ["Wed"], clean_time: "08:00" }, [{ tasks_done: 2, tasks_total: 4 }], WED_1030)).toBe("partly_done");
  });

  it("an area not scheduled today shows as not scheduled", () => {
    expect(areaTodayStatus({ days: ["Mon", "Fri"], clean_time: "08:00" }, [], WED_1030)).toBe("not_scheduled");
  });

  it("checklists drop blanks and duplicates", () => {
    expect(parseChecklist("Mop floor\n\n mop  floor, Empty bins")).toEqual(["Mop floor", "Empty bins"]);
  });

  it("photos are filed under the residence so access follows residence rights", () => {
    const p = cleaningPhotoPath("bc88b66e-d9b8-4f66-9448-1a4db281c8a9", "room", "IMG.JPG", 7);
    expect(p.startsWith("bc88b66e-d9b8-4f66-9448-1a4db281c8a9/room/7-")).toBe(true);
    expect(p.endsWith(".jpg")).toBe(true);
  });

  it("the untidy-room message names the student and room and asks them to tidy up", () => {
    const m = tidyMessage("Lucky", "G3-04", "dirty dishes left in the room");
    expect(m).toContain("Hi Lucky");
    expect(m).toContain("room G3-04");
    expect(m).toContain("tidy up");
  });
});
