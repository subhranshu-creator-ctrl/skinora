"use client";

export interface DailyTrendPoint {
  date: string;
  label: string;
  registrations: number;
  analyses: number;
  basicAnalyses: number;
  advancedAnalyses: number;
  failedAnalyses: number;
  revenueInr: number;
}

export function CeoTrendsChart({ data }: { data: DailyTrendPoint[] }) {
  const maxY = Math.max(
    1,
    ...data.map((d) => Math.max(d.analyses, d.registrations))
  );
  const width = 640;
  const height = 210;
  const padLeft = 32;
  const padBottom = 28;
  const padTop = 16;
  const padRight = 14;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const stepX = data.length > 1 ? plotW / data.length : plotW;

  const regPoints = data
    .map((d, i) => {
      const x = padLeft + i * stepX + stepX / 2;
      const y = padTop + plotH - (d.registrations / maxY) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-[19px] font-medium text-[#27211C]">
            14-Day Activity &amp; Growth Trend
          </h3>
          <p className="font-body text-[12.5px] text-[#6B655D]">
            Actual persisted daily registrations and completed AI analyses
          </p>
        </div>
        <div className="flex items-center gap-4 text-[12px] font-body">
          <span className="inline-flex items-center gap-1.5 text-[#0F3D2E]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0F3D2E]" />
            Analyses
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#8C6F47]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C5A477]" />
            Registrations
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="14-day registrations and AI analyses chart"
          className="w-full min-w-[460px] h-52"
        >
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH - frac * plotH;
            const val = Math.round(frac * maxY);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#EFECE4"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#8E877D] text-[10px]"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const barW = Math.max(8, Math.min(22, stepX * 0.45));
            const x = padLeft + i * stepX + (stepX - barW) / 2;
            const barH = (d.analyses / maxY) * plotH;
            const y = padTop + plotH - barH;
            const showLabel = i % 2 === 0 || i === data.length - 1;
            return (
              <g key={d.date}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(barH, 1.5)}
                  rx="3"
                  fill={d.analyses > 0 ? "#0F3D2E" : "#EFECE4"}
                >
                  <title>{`${d.label}: ${d.analyses} analyses, ${d.registrations} registrations`}</title>
                </rect>
                {showLabel && (
                  <text
                    x={padLeft + i * stepX + stepX / 2}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#6B655D] text-[10px]"
                  >
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}

          {data.length > 1 && (
            <polyline
              fill="none"
              stroke="#C5A477"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={regPoints}
            />
          )}

          {data.map((d, i) => {
            const cx = padLeft + i * stepX + stepX / 2;
            const cy = padTop + plotH - (d.registrations / maxY) * plotH;
            return (
              <circle
                key={`pt-${d.date}`}
                cx={cx}
                cy={cy}
                r={d.registrations > 0 ? 3.5 : 2}
                fill={d.registrations > 0 ? "#8C6F47" : "#D8D0BE"}
              >
                <title>{`${d.label}: ${d.registrations} new users`}</title>
              </circle>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function CeoRevenueAndSuccessCharts({
  data,
  completedRuns,
  failedRuns,
  paidPlansBreakdown,
}: {
  data: DailyTrendPoint[];
  completedRuns: number;
  failedRuns: number;
  paidPlansBreakdown: {
    free: number;
    starter: number;
    progress: number;
    premium: number;
  };
}) {
  const totalRuns = completedRuns + failedRuns;
  const successPct =
    totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 100) : 0;

  const totalPlanUsers =
    paidPlansBreakdown.free +
    paidPlansBreakdown.starter +
    paidPlansBreakdown.progress +
    paidPlansBreakdown.premium;

  const maxRev = Math.max(100, ...data.map((d) => d.revenueInr));
  const hasAnyRevenue = data.some((d) => d.revenueInr > 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 flex flex-col justify-between gap-4">
        <div>
          <h3 className="font-display text-[19px] font-medium text-[#27211C]">
            AI Engine Health &amp; Plan Distribution
          </h3>
          <p className="font-body text-[12.5px] text-[#6B655D]">
            Runtime diagnostics observed and customer membership breakdown
          </p>
        </div>

        <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3.5">
          <div className="flex items-center justify-between text-[13px] font-body mb-2">
            <span className="text-[#4D4840]">Observed AI Runs</span>
            <span className="font-medium text-[#27211C]">
              {totalRuns > 0
                ? `${completedRuns} succeeded · ${failedRuns} failed (${successPct}%)`
                : "No runtime inference events recorded in current process"}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#EFECE4] overflow-hidden flex">
            {totalRuns > 0 && (
              <>
                <div
                  className="bg-[#0F3D2E] h-full transition-all"
                  style={{ width: `${successPct}%` }}
                />
                <div
                  className="bg-[#B85C4C] h-full transition-all"
                  style={{ width: `${100 - successPct}%` }}
                />
              </>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {(
            [
              { label: "Free Plan (₹0)", count: paidPlansBreakdown.free, color: "bg-[#C5A477]" },
              { label: "Starter (₹99/mo)", count: paidPlansBreakdown.starter, color: "bg-[#8C6F47]" },
              { label: "Progress (₹349/mo)", count: paidPlansBreakdown.progress, color: "bg-[#3E6B5B]" },
              { label: "Premium (₹749/mo)", count: paidPlansBreakdown.premium, color: "bg-[#0F3D2E]" },
            ] as const
          ).map((row) => {
            const pct =
              totalPlanUsers > 0 ? Math.round((row.count / totalPlanUsers) * 100) : 0;
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-[12.5px] font-body text-[#4D4840]">
                  <span>{row.label}</span>
                  <span className="font-medium text-[#27211C]">
                    {row.count} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EFECE4] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${row.color}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 flex flex-col justify-between gap-4">
        <div>
          <h3 className="font-display text-[19px] font-medium text-[#27211C]">
            Verified Revenue (Last 14 Days)
          </h3>
          <p className="font-body text-[12.5px] text-[#6B655D]">
            Computed strictly from verified payment records (₹ INR)
          </p>
        </div>

        {!hasAnyRevenue ? (
          <div className="flex-1 min-h-[150px] rounded-xl border border-dashed border-[#D8D0BE] bg-[#FAF8F2] flex flex-col items-center justify-center p-5 text-center">
            <p className="font-body text-[14px] font-medium text-[#27211C]">
              ₹0 verified revenue recorded in this period
            </p>
            <p className="font-body text-[12.5px] text-[#6B655D] mt-1 max-w-sm">
              Revenue figures update automatically only when payment records reach verified settlement status.
            </p>
          </div>
        ) : (
          <div className="h-[160px] flex items-end gap-1.5 pt-3">
            {data.map((d) => {
              const hPct = Math.round((d.revenueInr / maxRev) * 100);
              return (
                <div
                  key={`rev-${d.date}`}
                  className="flex-1 flex flex-col items-center gap-1 h-full justify-end"
                  title={`${d.label}: ₹${d.revenueInr}`}
                >
                  <div
                    className="w-full rounded-t bg-[#C5A477] transition-all"
                    style={{ height: `${Math.max(4, hPct)}%` }}
                  />
                  <span className="text-[9px] font-body text-[#8E877D] truncate max-w-full">
                    {d.label.split(" ")[0]}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
