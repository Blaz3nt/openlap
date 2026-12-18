import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';

export interface ChartSeries {
  id: number;
  label: string;  // short label at the line end, e.g. a driver code
  name: string;  // full name for the legend and tooltip
  color: string;
  values: (number | null)[];  // one per x step; null where there is no value
}

interface Point {
  index: number;
  x: number;
  y: number;
  value: number;
  clipped: boolean;
  lone?: boolean;  // not joined to a neighbour, drawn as a dot
}

interface Line {
  series: ChartSeries;
  path: string;
  points: Point[];
  end: Point;
  labelY: number;
}

const HEIGHT = 240;
const MARGIN = {top: 12, right: 52, bottom: 28, left: 52};
const LABEL_GAP = 13;  // minimum vertical distance between end labels

function niceStep(range: number, count: number) {
  const raw = range / Math.max(1, count);
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const residual = raw / magnitude;
  const nice = residual >= 5 ? 10 : residual >= 2 ? 5 : residual >= 1 ? 2 : 1;
  return nice * magnitude;
}

// A multi-series line chart in plain SVG: one 2px line per driver in the
// driver's colour, the driver's code at the end of each line, a legend that
// highlights one driver, and a crosshair tooltip with every driver's value.
@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'line-chart',
    styleUrls: ['line-chart.component.scss'],
    templateUrl: 'line-chart.component.html',
    standalone: false
})
export class LineChartComponent implements AfterViewInit, OnChanges, OnDestroy {

  @Input() series: ChartSeries[] = [];
  @Input() xStart = 1;  // label of the first x step, e.g. lap 1 (or 0 for the grid)
  @Input() xLabel = 'Lap';
  @Input() invert = false;  // smaller values at the top, e.g. positions
  @Input() format: 'time' | 'gap' | 'position' = 'time';
  @Input() yMax: number;  // values above are drawn at the top edge, marked as clipped
  @Input() yMin: number;
  @Input() integer = false;  // integer ticks only
  @Input() caption: string;

  readonly height = HEIGHT;
  readonly margin = MARGIN;

  width = 600;
  lines: Line[] = [];
  yTicks: {y: number, label: string}[] = [];
  xTicks: {x: number, label: string}[] = [];
  focus: number = null;  // highlighted series ID
  hover: {index: number, x: number, rows: {series: ChartSeries, value: string}[], left: boolean} = null;

  private steps = 0;
  private y0 = 0;
  private y1 = 1;
  private observer: ResizeObserver;

  constructor(private element: ElementRef, private ref: ChangeDetectorRef) {}

  ngAfterViewInit() {
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(entries => {
        const width = Math.floor(entries[0].contentRect.width);
        if (width > 0 && width != this.width) {
          this.width = width;
          this.layout();
          this.ref.markForCheck();
        }
      });
      this.observer.observe(this.element.nativeElement);
    }
  }

  ngOnChanges() {
    this.layout();
  }

  ngOnDestroy() {
    this.observer?.disconnect();
  }

  get plotWidth() {
    return Math.max(10, this.width - MARGIN.left - MARGIN.right);
  }

  get plotHeight() {
    return HEIGHT - MARGIN.top - MARGIN.bottom;
  }

  formatValue(value: number): string {
    if (value === null || value === undefined || isNaN(value)) {
      return '–';
    }
    switch (this.format) {
      case 'position':
        return 'P' + value;
      case 'gap':
        return value == 0 ? 'Leader' : '+' + (value / 1000).toFixed(3);
      default:
        return (value / 1000).toFixed(3);
    }
  }

  private formatTick(value: number): string {
    switch (this.format) {
      case 'position':
        return 'P' + value;
      case 'gap':
        return value == 0 ? '0' : '+' + (value / 1000).toFixed(value % 1000 ? 1 : 0);
      default:
        return (value / 1000).toFixed(1);
    }
  }

  private x(index: number) {
    return MARGIN.left + (this.steps > 1 ? index / (this.steps - 1) : 0.5) * this.plotWidth;
  }

  private y(value: number) {
    const t = (value - this.y0) / ((this.y1 - this.y0) || 1);
    return MARGIN.top + (this.invert ? t : 1 - t) * this.plotHeight;
  }

  private layout() {
    const series = this.series || [];
    this.steps = Math.max(0, ...series.map(s => s.values.length));
    const values = [].concat(...series.map(s => s.values)).filter(v => v !== null && v !== undefined && !isNaN(v));
    if (!values.length || this.steps == 0) {
      this.lines = [];
      this.yTicks = [];
      this.xTicks = [];
      return;
    }
    let lo = this.yMin ?? Math.min(...values);
    let hi = Math.min(this.yMax ?? Infinity, Math.max(...values));
    if (hi <= lo) {
      hi = lo + (this.integer ? 1 : 1000);
    }
    // y ticks: about four, on round numbers
    const step = this.integer ? Math.max(1, Math.ceil((hi - lo) / 6)) : niceStep(hi - lo, 4);
    if (!this.integer) {
      lo = Math.floor(lo / step) * step;
      hi = Math.ceil(hi / step) * step;
    }
    this.y0 = lo;
    this.y1 = hi;
    this.yTicks = [];
    for (let v = lo; v <= hi + step / 1000; v += step) {
      this.yTicks.push({y: this.y(v), label: this.formatTick(v)});
    }
    // x ticks: every lap for short sessions, fewer for long ones
    // on round lap numbers (1, 2, 5, 10, ...), plus the first one if there is room
    const raw = this.steps / Math.max(2, Math.floor(this.plotWidth / 44));
    const every = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(n => n >= raw) ?? Math.ceil(raw);
    this.xTicks = [];
    for (let i = 0; i < this.steps; ++i) {
      const label = i + this.xStart;
      if (label % every == 0 || (i == 0 && every - label % every >= every / 2)) {
        this.xTicks.push({x: this.x(i), label: String(label)});
      }
    }
    // lines: gaps where a value is missing, and around clipped (off-scale)
    // values, which are drawn as markers on the top edge instead
    this.lines = series.map(s => {
      const points: Point[] = [];
      let path = '';
      let pen = false;
      s.values.forEach((v, i) => {
        if (v === null || v === undefined || isNaN(v)) {
          pen = false;
          return;
        }
        const clipped = v > hi;
        const p = {index: i, x: this.x(i), y: this.y(clipped ? hi : v), value: v, clipped};
        points.push(p);
        if (clipped) {
          pen = false;
          return;
        }
        path += (pen ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
        pen = true;
      });
      const drawn = new Set(points.filter(p => !p.clipped).map(p => p.index));
      points.forEach(p => p.lone = !p.clipped && !drawn.has(p.index - 1) && !drawn.has(p.index + 1));
      const end = points[points.length - 1];
      return {series: s, path, points, end, labelY: end ? end.y : 0};
    }).filter(line => line.end);
    // end labels: keep them apart, with a leader line when nudged
    const sorted = [...this.lines].sort((a, b) => a.end.y - b.end.y);
    let last = -Infinity;
    for (const line of sorted) {
      line.labelY = Math.max(line.end.y, last + LABEL_GAP);
      last = line.labelY;
    }
    const overflow = last - (HEIGHT - MARGIN.bottom);
    if (overflow > 0) {
      for (const line of sorted) {
        line.labelY -= overflow;
      }
    }
    if (this.hover) {
      this.setHover(this.hover.index);
    }
  }

  pointY(line: Line, index: number) {
    return line.points.find(p => p.index == index)?.y ?? 0;
  }

  toggleFocus(id: number) {
    this.focus = this.focus === id ? null : id;
  }

  isDimmed(id: number) {
    return this.focus !== null && this.focus !== id;
  }

  onPointer(event: PointerEvent) {
    const svg = (event.currentTarget as SVGElement).getBoundingClientRect();
    const px = event.clientX - svg.left;
    if (this.steps < 1) {
      return;
    }
    const t = (px - MARGIN.left) / this.plotWidth;
    const index = Math.round(Math.min(1, Math.max(0, t)) * (this.steps - 1));
    if (!this.hover || this.hover.index != index) {
      this.setHover(index);
    }
  }

  onLeave() {
    this.hover = null;
  }

  private setHover(index: number) {
    const rows = this.series
      .filter(s => s.values[index] !== null && s.values[index] !== undefined)
      .map(s => ({series: s, raw: s.values[index], value: this.formatValue(s.values[index])}))
      .sort((a, b) => a.raw - b.raw)
      .map(({series, value}) => ({series, value}));
    const x = this.x(index);
    this.hover = {index, x, rows, left: x > MARGIN.left + this.plotWidth / 2};
  }

  get hoverLabel() {
    return this.hover ? this.hover.index + this.xStart : null;
  }

  trackLine(_: number, line: Line) {
    return line.series.id;
  }
}
