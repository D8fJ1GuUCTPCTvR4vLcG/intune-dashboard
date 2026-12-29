import { useEffect, useRef, useState } from 'preact/hooks';
import { formatDate, formatNumber, formatPercent, type Status } from './labels';

export interface Bar {
  key: string;
  label: string;
  count: number;
  hint?: string;
}

/** Horizontal bars. Every value is printed, so no information depends on colour or hover. */
export function BarList({ bars, total, label }: { bars: Bar[]; total: number; label: string }) {
  const max = Math.max(1, ...bars.map((bar) => bar.count));
  return (
    <ul class="bars" aria-label={label}>
      {bars.map((bar) => (
        <li key={bar.key}>
          <span class="bar-label">
            {bar.label}
            {bar.hint && <small>{bar.hint}</small>}
          </span>
          <span class="bar-track" aria-hidden="true">
            <span class="bar-fill" style={{ width: `${(bar.count / max) * 100}%` }} />
          </span>
          <span class="bar-value">
            {formatNumber(bar.count)} <small>{formatPercent(bar.count, total)}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface Segment {
  key: string;
  status: Status;
  count: number;
  href?: string;
}

/** One whole split into parts. The legend carries icon, name, count and share of every part. */
export function SegmentBar({ segments, label }: { segments: Segment[]; label: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  return (
    <div>
      <div class="segments" aria-hidden="true">
        {segments
          .filter((segment) => segment.count > 0)
          .map((segment) => (
            <span
              key={segment.key}
              class={`segment ${segment.status.tone}`}
              style={{ flexGrow: segment.count }}
              title={`${segment.status.label}: ${formatNumber(segment.count)} (${formatPercent(segment.count, total)})`}
            />
          ))}
      </div>
      <ul class="legend" aria-label={label}>
        {segments.map((segment) => (
          <li key={segment.key}>
            <span class={`mark ${segment.status.tone}`} aria-hidden="true">
              {segment.status.icon}
            </span>
            <span>{segment.status.label}</span>
            <strong>{formatNumber(segment.count)}</strong>
            <small>{formatPercent(segment.count, total)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface TrendPoint {
  date: string;
  part: number;
  total: number;
}

const HEIGHT = 240;
const PAD = { left: 44, right: 16, top: 12, bottom: 28 };

/** Share over time on one fixed 0–100 % axis. Pointer and arrow keys move the crosshair. */
export function TrendChart({ points, label }: { points: TrendPoint[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const root = useRef<HTMLDivElement>(null);
  // One unit equals one pixel, so that the text keeps its size on every screen.
  useEffect(() => {
    if (!root.current) return undefined;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const start = Date.parse(first.date);
  const span = Math.max(1, Date.parse(last.date) - start);
  const x = (point: TrendPoint) =>
    points.length === 1 ? width / 2 : PAD.left + ((Date.parse(point.date) - start) / span) * (width - PAD.left - PAD.right);
  const y = (share: number) => PAD.top + (1 - share) * (HEIGHT - PAD.top - PAD.bottom);
  const share = (point: TrendPoint) => (point.total > 0 ? point.part / point.total : 0);
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point).toFixed(1)} ${y(share(point)).toFixed(1)}`).join('');
  const current = points[active ?? points.length - 1] ?? last;

  const move = (event: PointerEvent) => {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * width;
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(x(point) - position) < Math.abs(x(points[nearest] ?? first) - position)) nearest = index;
    });
    setActive(nearest);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((value) => Math.min(points.length - 1, Math.max(0, (value ?? points.length - 1) + step)));
  };

  return (
    <div class="trend" ref={root}>
      <p class="trend-value" aria-live="polite">
        <strong>{formatPercent(current.part, current.total)}</strong> aktuell am {formatDate(current.date)}
        <small>
          {' '}
          ({formatNumber(current.part)} von {formatNumber(current.total)} Geräten)
        </small>
      </p>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={`${label}. Mit den Pfeiltasten einzelne Tage auswählen.`}
        tabIndex={0}
        onPointerMove={move}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line class={tick === 0 ? 'axis' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 8} y={y(tick) + 4} text-anchor="end">
              {tick * 100} %
            </text>
          </g>
        ))}
        {points.length > 1 && (
          <>
            <text x={PAD.left} y={HEIGHT - 8}>
              {formatDate(first.date)}
            </text>
            <text x={width - PAD.right} y={HEIGHT - 8} text-anchor="end">
              {formatDate(last.date)}
            </text>
          </>
        )}
        <path class="line" d={path} />
        {active !== null && <line class="crosshair" x1={x(current)} x2={x(current)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        <circle class="dot" cx={x(current)} cy={y(share(current))} r={5} />
      </svg>
    </div>
  );
}
