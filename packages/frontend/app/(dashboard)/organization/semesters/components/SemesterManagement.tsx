import { Card, Button, Tag, Form } from 'antd'
import { message } from '@/app/utils/antdApp'
import { useState } from 'react'
import type { SemesterPartial } from '@koh/common'
import { OrganizationRole } from '@koh/common'
import { API } from '@/app/api'
import { SemesterModal } from './SemesterModal'
import DeleteConfirmationModal from './DeleteConfirmationModal'
import dayjs from 'dayjs'
import { getAntdTagProps, getErrorMessage } from '@/app/utils/generalUtils'
import { useUserInfo } from '@/app/contexts/userContext'

interface SemesterManagementProps {
  orgId: number
  organizationSemesters: SemesterPartial[]
  setOrganizationSemesters: (semesters: SemesterPartial[]) => void
}

export const SemesterManagement: React.FC<SemesterManagementProps> = ({
  orgId,
  organizationSemesters,
  setOrganizationSemesters,
}) => {
  const { userInfo } = useUserInfo()
  const [currentSemesterId, setCurrentSemesterId] = useState<number>(-1) // -1 represents nothing being selected
  const [deletionSemesterName, setDeletionSemesterName] = useState<string>('')
  const [isSemesterCreationModalOpen, setIsSemesterCreationModalOpen] =
    useState(false)
  const [isSemesterEditModalOpen, setIsSemesterEditModalOpen] = useState(false)
  const [
    isConfirmSemesterDeleteModalOpen,
    setIsConfirmSemesterDeleteModalOpen,
  ] = useState(false)

  // for semester management
  const [semesterForm] = Form.useForm()

  const handleAddSemester = async () => {
    const formValues = await semesterForm.validateFields([
      'name',
      'startDate',
      'endDate',
      'color',
    ])
    const semesterName = formValues.name as string
    const semesterStartDate = formValues.startDate as dayjs.Dayjs
    const semesterEndDate = formValues.endDate as dayjs.Dayjs
    const semesterDescription = semesterForm.getFieldValue(
      'description',
    ) as string

    if (semesterName.length < 3) {
      message.error('Semester name must be at least 3 characters')
      return
    }

    if (semesterDescription && semesterDescription.length < 10) {
      message.error('Semester description must be at least 10 characters')
      return
    }

    if (semesterStartDate && semesterEndDate) {
      if (semesterStartDate.valueOf() >= semesterEndDate.valueOf()) {
        message.error('Semester start date must be before end date')
        return
      }
    }

    const semesterDetails: SemesterPartial = {
      name: semesterName,
      startDate: semesterStartDate ? semesterStartDate.toDate() : null,
      endDate: semesterEndDate ? semesterEndDate.toDate() : null,
      description: semesterDescription || '',
      color: formValues.color,
    }

    await API.semesters
      .create(orgId, semesterDetails)
      .then((newSemester) => {
        setIsSemesterCreationModalOpen(false)
        message.success('Semester created successfully')
        setOrganizationSemesters([
          ...organizationSemesters,
          { ...semesterDetails, id: newSemester.id },
        ])
        semesterForm.resetFields()
      })
      .catch((error) => {
        message.error(getErrorMessage(error))
      })
  }

  const handleOpenEditSemesterModal = (semesterId: number) => {
    {
      const semester = organizationSemesters.find((s) => s.id === semesterId)
      if (!semester) {
        message.error('Semester not found')
        return
      }
      semesterForm.setFieldsValue({
        name: semester.name,
        startDate: dayjs(semester.startDate),
        endDate: dayjs(semester.endDate),
        description: semester.description,
        color: semester.color,
      })
      setCurrentSemesterId(semesterId)
      setIsSemesterEditModalOpen(true)
    }
  }

  const handleEditSemester = async () => {
    const formValues = await semesterForm.validateFields([
      'name',
      'startDate',
      'endDate',
      'color',
    ])
    const semesterName = formValues.name
    const semesterStartDate = formValues.startDate
    const semesterEndDate = formValues.endDate
    const semesterDescription = semesterForm.getFieldValue('description')

    if (semesterName.length < 3) {
      message.error('Semester name must be at least 3 characters')
      return
    }

    if (semesterDescription && semesterDescription.length < 10) {
      message.error('Semester description must be at least 10 characters')
      return
    }

    if (semesterStartDate >= semesterEndDate) {
      message.error('Semester start date must be before end date')
      return
    }

    const semesterDetails: SemesterPartial = {
      name: semesterName,
      startDate: semesterStartDate ? semesterStartDate.toDate() : null,
      endDate: semesterEndDate ? semesterEndDate.toDate() : null,
      description: semesterDescription || '',
      color: formValues.color,
      id: currentSemesterId,
    }

    await API.semesters
      .edit(orgId, currentSemesterId, semesterDetails)
      .then(() => {
        setIsSemesterEditModalOpen(false)
        setCurrentSemesterId(-1)
        message.success('Semester updated successfully')
        setOrganizationSemesters(
          organizationSemesters.map((s) => {
            if (s.id === currentSemesterId) {
              return semesterDetails
            }
            return s
          }),
        )
      })
      .catch((error) => {
        message.error(getErrorMessage(error))
      })
  }

  const handleConfirmSemesterDelete = (
    semesterId: number,
    semesterName: string,
  ) => {
    setCurrentSemesterId(semesterId)
    setDeletionSemesterName(semesterName)
    setIsConfirmSemesterDeleteModalOpen(true)
  }

  const handleDeleteSemester = async (semesterId: number) => {
    await API.semesters
      .delete(orgId, semesterId)
      .then(() => {
        setCurrentSemesterId(-1)
        setDeletionSemesterName('')
        message.success('Semester deleted successfully')
        setOrganizationSemesters(
          organizationSemesters.filter((s) => s.id !== semesterId),
        )
      })
      .catch((error) => {
        message.error(error.response.data.message)
      })
  }
  return (
    <Card
      title="Semester Management"
      variant="outlined"
      className="mb-10 w-full"
    >
      {organizationSemesters && organizationSemesters.length > 0 ? (
        organizationSemesters
          .sort((a, b) => {
            const aTime = a.startDate
              ? new Date(a.startDate).getTime()
              : -Infinity
            const bTime = b.startDate
              ? new Date(b.startDate).getTime()
              : -Infinity
            return bTime - aTime
          })
          .map((semester) => {
            const tagProps = getAntdTagProps(semester.color)
            return (
              <Card.Grid
                key={semester.id}
                className={`flex w-[50%] flex-col justify-between gap-2 text-center ${userInfo?.organization?.organizationRole === OrganizationRole.ADMIN ? 'hover:cursor-pointer' : ''}`}
                onClick={
                  userInfo?.organization?.organizationRole ===
                  OrganizationRole.ADMIN
                    ? () => {
                        if (semester.id) {
                          handleOpenEditSemesterModal(semester.id)
                        } else {
                          message.error(
                            'Semester id not set for this semester. Please refresh the page.',
                          )
                        }
                      }
                    : undefined
                }
              >
                <h3 className="text-lg font-semibold">{semester.name}</h3>
                <p>
                  <span className="font-semibold">Start Date:</span>{' '}
                  {semester.startDate
                    ? new Date(semester.startDate).toLocaleDateString()
                    : '—'}
                </p>
                <p>
                  <span className="font-semibold">End Date:</span>{' '}
                  {semester.endDate
                    ? new Date(semester.endDate).toLocaleDateString()
                    : '—'}
                </p>
                {semester.description && (
                  <p>
                    <span className="font-semibold">Description:</span>{' '}
                    {semester.description}
                  </p>
                )}
                <p>
                  <span className="font-semibold">Color:</span>{' '}
                  <Tag {...tagProps} className="text-sm">
                    {tagProps.color}
                  </Tag>
                </p>
                {/* Don't allow profs to delete semesters */}
                {userInfo?.organization?.organizationRole ===
                  OrganizationRole.ADMIN && (
                  <Button
                    danger
                    type="primary"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleConfirmSemesterDelete(semester.id!, semester.name)
                    }}
                    className="mt-2"
                  >
                    Delete
                  </Button>
                )}
              </Card.Grid>
            )
          })
      ) : (
        <Card.Grid className="w-[50%] text-center">
          No semesters added yet. Click the button to add a new semester.
        </Card.Grid>
      )}

      <Card.Grid className="w-[50%] text-center">
        <Button
          type="dashed"
          onClick={() => setIsSemesterCreationModalOpen(true)}
        >
          + Add New Semester
        </Button>
      </Card.Grid>

      {isSemesterCreationModalOpen && (
        <SemesterModal
          isSemesterModalOpen={isSemesterCreationModalOpen}
          setIsSemesterModalOpen={setIsSemesterCreationModalOpen}
          handleSubmit={handleAddSemester}
          semesterForm={semesterForm}
          creatingSemester={true}
        />
      )}
      {isSemesterEditModalOpen && (
        <SemesterModal
          isSemesterModalOpen={isSemesterEditModalOpen}
          setIsSemesterModalOpen={setIsSemesterEditModalOpen}
          handleSubmit={handleEditSemester}
          semesterForm={semesterForm}
          creatingSemester={false}
        />
      )}
      {isConfirmSemesterDeleteModalOpen && (
        <DeleteConfirmationModal
          isOpen={isConfirmSemesterDeleteModalOpen}
          semesterName={deletionSemesterName}
          onConfirm={() => {
            handleDeleteSemester(currentSemesterId)
            setIsConfirmSemesterDeleteModalOpen(false)
          }}
          onCancel={() => setIsConfirmSemesterDeleteModalOpen(false)}
        />
      )}
    </Card>
  )
}
