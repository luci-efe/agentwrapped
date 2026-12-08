// Browser-safe entry: no node:fs, no sqlite. Used by the web app.

export { type AnalyzeOptions, analyze } from "./analyze";
export { CARD_SIZES, CARD_THEME, type CardOptions, type CardSize, cardFacts, renderCardSvg } from "./card";
export { THRESHOLDS } from "./cutlist";
export { demoDataset, demoReport } from "./demo";
export * from "./format";
export { COMMAND, PACKAGE_NAME, RUN } from "./name";
export { PRICING_SOURCE, priceFor } from "./pricing";
export * from "./report";
export * from "./types";
export { validateReport } from "./validate";
