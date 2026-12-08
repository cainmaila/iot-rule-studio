import React, { useRef, useState } from 'react';
import { ThresholdZone, ThresholdZoneColor } from '../types/flow';

interface ThresholdBandChartProps {
  thresholds: number[];
  zones: ThresholdZone[];
  chartMin: number;
  chartMax: number;
  history: number[];
  currentValue: number | null;
  activeZoneId?: string;
  compact?: boolean;
  height?: number;
  hysteresis?: number;
  addLineMode?: boolean;
  onChangeThresholds?: (nextThresholds: number[]) => void;
  onAddThresholdAt?: (value: number) => void;
}

const ZONE_FILL: Record<ThresholdZoneColor, string> = {
  critical: 'rgba(220, 38, 38, 0.11)',
  warning: 'rgba(217, 119, 6, 0.11)',
  normal: 'rgba(22, 163, 74, 0.10)',
  info: 'rgba(37, 99, 235, 0.10)',
  neutral: 'rgba(100, 116, 139, 0.08)',
};

const ZONE_FILL_ACTIVE: Record<ThresholdZoneColor, string> = {
  critical: 'rgba(220, 38, 38, 0.22)',
  warning: 'rgba(217, 119, 6, 0.22)',
  normal: 'rgba(22, 163, 74, 0.20)',
  info: 'rgba(37, 99, 235, 0.20)',
  neutral: 'rgba(100, 116, 139, 0.16)',
};

const ZONE_STROKE: Record<ThresholdZoneColor, string> = {
  critical: '#dc2626',
  warning: '#d97706',
  normal: '#16a34a',
  info: '#2563eb',
  neutral: '#64748b',
};

export const ThresholdBandChart: React.FC<ThresholdBandChartProps> = ({
  thresholds,
  zones,
  chartMin,
  chartMax,
  history,
  currentValue,
  activeZoneId,
  compact = false,
  height = 220,
  hysteresis = 0,
  addLineMode = false,
  onChangeThresholds,
  onAddThresholdAt,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingLineIdx, setDraggingLineIdx] = useState<number | null>(null);
  const [hoverVal, setHoverVal] = useState<number | null>(null);

  const width = compact ? 232 : 340;
  const svgHeight = compact ? 92 : height;
  const padLeft = compact ? 28 : 42;
  const padRight = compact ? 8 : 54;
  const padTop = compact ? 6 : 14;
  const padBottom = compact ? 6 : 22;

  const plotW = Math.max(40, width - padLeft - padRight);
  const plotH = Math.max(30, svgHeight - padTop - padBottom);
  const minVal = chartMin;
  const maxVal = chartMax > chartMin ? chartMax : chartMin + 100;
  const span = maxVal - minVal;

  const valToY = (v: number): number => {
    const clamped = Math.max(minVal, Math.min(maxVal, v));
    const ratio = (clamped - minVal) / span;
    return padTop + plotH * (1 - ratio);
  };

  const yToVal = (y: number): number => {
    const ratio = 1 - (y - padTop) / plotH;
    const raw = minVal + Math.max(0, Math.min(1, ratio)) * span;
    const step = span <= 10 ? 0.1 : span <= 50 ? 0.5 : 1;
    return Number((Math.round(raw / step) * step).toFixed(step < 1 ? 1 : 0));
  };

  const getSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = width / Math.max(1, rect.width);
    const scaleY = svgHeight / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const sortedThresholds = [...thresholds].sort((a, b) => b - a);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (compact) return;
    const { y } = getSvgCoords(e.clientX, e.clientY);
    const v = yToVal(y);
    setHoverVal(v);

    if (draggingLineIdx !== null && onChangeThresholds) {
      const minGap = span <= 10 ? 0.2 : 1;
      const upperBound =
        draggingLineIdx === 0 ? maxVal - minGap : sortedThresholds[draggingLineIdx - 1] - minGap;
      const lowerBound =
        draggingLineIdx === sortedThresholds.length - 1
          ? minVal + minGap
          : sortedThresholds[draggingLineIdx + 1] + minGap;

      const clamped = Math.max(lowerBound, Math.min(upperBound, v));
      const next = [...sortedThresholds];
      next[draggingLineIdx] = Number(clamped.toFixed(1));
      onChangeThresholds(next);
    }
  };

  const handlePointerUp = () => {
    setDraggingLineIdx(null);
  };

  const handleChartClick = (e: React.PointerEvent<SVGSVGElement>) => {
    if (compact || !addLineMode || !onAddThresholdAt || draggingLineIdx !== null) return;
    const { x, y } = getSvgCoords(e.clientX, e.clientY);
    if (x < padLeft || x > padLeft + plotW || y < padTop || y > padTop + plotH) return;
    onAddThresholdAt(yToVal(y));
  };

  // Build band polygons from top to bottom
  const boundaries = [maxVal, ...sortedThresholds, minVal];

  // Build trend polyline
  const samples = history.length > 0 ? history : currentValue !== null ? [currentValue] : [];
  const pointsAttr = samples
    .map((val, idx) => {
      const x =
        samples.length <= 1
          ? padLeft + plotW
          : padLeft + (idx / (samples.length - 1)) * plotW;
      const y = valToY(val);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const activeZoneObj = zones.find((z) => z.id === activeZoneId);
  const lineColor = activeZoneObj ? ZONE_STROKE[activeZoneObj.color] : '#2563eb';

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${svgHeight}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        setDraggingLineIdx(null);
        setHoverVal(null);
      }}
      onPointerDown={handleChartClick}
      className={`w-full select-none rounded-lg border border-slate-200 bg-white ${
        compact ? 'h-[92px]' : addLineMode ? 'cursor-crosshair' : 'cursor-default'
      }`}
      aria-label="多段閥值狀態分區圖表"
    >
      {/* Colored Horizontal Bands */}
      {zones.map((zone, idx) => {
        const topVal = boundaries[idx] ?? maxVal;
        const botVal = boundaries[idx + 1] ?? minVal;
        const yTop = valToY(topVal);
        const yBot = valToY(botVal);
        const bandH = Math.max(0, yBot - yTop);
        const isCurrent = zone.id === activeZoneId;

        return (
          <g key={zone.id}>
            <rect
              x={padLeft}
              y={yTop}
              width={plotW}
              height={bandH}
              fill={isCurrent ? ZONE_FILL_ACTIVE[zone.color] : ZONE_FILL[zone.color]}
            />
            {bandH >= (compact ? 11 : 14) && (
              <text
                x={compact ? padLeft + 4 : padLeft + plotW + 6}
                y={yTop + bandH / 2 + 3}
                fontSize={compact ? 8 : 10}
                fontWeight={isCurrent ? 700 : 500}
                fill={isCurrent ? ZONE_STROKE[zone.color] : '#475569'}
              >
                {zone.name}
              </text>
            )}
          </g>
        );
      })}

      {/* Axis Frame */}
      <rect
        x={padLeft}
        y={padTop}
        width={plotW}
        height={plotH}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth={1}
      />

      {/* Min / Max Y Labels */}
      <text
        x={padLeft - 4}
        y={padTop + 7}
        textAnchor="end"
        fontSize={compact ? 8 : 9}
        className="font-mono"
        fill="#94a3b8"
      >
        {maxVal}
      </text>
      <text
        x={padLeft - 4}
        y={padTop + plotH}
        textAnchor="end"
        fontSize={compact ? 8 : 9}
        className="font-mono"
        fill="#94a3b8"
      >
        {minVal}
      </text>

      {/* Time Axis Label (non-compact) */}
      {!compact && (
        <text
          x={padLeft + plotW / 2}
          y={svgHeight - 5}
          textAnchor="middle"
          fontSize={9}
          fill="#94a3b8"
        >
          時間序列 →（拖曳橫線可調整門檻）
        </text>
      )}

      {/* Trend Signal Polyline */}
      {samples.length > 1 && (
        <polyline
          fill="none"
          stroke={lineColor}
          strokeWidth={compact ? 1.75 : 2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pointsAttr}
        />
      )}

      {/* Current Value Dot */}
      {currentValue !== null && (
        <circle
          cx={padLeft + plotW}
          cy={valToY(currentValue)}
          r={compact ? 3 : 4}
          fill={lineColor}
          stroke="#ffffff"
          strokeWidth={1.5}
        />
      )}

      {/* Draggable Horizontal Threshold Lines + Noise-Filter Deadband */}
      {sortedThresholds.map((val, idx) => {
        const y = valToY(val);
        const isDragging = draggingLineIdx === idx;
        const h = Math.max(0, hysteresis || 0);
        const yBandTop = h > 0 ? valToY(val + h) : y;
        const yBandBot = h > 0 ? valToY(val - h) : y;
        const bandHeight = Math.max(0, yBandBot - yBandTop);

        return (
          <g key={`line-${idx}`}>
            {h > 0 && bandHeight > 0.5 && (
              <rect
                x={padLeft}
                y={yBandTop}
                width={plotW}
                height={bandHeight}
                fill="rgba(71, 85, 105, 0.12)"
                stroke="rgba(100, 116, 139, 0.28)"
                strokeWidth={0.5}
                strokeDasharray="2 2"
                className="pointer-events-none"
              />
            )}
            <line
              x1={padLeft}
              y1={y}
              x2={padLeft + plotW}
              y2={y}
              stroke={isDragging ? '#2563eb' : '#475569'}
              strokeWidth={isDragging ? 2 : 1.2}
              strokeDasharray={compact ? '3 2' : '5 3'}
            />
            {!compact && (
              <>
                <text
                  x={padLeft - 4}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={9}
                  fontWeight={600}
                  className="font-mono"
                  fill={isDragging ? '#2563eb' : '#334155'}
                >
                  {val}
                </text>
                {/* Invisible wider drag handle */}
                {onChangeThresholds && (
                  <rect
                    x={padLeft}
                    y={y - 7}
                    width={plotW}
                    height={14}
                    fill="transparent"
                    className="cursor-ns-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingLineIdx(idx);
                    }}
                  />
                )}
              </>
            )}
          </g>
        );
      })}

      {/* Add-Line Hover Guide */}
      {!compact && addLineMode && hoverVal !== null && (
        <g className="pointer-events-none">
          <line
            x1={padLeft}
            y1={valToY(hoverVal)}
            x2={padLeft + plotW}
            y2={valToY(hoverVal)}
            stroke="#2563eb"
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
          <text
            x={padLeft + 6}
            y={valToY(hoverVal) - 4}
            fontSize={9}
            fontWeight={600}
            className="font-mono"
            fill="#2563eb"
          >
            + 新增線於 {hoverVal}
          </text>
        </g>
      )}
    </svg>
  );
};
