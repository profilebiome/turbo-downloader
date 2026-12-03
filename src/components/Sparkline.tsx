import { useId } from "react";

interface SparklineProps {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
  label?: string;
}

export function Sparkline({
  values,
  color = "var(--accent)",
  height = 44,
  className,
  label,
}: SparklineProps) {
  const gradientId = useId().replace(/:/g, "");
  const width = 240;
  const samples = values.length > 1 ? values : [0, 0];
  const max = Math.max(...samples, 1);
  const stepX = width / (samples.length - 1);
  const points = samples.map((value, index) => {
    const x = index * stepX;
    const y = height - 4 - (value / max) * (height - 10);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M ${points.join(" L ")}`;
  const area = `${line} L ${width},${height} L 0,${height} Z`;

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label ?? "Historial de velocidad"}
      style={{ width: "100%", height }}
    >
      <defs>
        <linearGradient id={`fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#fill-${gradientId})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
