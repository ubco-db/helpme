'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button, Form, Modal, Popconfirm } from 'antd'
import { message } from '@/app/utils/antdApp'
import type {
  CourseCloneAttributes,
  GetOrganizationResponse,
} from '@koh/common'
import { defaultCourseCloneAttributes, OrganizationRole } from '@koh/common'
import { API } from '@/app/api'
import { useUserInfo } from '@/app/contexts/userContext'
import { ExclamationCircleFilled } from '@ant-design/icons'
import CourseCloneForm from './CourseCloneForm'

type CourseCloneFormModalProps = {
  organization: GetOrganizationResponse
  courseId: number
  courseSemesterId?: number
  courseSectionGroupName: string
}

const CourseCloneFormModal: React.FC<CourseCloneFormModalProps> = ({
  organization,
  courseId,
  courseSemesterId,
  courseSectionGroupName,
}) => {
  const [visible, setVisible] = useState(false)

  return (
    <>
      <div className="flex flex-col items-center md:flex-row">
        <div className="mb-2 w-full md:mr-5 md:w-5/6 md:text-left">
          <p className="font-bold">Clone Course</p>
          <p>
            This feature allows you to clone select settings of this course for
            future courses in new semesters or new sections of the course in the
            same semester. Any further changes from the original course&apos;s
            settings can be set in the settings page of the new course once it
            is successfully cloned. You will automatically be assigned professor
            of the new course. Only organization administrators can assign other
            professors.
          </p>
        </div>
        <Button type="primary" onClick={() => setVisible(true)}>
          Clone Course
        </Button>
      </div>
      {/* Mount the modal (and its `Form.useForm` instance) only while it is
          open. Creating the form at the parent level while the modal is closed
          logs antd's "useForm is not connected to any Form element" warning. */}
      {visible && (
        <CloneCourseModal
          onClose={() => setVisible(false)}
          organization={organization}
          courseId={courseId}
          courseSemesterId={courseSemesterId}
          courseSectionGroupName={courseSectionGroupName}
        />
      )}
    </>
  )
}

type CloneCourseModalProps = CourseCloneFormModalProps & {
  onClose: () => void
}

const CloneCourseModal: React.FC<CloneCourseModalProps> = ({
  onClose,
  organization,
  courseId,
  courseSemesterId,
  courseSectionGroupName,
}) => {
  const [form] = Form.useForm<CourseCloneAttributes>()
  const { userInfo } = useUserInfo()
  const courseName = userInfo?.courses.find((uc) => uc.course.id === courseId)
    ?.course.name

  const isAdmin = useMemo(
    () =>
      userInfo &&
      userInfo.organization?.organizationRole === OrganizationRole.ADMIN,
    [userInfo],
  )

  // `CourseCloneForm` sets the semester/section on mount, so preserve those
  // values while seeding the rest of the clone attributes.
  useEffect(() => {
    form.setFieldsValue({
      ...defaultCourseCloneAttributes,
      newSemesterId: courseSemesterId,
      newSection: courseSectionGroupName,
    })
  }, [form, courseSemesterId, courseSectionGroupName])

  const handleClone = async () => {
    const cloneData = form.getFieldsValue()

    if (isAdmin && (cloneData.professorIds ?? []).length === 0) {
      message.error('Please select a professor')
      return
    } else {
      cloneData.professorIds = [userInfo.id]
    }
    API.course.createClone(courseId, cloneData)
    message.info(
      'Cloning process has started. It is safe to close this tab',
      4.5,
    )

    onClose()
  }

  return (
    <Modal
      title={`Clone ${courseName}`}
      open
      onOk={handleClone}
      onCancel={onClose}
      okText="Clone"
      footer={[
        <Button key="back" onClick={onClose}>
          Cancel
        </Button>,
        <Popconfirm
          key="submit"
          title="Notice"
          description={
            <div className="flex w-80 flex-col gap-1">
              {(form.getFieldValue(['toClone', 'chatbot', 'documents']) ||
                form.getFieldValue([
                  'toClone',
                  'chatbot',
                  'manuallyCreatedChunks',
                ]) ||
                form.getFieldValue([
                  'toClone',
                  'chatbot',
                  'insertedQuestions',
                ]) ||
                form.getFieldValue([
                  'toClone',
                  'chatbot',
                  'insertedLMSData',
                ])) && (
                <p>
                  Note that you may want to review and remove any out-of-date or
                  irrelevant chatbot documents and chunks after the course is
                  cloned (under &quot;Chatbot Settings&quot; and &quot;Knowledge
                  Base&quot; pages).
                </p>
              )}
              <p>
                This process may take a minute to complete. You will be notified
                once finished.
              </p>
            </div>
          }
          okText="Continue"
          cancelText="Cancel"
          icon={<ExclamationCircleFilled className="text-blue-500" />}
          onConfirm={handleClone}
          okButtonProps={{ className: 'px-4' }}
          cancelButtonProps={{ className: 'px-4' }}
        >
          <Button key="submit" type="primary">
            Clone
          </Button>
        </Popconfirm>,
      ]}
      width={{
        xs: '90%',
        sm: '85%',
        md: '80%',
        lg: '70%',
        xl: '65%',
        xxl: '50%',
      }}
    >
      <CourseCloneForm
        form={form}
        isAdmin={isAdmin}
        organization={organization}
        courseSemesterId={courseSemesterId}
        courseSectionGroupName={courseSectionGroupName}
      />
    </Modal>
  )
}

export default CourseCloneFormModal
