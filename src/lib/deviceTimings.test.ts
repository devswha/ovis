import { expect, test } from "bun:test";
import { deviceTimingReport, recordDeviceTiming } from "./deviceTimings.ts";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test("keeps the two most recently recorded builds, including a build revisited after an update", () => {
  const store = storage();
  for (const build of ["alpha", "beta", "alpha", "gamma"]) {
    recordDeviceTiming(store, { build, kind: "send", ms: 10 });
  }
  const report = deviceTimingReport(store);
  expect(report.text.match(/\b(?:alpha|beta|gamma)\b/g)).toEqual(["gamma", "alpha"]);
  expect(report.count).toBe(3);
});

test("drops the oldest samples separately for each timing kind", () => {
  const store = storage();
  recordDeviceTiming(store, { build: "alpha", kind: "send", ms: 50 });
  for (let ms = 1; ms <= 42; ms++) recordDeviceTiming(store, { build: "alpha", kind: "first screen", ms });

  const report = deviceTimingReport(store);
  expect(report.count).toBe(41);
  expect(report.firstScreenMedian).toBe(23);
});

test("summarizes an unsorted even sample with a midpoint median and nearest-rank p90", () => {
  const store = storage();
  for (const ms of [900, 100, 10, 70, 60, 50, 40, 30, 80, 20]) {
    recordDeviceTiming(store, { build: "alpha", kind: "pane open", ms });
  }
  const report = deviceTimingReport(store);
  expect(report.text.match(/\b\d+\b/g)?.map(Number)).toEqual([55, 100, 10]);
});

test("ignores invalid persisted values and recovers from invalid JSON on the next sample", () => {
  const store = storage();
  store.setItem("ovis:device-timings", JSON.stringify([
    { id: "illegal\nbuild", samples: { send: [10] } },
    { id: "alpha", samples: { send: ["20", -1, null, 25] } },
    { id: "beta", samples: null },
  ]));
  expect(deviceTimingReport(store).count).toBe(1);

  store.setItem("ovis:device-timings", "{");
  expect(deviceTimingReport(store).text).toBe("");
  recordDeviceTiming(store, { build: "beta", kind: "first screen", ms: 17 });

  expect(deviceTimingReport(store).firstScreenMedian).toBe(17);
});
