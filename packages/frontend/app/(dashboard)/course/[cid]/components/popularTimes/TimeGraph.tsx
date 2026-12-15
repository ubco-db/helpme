'use client'

import { formatDateHour, formatWaitTime } from '@/app/utils/timeFormatUtils'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/app/components/ui/chart'
import type { ChartConfig } from '@/app/components/ui/chart'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { range } from 'lodash'
import { useMemo } from 'react'

// The bar color used by the popular times graph.
const BAR_COLOR = '#40a9ff'

type TimeGraphProps = {
  /** 24 hourly wait-time values (in minutes), indexed by hour of day. */
  values: number[]
  /** Largest wait time in the week, used to scale the y axis. */
  maxTime: number
  /** First hour of the day (inclusive) that should be shown. */
  firstHour: number
  /** Last hour of the day (inclusive) that should be shown. */
  lastHour: number
}

/**
 * Popular times bar graph shown on the course page.
 *
 * Rewritten on top of the shadcn/recharts chart primitives (the previous
 * implementation used @visx, which was outdated and positioned bars by the
 * hour-of-day value against a band scale, so hours outside the visible range
 * collapsed to a single x position).
 */
const TimeGraph: React.FC<TimeGraphProps> = ({
  values,
  maxTime,
  firstHour,
  lastHour,
}) => {
  const startHour = Math.max(0, firstHour)
  const endHour = Math.min(23, lastHour)

  const data = useMemo(() => {
    const hours = range(startHour, endHour + 1)
    return hours.map((hour) => ({
      hour,
      wait: Math.max(0, values[hour] ?? 0),
    }))
  }, [values, startHour, endHour])

  // number of minutes between each grid row line
  const gridRowInterval = maxTime >= 60 ? 60 : 30
  const maxTickVal = Math.max(maxTime, gridRowInterval)
  const yAxisTickValues = useMemo(
    () => range(gridRowInterval, maxTickVal + 1, gridRowInterval),
    [gridRowInterval, maxTickVal],
  )

  const chartConfig = {
    wait: { label: 'Wait time', color: BAR_COLOR },
  } satisfies ChartConfig

  return (
    <ChartContainer
      config={chartConfig}
      className="aspect-auto! h-[220px] w-full"
    >
      <BarChart
        accessibilityLayer
        data={data}
        margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="hour"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          interval={0}
          tickFormatter={(hour: number) =>
            (hour - startHour) % 3 === 0 ? formatDateHour(hour) : ''
          }
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          width={45}
          domain={[0, maxTickVal + 5]}
          ticks={yAxisTickValues}
          tickFormatter={(minutes: number) => formatWaitTime(minutes)}
        />
        <ChartTooltip
          cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }}
          content={
            <ChartTooltipContent
              hideLabel
              formatter={(value) => formatWaitTime(Number(value))}
            />
          }
        />
        <Bar
          dataKey="wait"
          name="Wait time"
          fill={BAR_COLOR}
          radius={[10, 10, 0, 0]}
          maxBarSize={40}
        />
      </BarChart>
    </ChartContainer>
  )
}

export default TimeGraph
