'use client'

import { useEffect, useState, type ReactElement } from 'react'
import {
  Alert,
  Card,
  Checkbox,
  Empty,
  Segmented,
  Spin,
  Statistic,
  Table,
  Tooltip,
  type TableColumnsType,
} from 'antd'
import useSWR from 'swr'
import Link from 'next/link'
import { InfoCircleOutlined } from '@ant-design/icons'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts'
import {
  type EmbeddableQuestionUsageInsight,
  type EmbeddableQuestionUsageInsights as UsageInsights,
  type ReasonCluster,
  type ReasonClusterResult,
} from '@koh/common'
import { API } from '@/app/api'
import { getErrorMessage } from '@/app/utils/generalUtils'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/app/components/ui/chart'
import styles from './EmbeddableQuestionUsageInsights.module.css'

const usageConfig = {
  students: { label: 'Students', color: '#2563eb' },
} satisfies ChartConfig

const attemptConfig = {
  averageScore: { label: 'Average grade', color: '#16a34a' },
  students: { label: 'Students still trying', color: '#94a3b8' },
} satisfies ChartConfig

const timeConfig = {
  uses: { label: 'Submissions', color: '#9333ea' },
  students: { label: 'Students', color: '#2563eb' },
} satisfies ChartConfig

const improvementConfig = {
  students: { label: 'Students', color: '#16a34a' },
} satisfies ChartConfig

function formatDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : `${delta}`
}

/** Red for a decrease, gray for no change, darker green for a larger gain. */
function improvementColor(delta: number): string {
  if (delta < 0) {
    return '#dc2626'
  }
  if (delta === 0) {
    return '#a1a1aa'
  }
  const intensity = Math.min(1, delta / 2)
  const light = [220, 252, 231]
  const dark = [21, 128, 61]
  const channels = light.map((channel, index) =>
    Math.round(channel + (dark[index] - channel) * intensity),
  )
  return `rgb(${channels.join(',')})`
}

function shortDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

const UsageDistributionChart = ({
  question,
}: {
  question: EmbeddableQuestionUsageInsight
}): ReactElement => (
  <ChartContainer config={usageConfig} className="h-64 w-full">
    <BarChart
      data={question.usageDistribution}
      margin={{ top: 8, right: 8, bottom: 28, left: 8 }}
    >
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="uses"
        tickLine={false}
        axisLine={false}
        allowDecimals={false}
        minTickGap={24}
        tickFormatter={(value) =>
          `${value} ${Number(value) === 1 ? 'submission' : 'submissions'}`
        }
      />
      <YAxis
        allowDecimals={false}
        tickLine={false}
        axisLine={false}
        width={48}
        label={{
          value: 'Number of Students',
          angle: -90,
          position: 'insideLeft',
          style: { textAnchor: 'middle', fontSize: 12 },
        }}
      />
      <ChartTooltip
        cursor={false}
        content={
          <ChartTooltipContent
            labelFormatter={(_, payload) => {
              const uses = payload?.[0]?.payload?.uses
              return typeof uses === 'number'
                ? `${uses} ${uses === 1 ? 'submission' : 'submissions'}`
                : null
            }}
          />
        }
      />
      <Bar
        dataKey="students"
        fill="var(--color-students)"
        radius={[4, 4, 0, 0]}
        maxBarSize={48}
      />
    </BarChart>
  </ChartContainer>
)

const AverageScoreByAttemptChart = ({
  question,
}: {
  question: EmbeddableQuestionUsageInsight
}): ReactElement => {
  // A question can have feedback rows whose grading settings were later removed;
  // in that case maxScore is 0, so derive a usable domain from the data.
  const maxScore = Math.max(
    question.maxScore,
    ...question.averageScoreByAttempt.map((point) => point.maxScore),
    1,
  )
  return (
    <ChartContainer config={attemptConfig} className="h-72 w-full">
      <ComposedChart
        data={question.averageScoreByAttempt}
        margin={{ top: 8, right: 8, bottom: 28, left: 8 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="attempt"
          tickLine={false}
          axisLine={false}
          minTickGap={10}
          tickFormatter={(value) => `${value}`}
          label={{
            value: 'Submission Number',
            position: 'insideBottom',
            offset: -16,
            style: { fontSize: 12 },
          }}
        />
        <YAxis
          yAxisId="grade"
          domain={[0, maxScore]}
          tickLine={false}
          axisLine={false}
          width={44}
          label={{
            value: 'Provisional Grade',
            angle: -90,
            position: 'insideLeft',
            style: { textAnchor: 'middle', fontSize: 12 },
          }}
        />
        <YAxis
          yAxisId="students"
          orientation="right"
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={48}
          label={{
            value: 'Students Still Trying',
            angle: 90,
            position: 'insideRight',
            style: { textAnchor: 'middle', fontSize: 12 },
          }}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const use = payload?.[0]?.payload?.attempt
                return typeof use === 'number' ? `Submission ${use}` : null
              }}
            />
          }
        />
        {/* Participation is easy to lose in a grade-only line chart: far fewer
            students keep submitting at later uses, which changes how much the
            later averages should be trusted. */}
        <Bar
          yAxisId="students"
          dataKey="students"
          fill="var(--color-students)"
          fillOpacity={0.35}
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
        />
        <Line
          yAxisId="grade"
          dataKey="averageScore"
          stroke="var(--color-averageScore)"
          strokeWidth={2}
          dot={{ r: 3 }}
        />
      </ComposedChart>
    </ChartContainer>
  )
}

type ImprovementPoint = {
  delta: number
  students: number
  fill: string
}

function ImprovementTooltip({
  active,
  payload,
  totalStudents,
}: {
  active?: boolean
  payload?: { payload?: ImprovementPoint }[]
  totalStudents: number
}): ReactElement | null {
  const point = payload?.[0]?.payload
  if (!active || !point) {
    return null
  }
  const percent =
    totalStudents > 0 ? Math.round((point.students / totalStudents) * 100) : 0
  return (
    <div className="rounded-lg border border-zinc-200/50 bg-white px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">
        {formatDelta(point.delta)}{' '}
        {Math.abs(point.delta) === 1 ? 'point' : 'points'}
      </div>
      <div className="text-gray-600">
        {point.students} {point.students === 1 ? 'student' : 'students'} (
        {percent}%)
      </div>
    </div>
  )
}

const ImprovementDistributionChart = ({
  question,
}: {
  question: EmbeddableQuestionUsageInsight
}): ReactElement => {
  const data = question.improvementDistribution.map((entry) => ({
    delta: entry.delta,
    students: entry.students,
    fill: improvementColor(entry.delta),
  }))
  const totalStudents = data.reduce((total, entry) => total + entry.students, 0)
  const showSliceLabels = data.length <= 6

  return (
    <div>
      <ChartContainer
        config={improvementConfig}
        className="mx-auto h-56 w-full max-w-md"
      >
        <PieChart>
          <ChartTooltip
            cursor={false}
            content={<ImprovementTooltip totalStudents={totalStudents} />}
          />
          <Pie
            data={data}
            dataKey="students"
            nameKey="delta"
            cx="50%"
            cy="50%"
            innerRadius={45}
            outerRadius={70}
            paddingAngle={2}
            stroke="white"
            strokeWidth={2}
            label={
              showSliceLabels
                ? (entry) => formatDelta(Number(entry.name))
                : false
            }
            labelLine={false}
          >
            {data.map((entry) => (
              <Cell key={entry.delta} fill={entry.fill} />
            ))}
          </Pie>
        </PieChart>
      </ChartContainer>
      <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
        {data.map((entry) => (
          <span key={entry.delta} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: entry.fill }}
            />
            {formatDelta(entry.delta)} ({entry.students})
          </span>
        ))}
      </div>
    </div>
  )
}

const UsageOverTimeChart = ({
  question,
  bucket,
}: {
  question: EmbeddableQuestionUsageInsight
  bucket: 'day' | 'hour'
}): ReactElement => {
  const data =
    bucket === 'day'
      ? question.usageByDay.map((point) => ({
          label: shortDate(point.date),
          uses: point.uses,
          students: point.students,
        }))
      : question.usageByHour.map((point) => ({
          label: point.label,
          uses: point.uses,
          students: point.students,
        }))

  return (
    <ChartContainer config={timeConfig} className="h-64 w-full">
      <ComposedChart data={data}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          minTickGap={bucket === 'hour' ? 36 : 24}
        />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={28}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          dataKey="uses"
          type="monotone"
          fill="var(--color-uses)"
          fillOpacity={0.2}
          stroke="var(--color-uses)"
          strokeWidth={2}
        />
        <Line
          dataKey="students"
          type="monotone"
          stroke="var(--color-students)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          dot={false}
        />
      </ComposedChart>
    </ChartContainer>
  )
}

const reasonClusterColumns: TableColumnsType<ReasonCluster> = [
  {
    title: 'Group',
    dataIndex: 'label',
    key: 'label',
    render: (label: string, record: ReasonCluster) => {
      const similar = Math.max(0, record.reasons.length - 1)
      return (
        <div>
          <div className="whitespace-normal font-medium">{label}</div>
          {similar > 0 && (
            <Tooltip
              placement="topLeft"
              styles={{ root: { maxWidth: 520 } }}
              title={
                <div className="max-h-64 overflow-y-auto whitespace-normal">
                  <div className="mb-1 font-medium">
                    {similar} semantically similar{' '}
                    {similar === 1 ? 'reason' : 'reasons'}
                  </div>
                  <ul className="list-disc pl-4">
                    {record.reasons.slice(1).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </div>
              }
            >
              <span className="cursor-help text-xs text-blue-600 underline">
                (+{similar} similar {similar === 1 ? 'reason' : 'reasons'})
              </span>
            </Tooltip>
          )}
        </div>
      )
    },
  },
  {
    title: 'Occurrences',
    dataIndex: 'count',
    key: 'count',
    width: 110,
  },
  {
    title: 'Average grade',
    dataIndex: 'averageScore',
    key: 'averageScore',
    width: 120,
    render: (score: number) => score.toFixed(2),
  },
]

function QuestionUsageCard({
  courseId,
  question,
  excludeAfterFullMarks,
  onExcludeAfterFullMarksChange,
  isUpdating,
}: {
  courseId: number
  question: EmbeddableQuestionUsageInsight
  excludeAfterFullMarks: boolean
  onExcludeAfterFullMarksChange: (value: boolean) => void
  isUpdating: boolean
}): ReactElement {
  const [timeBucket, setTimeBucket] = useState<'day' | 'hour'>('day')
  const hasImprovement = question.improvementDistribution.length > 0
  const {
    data: clusterResult,
    error: clustersError,
    isLoading: clustersLoading,
  } = useSWR<ReasonClusterResult>(
    ['reason-clusters', courseId, question.questionId, question.totalUses],
    async ([, id, questionId]: readonly [string, number, number, number]) =>
      await API.lti.embeddableQuestion.getReasonClusters(id, questionId),
    { revalidateOnFocus: false },
  )
  const clusters = clusterResult?.clusters ?? []
  return (
    <Card
      id={`embeddable-question-${question.questionId}`}
      title={
        <h3 className="m-0 text-lg font-semibold">
          {question.title || `Question ${question.questionId}`}
        </h3>
      }
      className="scroll-mt-4"
      classNames={{ body: 'p-3 md:p-6' }}
    >
      <p className="mb-4 text-gray-600">{question.questionText}</p>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Statistic title="Submissions" value={question.totalUses} />
        <Statistic title="Students" value={question.uniqueStudents} />
        <Statistic
          title="Average Provisional Grade (on last submission)"

          value={question.averageScore ?? 0}
          precision={2}
          suffix={`/ ${question.maxScore}`}
        />
      </div>
      {question.studentsWithMultipleAttempts > 0 && (
        <p className="mb-5 text-sm text-gray-600">
          Average first-to-last improvement:{' '}
          {(question.averageImprovement ?? 0) > 0 ? '+' : ''}
          {(question.averageImprovement ?? 0).toFixed(2)} points across{' '}
          {question.studentsWithMultipleAttempts}{' '}
          {question.studentsWithMultipleAttempts === 1 ? 'student' : 'students'}{' '}
          with multiple submissions.
        </p>
      )}

      {question.totalUses === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No students have got feedback for this question yet."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <h4 className="mb-1 text-base font-medium">Usage</h4>
            <p className="mb-2 text-sm text-gray-500">
              How many times did students use the "Get Feedback" button for this
              question?
            </p>
            <UsageDistributionChart question={question} />
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h4 className="m-0 text-base font-medium">
                Average Provisional Grade by Submission
              </h4>
              <span className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={excludeAfterFullMarks}
                  onChange={(event) =>
                    onExcludeAfterFullMarksChange(event.target.checked)
                  }
                >
                  Exclude submissions after full marks
                </Checkbox>
                <Tooltip title="Some students keep adjusting their answer after getting full marks, which can inflate later averages. Enable this to ignore those later submissions.">
                  <InfoCircleOutlined
                    className="cursor-help text-gray-400"
                    aria-label="About excluding submissions after full marks"
                  />
                </Tooltip>
              </span>
            </div>
            <p className="mb-2 text-sm text-gray-500">
              How many submissions does it take before all students have full
              marks?
            </p>
            <div className="relative">
              <div
                className={
                  isUpdating
                    ? 'opacity-40 transition-opacity'
                    : 'transition-opacity'
                }
              >
                <AverageScoreByAttemptChart question={question} />
              </div>
              {isUpdating && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Spin size="small" />
                </div>
              )}
            </div>
          </div>

          <div>
            <h4 className="mb-1 text-base font-medium">
              First-to-last grade change
            </h4>
            <p className="mb-0 text-sm text-gray-500">
              How many students saw a grade improvement, and by how much?
            </p>
            <p className="mb-2 text-sm text-gray-500">
              Each student with at least two submissions contributes once, using
              their last provisional grade minus their first.
            </p>
            {hasImprovement ? (
              <ImprovementDistributionChart question={question} />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No students got feedback for this question more than once."
              />
            )}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="m-0 text-base font-medium">
                  Submissions Over Time
                </h4>
                <p className="text-sm text-gray-500">
                  When did students get feedback the most? How many waited until
                  last minute?
                </p>
              </div>
              <Segmented
                size="small"
                value={timeBucket}
                onChange={(value) => {
                  if (value === 'day' || value === 'hour') {
                    setTimeBucket(value)
                  }
                }}
                options={[
                  { label: 'Per day', value: 'day' },
                  { label: 'Per hour', value: 'hour' },
                ]}
              />
            </div>
            <UsageOverTimeChart question={question} bucket={timeBucket} />
          </div>

          <div>
            <h4 className="mb-1 text-base font-medium">
              Most Common AI Grading Reasons
            </h4>
            <p className="mb-0 text-sm text-gray-500">
              When the AI is asked to give feedback, it also gives a list of
              internal "reasons" to justify its grade. These are the most common
              reasons it gave.
            </p>
            <p className="mb-2 text-sm text-gray-500">
              Grouped semantically using an embedding model.
            </p>
            <div className="min-h-[360px]">
              {clustersLoading ? (
                <div className="flex h-[360px] flex-col items-center justify-center gap-3 text-sm text-gray-500">
                  <Spin />
                  <span>Using Embedding AI to group responses (5-30s)...</span>
                </div>
              ) : clustersError ? (
                <Alert
                  type="error"
                  showIcon
                  message="Could not group reasons"
                  description={getErrorMessage(clustersError)}
                />
              ) : clusters.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No reasons were recorded."
                />
              ) : (
                <>
                  {clusterResult?.usedEmbeddings === false && (
                    <Alert
                      className="mb-2"
                      type="info"
                      showIcon
                      message="Embedding AI is unavailable, so these groups use exact text instead of meaning."
                    />
                  )}
                  <Table
                    className={styles.reasonsTable}
                    size="small"
                    rowKey="label"
                    pagination={false}
                    scroll={{ y: 320 }}
                    dataSource={clusters}
                    columns={reasonClusterColumns}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

/**
 * Embeddable-question usage charts. This page only needs feedback rows, so it
 * is available independently of any autograder run. The autograder report links
 * here for per-question detail.
 */
export default function EmbeddableQuestionUsageInsights({
  courseId,
}: {
  courseId: number
}): ReactElement {
  const [excludeAfterFullMarks, setExcludeAfterFullMarks] = useState(true)
  const {
    data,
    error,
    isLoading,
    isValidating: isUpdating,
  } = useSWR<UsageInsights>(
    [
      'lti/embeddable-questions/usage',
      courseId,
      excludeAfterFullMarks,
    ] as const,
    async ([, id, exclude]: readonly [string, number, boolean]) =>
      await API.lti.embeddableQuestion.getUsageInsights(id, exclude),
    { keepPreviousData: true, revalidateOnFocus: false },
  )

  const updateExcludeAfterFullMarks = (next: boolean) => {
    setExcludeAfterFullMarks(next)
    const params = new URLSearchParams(window.location.search)
    params.set('excludeAfterFullMarks', String(next))
    // Update the shareable URL without a Next.js navigation, which can reset
    // the page's scroll position.
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}?${params.toString()}${window.location.hash}`,
    )
  }

  const usedQuestionCount =
    data?.questions.filter((question) => question.totalUses > 0).length ?? 0

  // Reflect a shared URL on first load. Reading window in a lazy initializer
  // would make the server and client markup disagree, so do it after mount.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get(
      'excludeAfterFullMarks',
    )
    if (value != undefined) {
      setExcludeAfterFullMarks(value !== 'false')
    }
  }, [])

  useEffect(() => {
    if (!data || typeof window === 'undefined' || !window.location.hash) {
      return
    }
    const targetId = decodeURIComponent(window.location.hash.slice(1))
    const target = document.getElementById(targetId)
    if (target) {
      requestAnimationFrame(() =>
        target.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      )
    }
  }, [data])

  return (
    <div className="flex w-full flex-col gap-4">
      <Card
        title={
          <h2 className="m-0 text-xl font-semibold">
            Embeddable Question Feedback Usage
          </h2>
        }
        classNames={{ body: 'p-3 md:p-6' }}
      >
        <p className="text-gray-600">
          These charts summarize all usage of embeddable questions. These do not
          include any data from the autograder (
          <Link
            className="underline"
            href={`/course/${courseId}/settings/lms_integrations?tab=autograder`}
          >
            view an autograder report
          </Link>
          ).
        </p>
        {data && (
          <p className="mt-2 text-sm text-gray-500">
            {data.totalUsage} feedback{' '}
            {data.totalUsage === 1 ? 'submission' : 'submissions'} from{' '}
            {data.studentsWithUsage}{' '}
            {data.studentsWithUsage === 1 ? 'student' : 'students'} across{' '}
            {usedQuestionCount}{' '}
            {usedQuestionCount === 1 ? 'question' : 'questions'}.
          </p>
        )}
        {data && data.questions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-1 text-sm">
            <span className="text-gray-500">Jump to:</span>
            <ul>
              {data.questions.map((question) => (
                <li key={question.questionId}>
                  <a
                    className="underline"
                    href={`#embeddable-question-${question.questionId}`}
                  >
                    {question.title || `Question ${question.questionId}`}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {error && (
        <Alert
          type="error"
          showIcon
          message="Failed to load embeddable question usage"
          description={getErrorMessage(error)}
        />
      )}

      {isLoading && !data ? (
        <div className="flex justify-center p-8">
          <Spin />
        </div>
      ) : data && data.questions.length > 0 ? (
        data.questions.map((question) => (
          <QuestionUsageCard
            key={question.questionId}
            courseId={courseId}
            question={question}
            excludeAfterFullMarks={excludeAfterFullMarks}
            onExcludeAfterFullMarksChange={updateExcludeAfterFullMarks}
            isUpdating={isUpdating}
          />
        ))
      ) : (
        <Card>
          <Empty description="No embeddable questions have been created yet." />
        </Card>
      )}
    </div>
  )
}
