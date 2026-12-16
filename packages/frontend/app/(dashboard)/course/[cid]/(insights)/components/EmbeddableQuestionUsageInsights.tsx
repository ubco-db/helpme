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
import { usePathname, useRouter } from 'next/navigation'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
import EmbeddableUsageExportButton from './EmbeddableUsageExportButton'

const usageConfig = {
  students: { label: 'Students', color: '#2563eb' },
} satisfies ChartConfig

const attemptConfig = {
  averageScore: { label: 'Average grade', color: '#16a34a' },
  students: { label: 'Students', color: '#94a3b8' },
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
    <BarChart data={question.usageDistribution}>
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="uses"
        tickLine={false}
        axisLine={false}
        allowDecimals={false}
        minTickGap={24}
      />
      <YAxis
        allowDecimals={false}
        tickLine={false}
        axisLine={false}
        width={28}
      />
      <ChartTooltip
        cursor={false}
        content={<ChartTooltipContent />}
        labelFormatter={(label) =>
          `${label} ${Number(label) === 1 ? 'use' : 'uses'}`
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
      <ComposedChart data={question.averageScoreByAttempt}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="attempt"
          tickLine={false}
          axisLine={false}
          minTickGap={28}
          tickFormatter={(value) => `Attempt ${value}`}
        />
        <YAxis
          yAxisId="grade"
          domain={[0, maxScore]}
          tickLine={false}
          axisLine={false}
          width={32}
        />
        <YAxis
          yAxisId="students"
          orientation="right"
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={32}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        {/* Participation is easy to lose in a grade-only line chart: far fewer
            students reach later attempts, which changes how much the later
            averages should be trusted. */}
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

  return (
    <ChartContainer config={improvementConfig} className="h-64 w-full">
      <BarChart data={data}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="delta"
          tickLine={false}
          axisLine={false}
          minTickGap={16}
          tickFormatter={(value) => formatDelta(Number(value))}
        />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={28}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent />}
          labelFormatter={(label) => `${formatDelta(Number(label))} points`}
        />
        <Bar
          dataKey="students"
          fill="var(--color-students)"
          radius={[4, 4, 0, 0]}
          maxBarSize={64}
        >
          {data.map((entry) => (
            <Cell key={entry.delta} fill={entry.fill} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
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
                    {similar} similar {similar === 1 ? 'reason' : 'reasons'}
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
}: {
  courseId: number
  question: EmbeddableQuestionUsageInsight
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
      title={question.title || `Question ${question.questionId}`}
      className="scroll-mt-4"
      classNames={{ body: 'p-3 md:p-6' }}
    >
      <p className="mb-4 text-gray-600">{question.questionText}</p>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Statistic title="Submissions" value={question.totalUses} />
        <Statistic title="Students" value={question.uniqueStudents} />
        <Statistic
          title="Average grade"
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
          with multiple attempts.
        </p>
      )}

      {question.totalUses === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No students have used this question yet."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <div className="mb-1 font-medium">
              How many times each student used this question
            </div>
            <p className="mb-2 text-sm text-gray-500">
              The x-axis is the number of feedback submissions per student and
              the y-axis is the number of students.
            </p>
            <UsageDistributionChart question={question} />
          </div>

          <div>
            <div className="mb-1 font-medium">
              Average provisional grade by attempt
            </div>
            <p className="mb-2 text-sm text-gray-500">
              Only students with at least that many attempts contribute to each
              point. The bars show how many students reached that attempt (often
              far fewer reach later attempts), while the line shows the average
              grade. The checkbox above excludes students who used the question
              only once.
            </p>
            {question.averageScoreByAttempt.length > 0 ? (
              <AverageScoreByAttemptChart question={question} />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No students used this question more than once."
              />
            )}
          </div>

          <div>
            <div className="mb-1 font-medium">First-to-last grade change</div>
            <p className="mb-2 text-sm text-gray-500">
              Each student with at least two attempts contributes once, using
              their last provisional grade minus their first. Bars show how many
              students had each change; larger gains are darker green and a
              decrease is red.
            </p>
            {hasImprovement ? (
              <ImprovementDistributionChart question={question} />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No students used this question more than once."
              />
            )}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium">Feedback use over time</div>
                <p className="text-sm text-gray-500">
                  The shaded area is submissions and the dashed line is distinct
                  students. Times use the course&apos;s timezone.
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
            <div className="mb-1 font-medium">
              Similar reasons (AI grouping)
            </div>
            <p className="mb-2 text-sm text-gray-500">
              Groups reasons by meaning so paraphrases count together. This is
              generated automatically; the first visit can take 5-30 seconds
              while embeddings are prepared, and later visits are fast.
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
  const router = useRouter()
  const pathname = usePathname()
  const [excludeSingleUseStudents, setExcludeSingleUseStudents] = useState(true)
  const { data, error, isLoading } = useSWR<UsageInsights>(
    [
      'lti/embeddable-questions/usage',
      courseId,
      excludeSingleUseStudents,
    ] as const,
    async ([, id, exclude]: readonly [string, number, boolean]) =>
      await API.lti.embeddableQuestion.getUsageInsights(id, exclude),
  )

  const usedQuestionCount =
    data?.questions.filter((question) => question.totalUses > 0).length ?? 0

  // Reflect a shared URL on first load. Reading window in a lazy initializer
  // would make the server and client markup disagree, so do it after mount.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get(
      'excludeSingleUseStudents',
    )
    if (value != undefined) {
      setExcludeSingleUseStudents(value !== 'false')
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
        title="Embeddable Question Feedback Usage"
        classNames={{ body: 'p-3 md:p-6' }}
        extra={<EmbeddableUsageExportButton courseId={courseId} />}
      >
        <p className="text-gray-600">
          These charts summarize every provisional feedback submission students
          made through embeddable questions. They do not depend on an autograder
          run. For the grade comparison and the number of students who never
          used a question, see the autograder report.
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
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-gray-500">Jump to:</span>
            {data.questions.map((question) => (
              <a
                key={question.questionId}
                className="underline"
                href={`#embeddable-question-${question.questionId}`}
              >
                {question.title || `Question ${question.questionId}`}
              </a>
            ))}
          </div>
        )}
        <div className="mt-3">
          <Checkbox
            checked={excludeSingleUseStudents}
            onChange={(event) => {
              const next = event.target.checked
              setExcludeSingleUseStudents(next)
              const params = new URLSearchParams(window.location.search)
              params.set('excludeSingleUseStudents', String(next))
              router.replace(
                `${pathname}?${params.toString()}${window.location.hash}`,
                { scroll: false },
              )
            }}
          >
            Exclude students who only used a question once (affects the
            average-grade-by-attempt charts)
          </Checkbox>
        </div>
      </Card>

      {error && (
        <Alert
          type="error"
          showIcon
          message="Failed to load embeddable question usage"
          description={getErrorMessage(error)}
        />
      )}

      {isLoading ? (
        <div className="flex justify-center p-8">
          <Spin />
        </div>
      ) : data && data.questions.length > 0 ? (
        data.questions.map((question) => (
          <QuestionUsageCard
            key={question.questionId}
            courseId={courseId}
            question={question}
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
