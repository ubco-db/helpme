'use client'

import { useState, type ReactElement } from 'react'
import { Button, Checkbox, Space, message } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import csvDownload from 'json-to-csv-export'
import { API } from '@/app/api'
import { getErrorMessage } from '@/app/utils/generalUtils'

type CsvValue = string | number

const headersWithPersonalInfo = [
  'Question',
  'Submitted At',
  'User ID',
  'Student Name',
  'Student Email',
  'Submission',
  'AI Feedback',
  'AI Grade',
  'Max Score',
  'Applied Requirements',
  'Reasons',
  'Human Review Reason',
  'AI Model',
]

const headersWithoutPersonalInfo = [
  'Question',
  'Submitted At',
  'User ID',
  'Submission',
  'AI Feedback',
  'AI Grade',
  'Max Score',
  'Applied Requirements',
  'Reasons',
  'Human Review Reason',
  'AI Model',
]

/**
 * Downloads every feedback submission for a course as CSV. The professor can
 * choose to omit names and emails before downloading, and the server omits them
 * from the payload too rather than trusting the browser to remove columns.
 */
const EmbeddableUsageExportButton = ({
  courseId,
}: {
  courseId: number
}): ReactElement => {
  const [omitPersonalInfo, setOmitPersonalInfo] = useState(false)
  const [exporting, setExporting] = useState(false)

  const handleExport = async () => {
    setExporting(true)
    try {
      const rows = await API.lti.embeddableQuestion.getUsageExport(
        courseId,
        !omitPersonalInfo,
      )
      const data: Record<string, CsvValue>[] = rows.map((row) => {
        const common: Record<string, CsvValue> = {
          Question: row.questionTitle,
          'Submitted At': new Date(row.createdAt).toLocaleString(),
          'User ID': row.userId,
          Submission: row.submission,
          'AI Feedback': row.aiFeedback,
          'AI Grade': row.aiGrade,
          'Max Score': row.maxScore,
          'Applied Requirements': row.appliedRequirements.join('; '),
          Reasons: row.reasons.join('; '),
          'Human Review Reason': row.humanReviewReason ?? '',
          'AI Model': row.aiModel ?? '',
        }
        if (omitPersonalInfo) {
          return common
        }
        return {
          ...common,
          'Student Name': row.studentName ?? '',
          'Student Email': row.studentEmail ?? '',
        }
      })
      csvDownload({
        data,
        filename: `embeddable-question-usage-${courseId}-${new Date()
          .toISOString()
          .slice(0, 10)}.csv`,
        delimiter: ',',
        headers: omitPersonalInfo
          ? headersWithoutPersonalInfo
          : headersWithPersonalInfo,
      })
      message.success(
        `Exported ${rows.length} feedback ${
          rows.length === 1 ? 'submission' : 'submissions'
        }.`,
      )
    } catch (error) {
      message.error(`Failed to export usage: ${getErrorMessage(error)}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Space wrap>
      <Checkbox
        checked={omitPersonalInfo}
        onChange={(event) => setOmitPersonalInfo(event.target.checked)}
      >
        Omit student names and emails
      </Checkbox>
      <Button
        icon={<DownloadOutlined />}
        loading={exporting}
        onClick={() => void handleExport()}
      >
        Export CSV
      </Button>
    </Space>
  )
}

export default EmbeddableUsageExportButton
