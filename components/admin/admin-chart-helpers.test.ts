import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDonutSlices,
  buildTimeSeriesFromTimestamps,
  getUserInitials,
} from "./admin-chart-helpers.ts";

describe("Admin Dashboard chart helpers", () => {
  it("returns empty series cleanly without fabricating activity when timestamps are empty", () => {
    const summary = buildTimeSeriesFromTimestamps([], "2026-12-18T10:00:00.000Z");
    assert.equal(summary.points.length, 0);
    assert.equal(summary.total, 0);
    assert.equal(summary.rangeLabel, "No activity yet");
  });

  it("buckets real timestamps accurately across UTC days without inventing counts", () => {
    const summary = buildTimeSeriesFromTimestamps(
      [
        "2026-12-16T08:15:00.000Z",
        "2026-12-18T09:00:00.000Z",
        "2026-12-18T14:30:00.000Z",
      ],
      "2026-12-18T15:00:00.000Z",
    );

    assert.equal(summary.total, 3);
    assert.equal(summary.points.length, 14);
    assert.equal(summary.points.find((p) => p.fullDate === "2026-12-16")?.count, 1);
    assert.equal(summary.points.find((p) => p.fullDate === "2026-12-17")?.count, 0);
    assert.equal(summary.points.find((p) => p.fullDate === "2026-12-18")?.count, 2);
  });

  it("builds donut slice geometry proportional to real counts and returns empty for zero total", () => {
    const emptySlices = buildDonutSlices(
      [
        { key: "website", label: "Website URL", count: 0, percentage: 0, color: "#111622" },
        { key: "figma", label: "Figma", count: 0, percentage: 0, color: "#059669" },
      ],
      58,
    );
    assert.equal(emptySlices.length, 0);

    const slices = buildDonutSlices(
      [
        { key: "website", label: "Website URL", count: 3, percentage: 75, color: "#111622" },
        { key: "figma", label: "Figma", count: 1, percentage: 25, color: "#059669" },
        { key: "image", label: "Image Upload", count: 0, percentage: 0, color: "#B45309" },
      ],
      58,
    );

    assert.equal(slices.length, 2);
    assert.equal(slices[0]?.fraction, 0.75);
    assert.equal(slices[1]?.fraction, 0.25);
  });

  it("derives clean user initials from full names or email addresses", () => {
    assert.equal(getUserInitials("Gocara Owner", "gocara.design@gmail.com"), "GO");
    assert.equal(getUserInitials("Alice", "alice@example.com"), "AL");
    assert.equal(getUserInitials("", "designer@example.com"), "DE");
  });
});
