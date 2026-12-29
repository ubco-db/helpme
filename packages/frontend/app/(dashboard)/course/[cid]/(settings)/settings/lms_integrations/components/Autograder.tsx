'use client'

import { useEffect, useMemo, useState, type ReactElement } from 'react'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Collapse,
  Empty,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Spin,
  Statistic,
  Tag,
  Tooltip,
  message,
} from 'antd'
import {
  CheckCircleOutlined,
  DownloadOutlined,
  ExportOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons'
import csvDownload from 'json-to-csv-export'
import useSWR from 'swr'
import useSWRImmutable from 'swr/immutable'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  AutograderRunStatus,
  type AutograderErrorRecord,
  type AutograderFlagRecord,
} from '@koh/common'
import { API } from '@/app/api'
import { getErrorMessage } from '@/app/utils/generalUtils'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/app/components/ui/chart'
import { CartesianGrid, Scatter, ScatterChart, XAxis, YAxis } from 'recharts'

const POLL_INTERVAL_MS = 2000

const feedbackOutcomeConfig = {
  scorePercent: { label: 'Autograder score (%)', color: '#2563eb' },
} satisfies ChartConfig

function manualPostingMessage(lmsPlatform: string) {
  return (
    <>
      <p>
        <Link
          href="https://community.instructure.com/en/kb/articles/660845-how-do-i-select-a-grade-posting-policy-for-an-assignment-in-the-gradebook"
          target="_blank"
          rel="noopener noreferrer"
        >
          Set this assignment&apos;s Grade Posting Policy to &quot;Manual&quot;
        </Link>{' '}
        before running the autograder. In {lmsPlatform}, open Grades, find the
        assignment column, open its three-dot menu, choose Grade Posting Policy,
        set it to Manually, and save.
      </p>
      <p>
        Manual posting is required because HelpMe writes AI grades into
        SpeedGrader before you review them. With automatic posting, students
        could see the AI grade and receive notifications before you have checked
        it. HelpMe never posts or releases grades itself.
      </p>
    </>
  )
}

export default function AutograderPage({
  courseId,
  lmsPlatform,
}: {
  courseId: number
  lmsPlatform: string
}): ReactElement {
  const pathname = usePathname()
  const [selectedQuizId, setSelectedQuizId] = useState<number>()
  const [selectedRunId, setSelectedRunId] = useState<number>()
  const [starting, setStarting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [startedRunId, setStartedRunId] = useState<number>()
  const [regradeSubmissions, setRegradeSubmissions] = useState(false)
  const [includePostedGrades, setIncludePostedGrades] = useState(false)
  const [writeToCanvas, setWriteToCanvas] = useState(true)
  const [previewing, setPreviewing] = useState(false)
  const [exportingGrades, setExportingGrades] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [lastReportAt, setLastReportAt] = useState<number>()

  // The quiz list is expensive (it reads Canvas questions and resource links),
  // so it is fetched once. The runs and report are polled while work is active.
  const quizzesRequest = useSWRImmutable(`autograder/quizzes/${courseId}`, () =>
    API.lti.autograder.getQuizzes(courseId),
  )
  const runsRequest = useSWR(
    `autograder/runs/${courseId}`,
    () => API.lti.autograder.getRuns(courseId),
    {
      revalidateOnFocus: false,
      refreshInterval: (runs) =>
        runs?.some((run) => run.status === AutograderRunStatus.Running)
          ? POLL_INTERVAL_MS
          : 0,
    },
  )

  const quizzes = quizzesRequest.data ?? []
  const mutateRuns = runsRequest.mutate
  const runs = useMemo(() => runsRequest.data ?? [], [runsRequest.data])
  const selectedQuiz = quizzes.find(
    (quiz) => quiz.canvasQuizId === selectedQuizId,
  )
  const quizRuns = useMemo(
    () => runs.filter((run) => run.canvasQuizId === selectedQuizId),
    [runs, selectedQuizId],
  )
  const latestRun = quizRuns[0]
  // Trust an explicitly selected run even before the polled run list contains
  // it. Previously the list had to catch up first, which left the report request
  // without a key right after starting a run.
  const activeRunId = selectedRunId ?? latestRun?.id

  const reportRequest = useSWR(
    activeRunId
      ? (['autograder/report', courseId, activeRunId] as const)
      : null,
    ([, courseId, runId]) => API.lti.autograder.getReport(courseId, runId),
    {
      revalidateOnFocus: false,
      refreshInterval: (report) =>
        report?.run.status === AutograderRunStatus.Running
          ? POLL_INTERVAL_MS
          : 0,
      // SWR deep-compares data by default, so an effect keyed on the report
      // object would not re-run when a poll returns identical data. onSuccess
      // fires for every successful revalidation, which keeps the countdown
      // accurate even between attempts. Update `now` too so the first report
      // after mount cannot produce a stale, oversized countdown.
      onSuccess: () => {
        const at = Date.now()
        setLastReportAt(at)
        setNow(at)
      },
    },
  )
  const report =
    reportRequest.data?.run.id === activeRunId ? reportRequest.data : undefined
  const run = report?.run
  const runWritesToCanvas = run?.writeToCanvas ?? true
  const reportRunning = run?.status === AutograderRunStatus.Running
  const isFailed = run?.status === AutograderRunStatus.Failed
  const isCancelled = run?.status === AutograderRunStatus.Cancelled
  const questionCount = selectedQuiz?.essayQuestions.length ?? 0

  // The list and the report are polled independently. If the list still says a
  // run is Running but the report for that same run has already finished, trust
  // the report. Otherwise the UI shows a stale "Resume grading" button and
  // clicking it starts a second run because the server no longer has an active
  // run to resume.
  const listedActiveRun = quizRuns.find(
    (item) => item.status === AutograderRunStatus.Running,
  )
  const activeRun =
    listedActiveRun && report?.run.id === listedActiveRun.id && !reportRunning
      ? undefined
      : listedActiveRun
  // A run is active if either source knows about it. `startedRunId` records the
  // run started or resumed from this page mount, so its own progress does not
  // look like a stale run discovered on page load.
  const serverActiveRunId =
    activeRun?.id ?? (reportRunning ? run?.id : undefined)
  const serverRunActive = serverActiveRunId !== undefined
  const isOwnActiveRun = serverRunActive && serverActiveRunId === startedRunId
  const isStaleActiveRun = serverRunActive && !isOwnActiveRun

  useEffect(() => {
    if (!reportRunning) {
      return
    }
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [reportRunning])

  // When the selected report finishes, refresh the run list so the Start/Resume
  // label and the stale-run notice match the report without waiting for the
  // next list poll. Depend on primitives so polling updates do not re-run this.
  const reportRunId = report?.run.id
  const reportFinished = reportRunId !== undefined && !reportRunning
  useEffect(() => {
    if (reportFinished) {
      void mutateRuns()
    }
  }, [reportRunId, reportFinished, mutateRuns])

  const manualPostingReason =
    selectedQuiz && writeToCanvas && !selectedQuiz.postManually
      ? manualPostingMessage(lmsPlatform)
      : null
  const blockingReason = !selectedQuiz
    ? null
    : (selectedQuiz.blockingReason ??
      manualPostingReason ??
      (questionCount === 0
        ? `This ${lmsPlatform} quiz has no essay questions.`
        : null))
  const quizReady =
    selectedQuiz != null &&
    (writeToCanvas ? selectedQuiz.postManually : true) &&
    selectedQuiz.assignmentId !== null &&
    selectedQuiz.speedGraderUrl !== null &&
    questionCount > 0 &&
    selectedQuiz.blockingReason == null
  const canStart =
    selectedQuiz != null && !isOwnActiveRun && (isStaleActiveRun || quizReady)

  // Clamp so a stale `now` can never show more than one poll interval.
  const nextUpdateIn =
    reportRunning && report
      ? Math.min(
          Math.ceil(POLL_INTERVAL_MS / 1000),
          Math.max(
            0,
            Math.ceil(((lastReportAt ?? now) + POLL_INTERVAL_MS - now) / 1000),
          ),
        )
      : null

  const start = async () => {
    if (!selectedQuiz) {
      return
    }
    setStarting(true)
    try {
      const started = await API.lti.autograder.startRun(courseId, {
        canvasQuizId: selectedQuiz.canvasQuizId,
        regradeSubmissions,
        includePostedGrades: includePostedGrades && regradeSubmissions,
        writeToCanvas,
        // A stale run is resumed explicitly so the server rejects it if it
        // finished instead of silently creating a second run.
        ...(isStaleActiveRun && serverActiveRunId !== undefined
          ? { resumeRunId: serverActiveRunId }
          : {}),
      })
      setStartedRunId(started.id)
      setSelectedRunId(started.id)
      message.success(
        started.resumed
          ? 'Resumed the grading run that was already in progress.'
          : started.writeToCanvas
            ? 'Grading started. HelpMe is prefilling SpeedGrader.'
            : 'Grading started. Download the grades CSV when it finishes.',
      )
      // Keep the button busy until the run list reflects the new run; otherwise
      // it can flicker back to an enabled "Start grading" for a moment.
      await runsRequest.mutate()
    } catch (error) {
      message.error(`Failed to start grading: ${getErrorMessage(error)}`)
      // The run may have finished between the list poll and this click.
      void runsRequest.mutate()
      void reportRequest.mutate()
    } finally {
      setStarting(false)
    }
  }

  const previewAndStart = async () => {
    if (!selectedQuiz) return
    // A stale run already has frozen options; resuming does not need a preview.
    if (isStaleActiveRun) {
      await start()
      return
    }
    setPreviewing(true)
    try {
      const preview = await API.lti.autograder.getPreview(courseId, {
        canvasQuizId: selectedQuiz.canvasQuizId,
        regradeSubmissions,
        includePostedGrades: includePostedGrades && regradeSubmissions,
        writeToCanvas,
      })
      const gradeWord = preview.gradesToWrite === 1 ? 'grade' : 'grades'
      const commentWord = preview.gradesToWrite === 1 ? 'comment' : 'comments'
      // Missing answers or model timeouts can produce fewer final grades than
      // the preview counted, so say "up to".
      const destination = writeToCanvas
        ? `Write up to ${preview.gradesToWrite} ${gradeWord} and ${preview.gradesToWrite} ${commentWord} to ${lmsPlatform} SpeedGrader.`
        : `Grade up to ${preview.gradesToWrite} response${
            preview.gradesToWrite === 1 ? '' : 's'
          } and produce a downloadable CSV. ${lmsPlatform} will not be modified.`
      const existingTotal = preview.existingGrades + preview.existingComments
      const overwrite = !writeToCanvas
        ? null
        : regradeSubmissions
          ? `This overwrites ${preview.existingGrades} existing ${
              preview.existingGrades === 1 ? 'grade' : 'grades'
            } and ${preview.existingComments} existing ${
              preview.existingComments === 1 ? 'comment' : 'comments'
            } across these attempts.`
          : `Questions with an existing grade or comment (${existingTotal}) will be skipped. Enable "Regrade submissions" to replace them.`

      Modal.confirm({
        title: `Start grading ${preview.quizTitle}?`,
        width: 560,
        content: (
          <div className="flex flex-col gap-2">
            <p>{destination}</p>
            {overwrite && <p>{overwrite}</p>}
            <p className="text-gray-600">
              {preview.attempts}{' '}
              {preview.attempts === 1 ? 'attempt' : 'attempts'} from{' '}
              {preview.students}{' '}
              {preview.students === 1 ? 'student' : 'students'} ·{' '}
              {preview.questionsPerAttempt} HelpMe{' '}
              {preview.questionsPerAttempt === 1 ? 'question' : 'questions'} per
              attempt.
            </p>
            {preview.unreadableAttempts > 0 && (
              <p className="text-amber-700">
                {preview.unreadableAttempts}{' '}
                {preview.unreadableAttempts === 1
                  ? 'attempt has'
                  : 'attempts have'}{' '}
                no readable answers and will be reported as an error.
              </p>
            )}
            {preview.gradesToWrite === 0 && (
              <p className="text-amber-700">
                Nothing would be graded with the current options.
              </p>
            )}
            {writeToCanvas && (
              <p>
                <b>
                  Prefilling grades and comments on {lmsPlatform} SpeedGrader
                  cannot be easily reversed. Continue?
                </b>
              </p>
            )}
          </div>
        ),
        okText: writeToCanvas ? 'Start Grading' : 'Start CSV Grading',
        okButtonProps: { danger: writeToCanvas },
        onOk: () => start(),
      })
    } catch (error) {
      message.error(`Could not preview grading: ${getErrorMessage(error)}`)
    } finally {
      setPreviewing(false)
    }
  }

  const exportGrades = async () => {
    if (!run) return
    setExportingGrades(true)
    try {
      const rows = await API.lti.autograder.getGrades(courseId, run.id)
      if (rows.length === 0) {
        message.info('This run has no graded questions to export.')
        return
      }
      const headers = [
        'Student',
        'Email',
        'Canvas User ID',
        'Quiz Submission ID',
        'Attempt',
        'Latest Attempt',
        'Question Position',
        'Canvas Question ID',
        'HelpMe Question ID',
        'Score',
        'Max Score',
        'Comment',
        'Student Answer',
        'Human Review Reason',
      ]
      const data = rows.map((row) => ({
        Student: row.studentName ?? '',
        Email: row.studentEmail ?? '',
        'Canvas User ID': row.canvasUserId,
        'Quiz Submission ID': row.quizSubmissionId,
        Attempt: row.attemptNumber,
        'Latest Attempt': row.isLatestAttempt ? 'Yes' : 'No',
        'Question Position': row.position,
        'Canvas Question ID': row.canvasQuestionId,
        'HelpMe Question ID': row.embeddableQuestionId,
        Score: row.score,
        'Max Score': row.maxScore,
        Comment: row.comment,
        'Student Answer': row.answer ?? '',
        'Human Review Reason': row.humanReviewReason ?? '',
      }))
      csvDownload({
        data,
        filename: `autograder-run-${run.id}-grades.csv`,
        delimiter: ',',
        headers,
      })
      message.success(
        `Exported ${rows.length} graded ${
          rows.length === 1 ? 'question' : 'questions'
        }.`,
      )
    } catch (error) {
      message.error(`Failed to export grades: ${getErrorMessage(error)}`)
    } finally {
      setExportingGrades(false)
    }
  }

  const cancel = async () => {
    if (serverActiveRunId === undefined) {
      return
    }
    setCancelling(true)
    try {
      const cancelled = await API.lti.autograder.cancelRun(
        courseId,
        serverActiveRunId,
      )
      const counts = cancelled.counts
      message.success(
        `Stopped the grading run. ${counts.written} ${
          counts.written === 1 ? 'response was' : 'responses were'
        } ${cancelled.writeToCanvas ? 'prefilled' : 'exported'} and ${
          counts.pending
        } ${counts.pending === 1 ? 'question was' : 'questions were'} not graded.`,
      )
      setStartedRunId(undefined)
      void runsRequest.mutate()
      void reportRequest.mutate()
    } catch (error) {
      message.error(`Failed to cancel grading: ${getErrorMessage(error)}`)
    } finally {
      setCancelling(false)
    }
  }

  const counts = run?.counts
  const hasErrors = isFailed || (counts?.errors ?? 0) > 0
  const flags = report?.flags ?? []
  const flagsByReason = useMemo(() => {
    const groups = new Map<string, AutograderFlagRecord[]>()
    for (const flag of report?.flags ?? []) {
      const reason = flag.reason.trim()
      const group = groups.get(reason) ?? []
      group.push(flag)
      groups.set(reason, group)
    }
    return [...groups.entries()].sort(
      (left, right) =>
        right[1].length - left[1].length || left[0].localeCompare(right[0]),
    )
  }, [report?.flags])
  const errorsByReason = useMemo(() => {
    const groups = new Map<string, AutograderErrorRecord[]>()
    for (const record of report?.errors ?? []) {
      const reason =
        record.error?.trim() || 'This question could not be graded.'
      const group = groups.get(reason) ?? []
      group.push(record)
      groups.set(reason, group)
    }
    return [...groups.entries()].sort(
      (left, right) =>
        right[1].length - left[1].length || left[0].localeCompare(right[0]),
    )
  }, [report?.errors])
  const feedbackMismatches = report?.feedbackComparisons ?? []
  const feedbackOutcomePoints = report?.feedbackOutcomePoints ?? []
  const feedbackOutcomeComparison = report?.feedbackOutcomeComparison
  const feedbackCoverage = report?.feedbackCoverage
  const feedbackBeforeSubmissionPercent =
    feedbackCoverage && feedbackCoverage.studentsInRun > 0
      ? Math.round(
          (feedbackCoverage.studentsUsedFeedbackBeforeSubmission /
            feedbackCoverage.studentsInRun) *
            100,
        )
      : 0
  const reviewKeys = new Set<string>()
  const reviewStudents = new Map<string, number>()
  const addReviewItem = (
    name: string | null,
    fallback: string,
    key: string,
  ) => {
    if (reviewKeys.has(key)) {
      return
    }
    reviewKeys.add(key)
    const label = name?.trim() || fallback
    reviewStudents.set(label, (reviewStudents.get(label) ?? 0) + 1)
  }
  for (const flag of flags) {
    addReviewItem(
      flag.studentName,
      `Submission ${flag.quizSubmissionId}`,
      `${flag.quizSubmissionId}:${flag.attemptNumber}:${flag.position}`,
    )
  }
  for (const error of report?.errors ?? []) {
    addReviewItem(
      error.studentName,
      `Submission ${error.quizSubmissionId}`,
      `${error.quizSubmissionId}:${error.attemptNumber}:${
        error.position ?? 'attempt'
      }`,
    )
  }
  for (const mismatch of feedbackMismatches) {
    addReviewItem(
      mismatch.studentName,
      `Submission ${mismatch.quizSubmissionId}`,
      `${mismatch.quizSubmissionId}:${mismatch.attemptNumber}:${mismatch.position}`,
    )
  }
  const reviewTotal = reviewKeys.size
  const reviewStudentList = [...reviewStudents.entries()].sort(
    (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
  )

  const total = counts?.questions ?? 0
  // Errors and skips are terminal states too; otherwise a finished run with
  // errors looks stuck at less than 100%.
  const done =
    (counts?.written ?? 0) + (counts?.skipped ?? 0) + (counts?.errors ?? 0)
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0
  const loadError = quizzesRequest.error ?? runsRequest.error

  return (
    <Card
      title={<h2 className="m-0 text-lg font-semibold">Autograder</h2>}
      className="min-w-0"
      classNames={{ body: 'p-3 md:p-6' }}
    >
      <p className="mb-2 text-gray-600">
        HelpMe grades the essay questions that contain a HelpMe embeddable
        question and prefills the scores and comments into {lmsPlatform}{' '}
        SpeedGrader. You can also grade without modifying {lmsPlatform} and
        download the results as a CSV.
      </p>
      <ol className="mb-4 list-inside list-decimal text-gray-600">
        <li>Select a published Classic {lmsPlatform} quiz.</li>
        <li>
          HelpMe detects its{' '}
          <Link
            className="underline"
            href={`${pathname}?tab=embeddable_questions`}
          >
            Embeddable Questions
          </Link>{' '}
          and uses the same grading prompts you provided to prefill the
          SpeedGrader.
        </li>
        <li>You review and post grades in {lmsPlatform}.</li>
        <li>
          Make sure to review all submission comments to check for any "HUMAN
          REVIEW REQUIRED" comments (delete them afterwards).
        </li>
      </ol>
      <Alert
        className="mb-4"
        type="warning"
        showIcon
        message="Do not edit the quiz or post grades while the autograder is running."
      />
      {loadError && (
        <Alert
          className="mb-4"
          type="error"
          showIcon
          message={`Failed to load ${lmsPlatform} quizzes`}
          description={getErrorMessage(loadError)}
          action={
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                void quizzesRequest.mutate()
                void runsRequest.mutate()
              }}
            >
              Retry
            </Button>
          }
        />
      )}

      {reportRequest.error && (
        <Alert
          className="mb-4"
          type="error"
          showIcon
          message="Could not refresh grading progress"
          description={`The run may still be processing. Retry to see its current status before posting grades. ${getErrorMessage(reportRequest.error)}`}
          action={
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                void reportRequest.mutate()
              }}
            >
              Retry
            </Button>
          }
        />
      )}

      <label className="mb-2 block font-medium" htmlFor="autograder-quiz">
        {lmsPlatform} quiz
      </label>
      <Select
        id="autograder-quiz"
        className="mb-4 w-full md:max-w-xl"
        placeholder={`Select a Classic ${lmsPlatform} quiz`}
        value={selectedQuizId}
        onChange={(quizId) => {
          setSelectedQuizId(quizId)
          setSelectedRunId(undefined)
        }}
        loading={quizzesRequest.isLoading}
        showSearch
        notFoundContent={
          quizzesRequest.isLoading ? (
            <div className="flex justify-center p-3">
              <Spin size="small" />
            </div>
          ) : (
            <Empty description="No quizzes found. They might not be published?" />
          )
        }
        optionFilterProp="label"
        options={quizzes.map((quiz) => ({
          value: quiz.canvasQuizId,
          label: `${quiz.title} (${quiz.essayQuestions.length} essay ${
            quiz.essayQuestions.length === 1 ? 'question' : 'questions'
          })${quiz.blockingReason ? ' — not ready' : ''}`,
        }))}
      />

      {selectedQuiz && (
        <>
          {blockingReason ? (
            <Alert
              className="mb-4"
              type="error"
              showIcon
              message="This quiz is not ready"
              description={blockingReason}
            />
          ) : (
            <Alert
              className="mb-4"
              type="success"
              showIcon
              message={`${selectedQuiz.detectedQuestions} of ${questionCount} HelpMe questions detected from ${lmsPlatform}.`}
            />
          )}

          {isStaleActiveRun && (
            <Alert
              className="mb-4"
              type="info"
              showIcon
              message="A grading run is in progress for this quiz"
              description="It was not started from this page, so it may have been interrupted. Resume it to continue grading, or cancel it to stop. Its grading options were frozen when it started."
            />
          )}

          <div className="mb-4 rounded border border-gray-200 p-3">
            <h3 className="mb-1 text-base font-medium">Grading options</h3>
            <Checkbox
              checked={writeToCanvas}
              disabled={serverRunActive}
              onChange={(event) => setWriteToCanvas(event.target.checked)}
            >
              Write grades and comments to {lmsPlatform} SpeedGrader
            </Checkbox>
            <p className="ml-6 mt-1 text-sm text-gray-500">
              Uncheck to grade without modifying anything on {lmsPlatform},
              allowing you to do a dry run and download the resulting CSV file.
            </p>
            <Checkbox
              className="mt-2"
              checked={regradeSubmissions}
              disabled={serverRunActive}
              onChange={(event) => {
                setRegradeSubmissions(event.target.checked)
                if (!event.target.checked) {
                  setIncludePostedGrades(false)
                }
              }}
            >
              Regrade submissions
            </Checkbox>
            <p className="ml-6 mt-1 text-sm text-gray-500">
              Grade questions that already have a {lmsPlatform} score or
              comment.
              {writeToCanvas && (
                <>
                  {' '}
                  <b>
                    <i>All</i> existing scores/comments are overwritten in{' '}
                    {lmsPlatform}.
                  </b>
                </>
              )}
            </p>
            <Checkbox
              className="mt-2"
              checked={includePostedGrades}
              disabled={!regradeSubmissions || serverRunActive}
              onChange={(event) => setIncludePostedGrades(event.target.checked)}
            >
              Include submissions with posted grades
            </Checkbox>
            <p className="ml-6 mt-1 text-sm text-gray-500">
              Also regrade attempts whose grades were already posted.
              {writeToCanvas &&
                ` ${lmsPlatform} may send grade-change notifications to students.`}
            </p>
          </div>

          <Space wrap>
            <Tooltip
              title={
                isOwnActiveRun
                  ? 'A grading run is already in progress.'
                  : canStart
                    ? undefined
                    : 'Resolve the quiz readiness message before starting.'
              }
            >
              <Button
                type="primary"
                onClick={() => {
                  void previewAndStart()
                }}
                loading={starting || previewing}
                disabled={!canStart}
              >
                {isOwnActiveRun
                  ? 'Grading…'
                  : isStaleActiveRun
                    ? 'Resume grading'
                    : 'Start grading'}
              </Button>
            </Tooltip>
            {serverRunActive && (
              <Popconfirm
                title="Stop this grading run?"
                description={
                  run?.writeToCanvas === false
                    ? 'Grades already produced stay in the CSV export. The remaining submissions will not be graded.'
                    : 'Responses already prefilled stay in SpeedGrader. The remaining submissions will not be graded.'
                }
                okText="Stop grading"
                cancelText="Keep grading"
                okButtonProps={{ danger: true }}
                onConfirm={() => {
                  void cancel()
                }}
              >
                <Button danger icon={<StopOutlined />} loading={cancelling}>
                  Cancel run
                </Button>
              </Popconfirm>
            )}
            {selectedQuiz.speedGraderUrl ? (
              <Button
                icon={<ExportOutlined />}
                href={selectedQuiz.speedGraderUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open SpeedGrader
              </Button>
            ) : (
              <Button icon={<ExportOutlined />} disabled>
                Open SpeedGrader
              </Button>
            )}
          </Space>
        </>
      )}

      {selectedQuiz && quizRuns.length > 0 && (
        <Select
          className="mt-4 w-full md:max-w-xl"
          aria-label="Grading run report"
          value={activeRunId}
          onChange={(runId) => setSelectedRunId(runId)}
          options={quizRuns.map((item) => ({
            value: item.id,
            label: `Run ${item.id} · ${new Date(item.createdAt).toLocaleString()}${
              item.regradeSubmissions ? ' · regrade' : ''
            }${item.writeToCanvas ? '' : ' · CSV only'}`,
          }))}
        />
      )}

      {run && (
        <div className="mt-6 border-t pt-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Tag
              color={
                reportRunning
                  ? 'processing'
                  : isCancelled
                    ? 'red'
                    : isFailed
                      ? 'error'
                      : hasErrors
                        ? 'error'
                        : flags.length
                          ? 'warning'
                          : 'success'
              }
            >
              {reportRunning
                ? runWritesToCanvas
                  ? 'Prefilling SpeedGrader'
                  : 'Grading for CSV export'
                : isCancelled
                  ? 'Cancelled'
                  : isFailed
                    ? runWritesToCanvas
                      ? 'Prefill failed'
                      : 'Grading failed'
                    : hasErrors
                      ? runWritesToCanvas
                        ? 'Prefill finished with errors'
                        : 'Grading finished with errors'
                      : flags.length
                        ? runWritesToCanvas
                          ? 'Prefill finished; review required'
                          : 'Grading finished; review required'
                        : runWritesToCanvas
                          ? 'Prefill complete'
                          : 'Grading complete; download CSV'}
            </Tag>
            <span className="text-gray-500" role="status" aria-live="polite">
              {counts
                ? `${counts.attempts} attempts · ${counts.written} ${
                    runWritesToCanvas
                      ? 'responses prefilled'
                      : 'grades exported'
                  } · ${counts.pending} pending · ${counts.skipped} skipped · ${counts.flagged} flagged · ${counts.errors} errors`
                : 'Loading progress…'}
            </span>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              loading={exportingGrades}
              onClick={() => {
                void exportGrades()
              }}
            >
              Download CSV
            </Button>
            {/* Removed the Canvas gradebook CSV export: Canvas only accepts an
                overall assignment score from it, not per-question grades or
                comments. Running the autograder covers entering grades better,
                and comparing against existing grades is better served by the
                detailed CSV, which keeps question-level data. */}
            {reportRunning && (
              <span className="text-gray-500" role="status" aria-live="polite">
                {nextUpdateIn && nextUpdateIn > 0
                  ? `Next update in ${nextUpdateIn}s`
                  : 'Updating…'}
              </span>
            )}
          </div>
          <Progress
            percent={percent}
            status={
              hasErrors ? 'exception' : reportRunning ? 'active' : 'success'
            }
            aria-label={
              runWritesToCanvas
                ? 'SpeedGrader prefill progress'
                : 'CSV grading progress'
            }
          />
          {!run.writeToCanvas && (
            <p className="mt-2 text-sm text-gray-500">
              This run did not modify {lmsPlatform}. Download the grades CSV to
              review or apply the scores and comments.
            </p>
          )}
          {run.regradeSubmissions && (
            <p className="mt-2 text-sm text-gray-500">
              This run regrades existing scores and comments
              {run.includePostedGrades
                ? ', including submissions whose grades were already posted.'
                : '.'}
            </p>
          )}
          {run.error && (
            <Alert
              className="mt-4"
              type="error"
              showIcon
              message={runWritesToCanvas ? 'Prefill failed' : 'Grading failed'}
              description={run.error}
            />
          )}
          {report.errors.length > 0 && (
            <Alert
              className="mt-4"
              type="error"
              showIcon
              message={
                runWritesToCanvas
                  ? 'Some items need attention before you post grades'
                  : 'Some items need attention before you use these grades'
              }
              description={
                <div className="flex flex-col gap-3">
                  <p>
                    Resolve each error below.
                    {runWritesToCanvas &&
                      ' For an unknown write outcome, check SpeedGrader before starting another run; the write may already have succeeded.'}
                  </p>
                  {errorsByReason.map(([reason, records]) => (
                    <div key={reason}>
                      <div className="font-medium">{reason}</div>
                      <ul className="mt-1 list-disc pl-5">
                        {records.map((record) => (
                          <li
                            key={`${record.quizSubmissionId}-${record.attemptNumber}-${record.source}-${record.canvasQuestionId ?? ''}`}
                          >
                            <b>
                              {record.studentName?.trim()
                                ? `${record.studentName.trim()} — `
                                : ''}
                              Submission {record.quizSubmissionId}, attempt{' '}
                              {record.attemptNumber}
                              {record.source === 'question'
                                ? `, question ${record.position}`
                                : ''}
                            </b>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              }
            />
          )}
          {!reportRunning && report && (
            <>
              <Alert
                className="mt-4"
                type={reviewTotal > 0 ? 'warning' : 'success'}
                showIcon
                icon={reviewTotal === 0 ? <CheckCircleOutlined /> : undefined}
                message={
                  reviewTotal > 0
                    ? `${reviewTotal} ${
                        reviewTotal === 1 ? 'question needs' : 'questions need'
                      } human review`
                    : 'No questions need human review'
                }
                description={
                  reviewTotal > 0 ? (
                    <div>
                      <p>
                        These questions were either flagged by the model, have
                        an autograder grade that differs from the
                        embeddable-question feedback grade, or could not be
                        graded.
                      </p>
                      <ul className="max-h-48 list-disc overflow-y-auto pl-5">
                        {reviewStudentList.map(([name, count]) => (
                          <li key={name}>
                            {name}
                            {count > 1 ? ` (${count} questions)` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : undefined
                }
              />

              {feedbackCoverage &&
                (feedbackCoverage.compared > 0 ? (
                  <Alert
                    className="mt-4"
                    type={
                      feedbackCoverage.mismatches > 0 ? 'warning' : 'success'
                    }
                    showIcon
                    icon={
                      feedbackCoverage.mismatches === 0 ? (
                        <CheckCircleOutlined />
                      ) : undefined
                    }
                    message={
                      feedbackCoverage.mismatches === 0
                        ? `All ${feedbackCoverage.compared} embeddable-question feedback ${
                            feedbackCoverage.compared === 1 ? 'grade' : 'grades'
                          } match the autograder`
                        : `${feedbackCoverage.mismatches} of ${feedbackCoverage.compared} embeddable-question feedback grades differ from the autograder`
                    }
                    description={
                      <div>
                        <p>
                          {feedbackCoverage.matches} matched ·{' '}
                          {feedbackCoverage.mismatches} mismatched ·{' '}
                          {feedbackCoverage.missingFeedback} without feedback ·{' '}
                          {feedbackCoverage.unmatchedQuestions} with an
                          unmatched student account
                        </p>
                        <p>
                          {
                            feedbackCoverage.studentsUsedFeedbackBeforeSubmission
                          }{' '}
                          of {feedbackCoverage.studentsInRun} (
                          {feedbackBeforeSubmissionPercent}%) students used
                          feedback before submitting their {lmsPlatform}{' '}
                          attempt.{' '}
                          {feedbackCoverage.studentsWithoutFeedback > 0 &&
                            `${feedbackCoverage.studentsWithoutFeedback} ${
                              feedbackCoverage.studentsWithoutFeedback === 1
                                ? 'student has'
                                : 'students have'
                            } no feedback submissions or could not be matched to a HelpMe account.`}
                        </p>
                        <Button
                          className="mt-2"
                          size="small"
                          href={`/course/${courseId}/insights/embeddable_questions`}
                        >
                          View feedback usage insights
                        </Button>
                      </div>
                    }
                  />
                ) : (
                  <Alert
                    className="mt-4"
                    type="info"
                    showIcon
                    message="No embeddable-question feedback grades could be compared"
                    description={
                      <div>
                        <p>
                          {feedbackCoverage.missingFeedback} scored questions
                          had no feedback submission and{' '}
                          {feedbackCoverage.unmatchedQuestions} could not be
                          matched to a HelpMe account.
                        </p>
                        {feedbackCoverage.studentsInRun > 0 &&
                          feedbackCoverage.matchedStudents === 0 && (
                            <p>
                              This run did not capture {lmsPlatform} student
                              emails, so older runs must be started again before
                              feedback grades can be matched.
                            </p>
                          )}
                        <Button
                          className="mt-2"
                          size="small"
                          href={`/course/${courseId}/insights/embeddable_questions`}
                        >
                          View feedback usage insights
                        </Button>
                      </div>
                    }
                  />
                ))}

              {feedbackOutcomeComparison &&
                (feedbackOutcomeComparison.usedFeedback.students > 0 ||
                  feedbackOutcomeComparison.noFeedback.students > 0) && (
                  <div className="mt-4 rounded border border-gray-200 p-3">
                    <h3 className="mb-1 text-lg font-medium">
                      Feedback Users vs Non-Users
                    </h3>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded bg-green-50 p-3">
                        <Statistic
                          title="Used Feedback"
                          value={
                            feedbackOutcomeComparison.usedFeedback.students
                          }
                          suffix="Students"
                        />
                        <div className="mt-1 text-sm text-gray-600">
                          Average Score:{' '}
                          {feedbackOutcomeComparison.usedFeedback
                            .averageScorePercent == null
                            ? '—'
                            : `${Math.round(
                                feedbackOutcomeComparison.usedFeedback
                                  .averageScorePercent,
                              )}%`}
                        </div>
                      </div>
                      <div className="rounded bg-gray-50 p-3">
                        <Statistic
                          title="Did Not Use Feedback"
                          value={feedbackOutcomeComparison.noFeedback.students}
                          suffix="Students"
                        />
                        <div className="mt-1 text-sm text-gray-600">
                          Average Score:{' '}
                          {feedbackOutcomeComparison.noFeedback
                            .averageScorePercent == null
                            ? '—'
                            : `${Math.round(
                                feedbackOutcomeComparison.noFeedback
                                  .averageScorePercent,
                              )}%`}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              {feedbackOutcomePoints.length > 0 && (
                <div className="mt-4 rounded border border-gray-200 p-3">
                  <h3 className="mb-1 text-lg font-medium">
                    Feedback Uses vs Autograder Score
                  </h3>
                  <p className="mb-2 text-sm text-gray-500">
                    Each point is one student.
                  </p>
                  <ChartContainer
                    config={feedbackOutcomeConfig}
                    className="h-64 w-full"
                  >
                    <ScatterChart data={feedbackOutcomePoints}>
                      <CartesianGrid />
                      <XAxis
                        type="number"
                        dataKey="feedbackUses"
                        name="Feedback uses"
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        type="number"
                        dataKey="scorePercent"
                        name="Autograder score (%)"
                        domain={[0, 100]}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                        tickFormatter={(value) => `${value}%`}
                      />
                      <ChartTooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        content={
                          <ChartTooltipContent
                            labelFormatter={(_, payload) => {
                              const uses = payload?.[0]?.payload?.feedbackUses
                              return typeof uses === 'number'
                                ? `${uses} ${uses === 1 ? 'use' : 'uses'}`
                                : null
                            }}
                          />
                        }
                      />
                      <Scatter
                        dataKey="scorePercent"
                        fill="var(--color-scorePercent)"
                      />
                    </ScatterChart>
                  </ChartContainer>
                </div>
              )}

              {feedbackMismatches.length > 0 && (
                <Collapse
                  className="mt-4"
                  items={[
                    {
                      key: 'feedback-mismatches',
                      label: `${feedbackMismatches.length} feedback grade ${
                        feedbackMismatches.length === 1
                          ? 'mismatch'
                          : 'mismatches'
                      }`,
                      children: (
                        <div className="flex flex-col gap-3">
                          {feedbackMismatches.map((mismatch) => (
                            <div
                              key={`${mismatch.quizSubmissionId}-${mismatch.attemptNumber}-${mismatch.canvasQuestionId}`}
                              className="rounded border border-gray-200 p-3"
                            >
                              <div className="mb-2 flex flex-wrap items-center gap-2">
                                <b>
                                  {mismatch.studentName || 'Unnamed student'}
                                </b>
                                <Tag>
                                  Submission {mismatch.quizSubmissionId} ·
                                  attempt {mismatch.attemptNumber} · question{' '}
                                  {mismatch.position}
                                </Tag>
                                <Button
                                  size="small"
                                  type="link"
                                  href={`/course/${courseId}/insights/embeddable_questions#embeddable-question-${mismatch.embeddableQuestionId}`}
                                >
                                  View question usage
                                </Button>
                              </div>
                              <div className="grid gap-3 md:grid-cols-2">
                                <div className="rounded bg-blue-50 p-2">
                                  <div className="font-medium">
                                    Autograder: {mismatch.autograderScore}/
                                    {mismatch.autograderMaxScore}
                                  </div>
                                  <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-sm text-gray-700">
                                    {mismatch.autograderComment || 'No comment'}
                                  </div>
                                </div>
                                <div className="rounded bg-amber-50 p-2">
                                  <div className="font-medium">
                                    Embeddable feedback:{' '}
                                    {mismatch.feedbackScore}/
                                    {mismatch.feedbackMaxScore}
                                  </div>
                                  <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-sm text-gray-700">
                                    {mismatch.feedbackComment || 'No comment'}
                                  </div>
                                  <div className="mt-1 text-xs text-gray-500">
                                    Submitted{' '}
                                    {new Date(
                                      mismatch.feedbackCreatedAt,
                                    ).toLocaleString()}
                                  </div>
                                </div>
                              </div>
                              <div className="mt-3 grid gap-3 md:grid-cols-2">
                                <div>
                                  <div className="mb-1 text-sm font-medium">
                                    {lmsPlatform} answer
                                  </div>
                                  <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-sm">
                                    {mismatch.studentAnswer || '(blank)'}
                                  </div>
                                </div>
                                <div>
                                  <div className="mb-1 text-sm font-medium">
                                    Answer used for embeddable feedback
                                  </div>
                                  <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-sm">
                                    {mismatch.feedbackSubmission}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ),
                    },
                  ]}
                />
              )}
            </>
          )}

          {flags.length > 0 && (
            <Alert
              className="mt-4"
              type="warning"
              showIcon
              message="Why the model flagged these answers"
              description={
                <div className="flex flex-col gap-3">
                  {flagsByReason.map(([reason, records]) => (
                    <div key={reason}>
                      <div className="font-medium">{reason}</div>
                      <ul className="mt-1 list-disc pl-5">
                        {records.map((flag) => (
                          <li
                            key={`${flag.quizSubmissionId}-${flag.attemptNumber}-${flag.canvasQuestionId}`}
                          >
                            <b>
                              {flag.studentName?.trim()
                                ? `${flag.studentName.trim()} — `
                                : ''}
                              Submission {flag.quizSubmissionId}, attempt{' '}
                              {flag.attemptNumber}, question {flag.position}
                            </b>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              }
            />
          )}
        </div>
      )}
    </Card>
  )
}
