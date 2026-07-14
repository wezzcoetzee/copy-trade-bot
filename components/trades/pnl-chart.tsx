import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from "@/components/ui/chart";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Cell } from "recharts";
import { formatDollar } from "@/lib/formatters";

interface PnlChartProps {
  data: Array<{
    symbol: string;
    pnl: number;
    fill: string;
  }>;
}

const chartConfig = {
  pnl: {
    label: "PnL",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

export function PnlChart({ data }: PnlChartProps) {
  if (data.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>PnL by Symbol</CardTitle>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="h-80 w-full">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis dataKey="symbol" className="text-xs" />
            <YAxis className="text-xs" />
            <ChartTooltip
              content={<ChartTooltipContent />}
              formatter={(value) => formatDollar(value as number)}
            />
            <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
              {data.map((entry, index) => (
                <Cell key={index} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
