/**
 * Tree-shaken Apache ECharts 6.1.0 core registration for Lampung Insight (Wave 4E).
 * Registers strictly the minimal chart types, components, and renderer needed.
 * Never import this file inside React Server Components — client boundary only.
 */

import * as echarts from "echarts/core";
import {
  BarChart,
  BoxplotChart,
  LineChart,
  ScatterChart,
  type BarSeriesOption,
  type BoxplotSeriesOption,
  type LineSeriesOption,
  type ScatterSeriesOption,
} from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  type AriaComponentOption,
  type GridComponentOption,
  type LegendComponentOption,
  type MarkLineComponentOption,
  type TooltipComponentOption,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ComposeOption } from "echarts/core";

// Register directly at module evaluation so HMR / Turbopack updates never leave
// newly added chart types (e.g., BoxplotChart) skipped by a stale `registered` flag.
// ECharts `use()` is idempotent and deduplicates extensions internally.
echarts.use([
  LineChart,
  BarChart,
  BoxplotChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  AriaComponent,
  CanvasRenderer,
]);

export function getEChartsCore(): typeof echarts {
  return echarts;
}

export type LampungChartOption = ComposeOption<
  | LineSeriesOption
  | BarSeriesOption
  | BoxplotSeriesOption
  | ScatterSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | MarkLineComponentOption
  | AriaComponentOption
>;
