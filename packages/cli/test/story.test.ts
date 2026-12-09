import { expect, test } from "bun:test";
import { analyze, demoDataset } from "@agentwrapped/core";
import { render } from "ink-testing-library";
import { createElement as h } from "react";
import { type ShareState, Story } from "../src/story/app";
import { buildSlides } from "../src/story/slides";

const report = analyze(demoDataset(2026), { year: 2026, timeZone: "UTC", now: new Date(Date.UTC(2026, 11, 8)) });
const slides = buildSlides(report);
const tick = () => new Promise((r) => setTimeout(r, 30));
const RIGHT = "\u001B[C";
const LEFT = "\u001B[D";

test("arrow keys page through the story and q quits", async () => {
  let exited = null as ShareState | null;
  const app = render(
    h(Story, { slides, level: 3, motion: false, size: { columns: 100, rows: 30 }, onExit: (s: ShareState) => (exited = s) }),
  );
  await tick();
  expect(app.lastFrame()).toContain("A year of asking nicely.");
  expect(app.lastFrame()).toContain(`1/${slides.length}`);

  app.stdin.write(RIGHT);
  await tick();
  expect(app.lastFrame()).toContain("It started on");
  expect(app.lastFrame()).toContain(`2/${slides.length}`);

  for (const key of [" ", "l", "\r"]) {
    app.stdin.write(key);
    await tick();
  }
  expect(app.lastFrame()).toContain(`5/${slides.length}`);

  app.stdin.write(LEFT);
  await tick();
  app.stdin.write("h");
  await tick();
  expect(app.lastFrame()).toContain(`3/${slides.length}`);
  expect(app.lastFrame()).toContain("How much did you lean on them?");

  // Back from the first slide stays put.
  for (let i = 0; i < 5; i++) app.stdin.write(LEFT);
  await tick();
  expect(app.lastFrame()).toContain(`1/${slides.length}`);

  app.stdin.write("q");
  await tick();
  expect(exited).toEqual({ status: "idle" });
  app.unmount();
});

test("the last slide is the card; s saves and shows where, r replays", async () => {
  let calls = 0;
  const onShare = async () => {
    calls++;
    return { files: ["/tmp/a-story.png", "/tmp/a-wide.png", "/tmp/a-square.png"], dir: "./agent-wrapped/" };
  };
  const app = render(h(Story, { slides, level: 3, motion: false, size: { columns: 100, rows: 30 }, onShare }));
  await tick();
  app.stdin.write("s"); // not on the last slide: ignored
  for (let i = 0; i < slides.length + 2; i++) app.stdin.write(RIGHT);
  await tick();
  const card = app.lastFrame() ?? "";
  expect(card).toContain(`${slides.length}/${slides.length}`);
  expect(card).toContain("Ctrl+C quit");
  expect(card).toContain("Agent Wrapped 2026");
  expect(calls).toBe(0);

  // Pressing forward on the last slide pops up the quit hint.
  app.stdin.write(RIGHT);
  await tick();
  expect(app.lastFrame()).toContain("End of story");
  expect(app.lastFrame()).toContain("r replay · q quit");

  app.stdin.write("s");
  await tick();
  await tick();
  expect(calls).toBe(1);
  expect(app.lastFrame()).toContain("Saved 3 cards to ./agent-wrapped/");

  app.stdin.write("r");
  await tick();
  expect(app.lastFrame()).toContain(`1/${slides.length}`);
  app.unmount();
});

test("motion: the hero number counts up, then lands on the final value", async () => {
  const one = slides.filter((s) => s.id === "sessions");
  const app = render(h(Story, { slides: one, level: 3, motion: true, size: { columns: 100, rows: 30 } }));
  await tick();
  const early = app.lastFrame() ?? "";
  await new Promise((r) => setTimeout(r, 1300));
  const late = app.lastFrame() ?? "";
  expect(late).toContain("sessions.");
  expect(early).not.toEqual(late);
  app.unmount();
});
