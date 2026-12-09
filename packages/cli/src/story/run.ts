// Runs the interactive story in the terminal's alternate screen and resolves when the person quits.
import type { WrappedReport } from "@agentwrapped/core";
import { render } from "ink";
import { createElement as h } from "react";
import { type ShareState, Story } from "./app";
import { buildSlides } from "./slides";
import type { ColorLevel } from "./theme";

export interface RunStoryOptions {
  level: ColorLevel;
  motion: boolean;
  redact?: boolean;
  onShare?: () => Promise<{ files: string[]; dir: string }>;
  initialShare?: ShareState;
}

export async function runStory(report: WrappedReport, opts: RunStoryOptions): Promise<ShareState> {
  const slides = buildSlides(report, { redact: opts.redact });
  let final: ShareState = opts.initialShare ?? { status: "idle" };
  const app = render(
    h(Story, {
      slides,
      level: opts.level,
      motion: opts.motion,
      onShare: opts.onShare,
      initialShare: opts.initialShare,
      onExit: (s: ShareState) => {
        final = s;
      },
    }),
    { alternateScreen: true, incrementalRendering: true, exitOnCtrlC: true, patchConsole: true, maxFps: 30 },
  );
  await app.waitUntilExit();
  return final;
}
