'use client'

import type React from 'react'
import type { MenuProps } from 'antd'
import { Menu } from 'antd'
import {
  AreaChartOutlined,
  DashboardOutlined,
  FileTextOutlined,
  LineChartOutlined,
  QuestionCircleOutlined,
  RobotOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import type { InsightCategory } from '@koh/common'
import { InsightCategories } from '@koh/common'
import { useParams, usePathname, useRouter } from 'next/navigation'

type InsightsMenuProps = {
  category: InsightCategory
  setCategory: (category: InsightCategory) => void
  /** Categories to render. Undefined while the page is still loading. */
  visibleCategories?: InsightCategory[]
}

type MenuItem = Required<MenuProps>['items'][number]

const InsightsMenu: React.FC<InsightsMenuProps> = ({
  category,
  setCategory,
  visibleCategories,
}) => {
  const router = useRouter()
  const pathname = usePathname()
  const { cid } = useParams<{ cid: string }>()
  const insightHref = (key: InsightCategory) =>
    key === 'Dashboard'
      ? `/course/${cid}/insights`
      : `/course/${cid}/insights/${key.toLowerCase()}`

  const insightsMenuItems: MenuItem[] = (
    visibleCategories ?? InsightCategories
  ).map((v) => {
    let icon: React.ReactNode = <LineChartOutlined />
    switch (v) {
      case 'Dashboard':
        icon = <DashboardOutlined />
        break
      case 'Tool_Usage_Statistics':
        icon = <AreaChartOutlined />
        break
      case 'Questions':
        icon = <QuestionCircleOutlined />
        break
      case 'Chatbot':
        icon = <RobotOutlined />
        break
      case 'Staff':
        icon = <TeamOutlined />
        break
      case 'Embeddable_Questions':
        icon = <FileTextOutlined />
        break
    }

    return {
      label: v.replace(/_/g, ' '),
      icon: icon,
      key: v,
    }
  })

  const handleInsightsClick = (item: { key?: string }) => {
    const key = item?.key
    if (key == undefined || !InsightCategories.includes(key)) {
      setCategory('Dashboard')
      router.push(`/course/${cid}/insights`)
      return
    }
    const nextCategory: InsightCategory = key
    setCategory(nextCategory)
    const href = insightHref(nextCategory)
    if (pathname !== href) {
      router.push(href)
    }
  }

  return (
    <div className="mt-2">
      <Menu
        selectedKeys={[category]}
        onClick={(item) => handleInsightsClick(item)}
        className="bg-[#f8f9fb]"
        items={insightsMenuItems}
      />
    </div>
  )
}

export default InsightsMenu
