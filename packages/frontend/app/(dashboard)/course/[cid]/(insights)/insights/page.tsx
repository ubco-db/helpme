'use client'

import type React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import DashboardPresetComponent from '../components/DashboardPresetComponent'
import { useParams, usePathname, useRouter } from 'next/navigation'
import useSWRImmutable from 'swr/immutable'
import EmbeddableQuestionUsageInsights from '../components/EmbeddableQuestionUsageInsights'
import { useCourseFeatures } from '@/app/hooks/useCourseFeatures'
import InsightComponent from '@/app/(dashboard)/course/[cid]/(insights)/components/outputComponents/InsightComponent'
import InsightsPageMenu from '@/app/(dashboard)/course/[cid]/(insights)/components/InsightsPageMenu'
import { InsightContextProvider } from '@/app/(dashboard)/course/[cid]/(insights)/context/InsightsContext'
import type {
  CourseFeatureKey,
  InsightCategory,
  InsightDashboardPartial,
  InsightDetail,
  InsightDisplayInfo,
  ListInsightsResponse,
} from '@koh/common'
import { InsightCategories, InsightType } from '@koh/common'
import { API } from '@/app/api'

export const dynamic = 'force-dynamic'

function categoryFromPathname(pathname: string): InsightCategory {
  const segment = pathname.split('/').filter(Boolean).pop()?.toLowerCase()
  return (
    InsightCategories.find(
      (candidate) => candidate.toLowerCase() === segment,
    ) ?? 'Dashboard'
  )
}

export default function InsightsPage() {
  const { cid } = useParams<{ cid: string }>()
  const pathname = usePathname()
  const router = useRouter()
  const courseId = useMemo(() => parseInt(cid), [cid])
  const courseFeatures = useCourseFeatures(courseId)
  const { data: embeddableQuestions } = useSWRImmutable(
    `lti/embeddable-questions/${courseId}`,
    () => API.lti.embeddableQuestion.getAll(courseId),
  )
  const [category, setCategory] = useState<InsightCategory>(() =>
    categoryFromPathname(pathname),
  )

  useEffect(() => {
    setCategory(categoryFromPathname(pathname))
  }, [pathname])

  const [allPresets, setAllPresets] = useState<InsightDashboardPartial[]>([])
  const [selectedDashboard, setSelectedDashboard] = useState<
    string | undefined
  >(undefined)

  const [insightDirectory, setInsightDirectory] = useState<
    ListInsightsResponse | undefined
  >(undefined)
  useEffect(() => {
    void API.insights.list().then((result) => {
      if (result != undefined) {
        setInsightDirectory(result)
      }
    })
  }, [])

  useEffect(() => {
    void API.insights
      .getPresets(courseId)
      .then((result: InsightDashboardPartial[]) => {
        setAllPresets(result ?? [])
        if (result?.length > 0) {
          setSelectedDashboard(result[0].name)
        }
      })
  }, [courseId])

  const dashboardInsights = useMemo(
    () => allPresets.find((p) => p.name == selectedDashboard),
    [selectedDashboard, allPresets],
  )

  const featureRequirementsMet = useCallback(
    (requiredFeatures?: CourseFeatureKey[]) =>
      // An insight without `requiredFeatures` is always available. While course
      // features are still loading, show the insight rather than briefly hiding it.
      requiredFeatures == undefined ||
      courseFeatures == undefined ||
      requiredFeatures.every((feature) => courseFeatures[feature]),
    [courseFeatures],
  )
  const insightVisible = useCallback(
    (insightName: string) =>
      featureRequirementsMet(insightDirectory?.[insightName]?.requiredFeatures),
    [featureRequirementsMet, insightDirectory],
  )

  const categoryVisibility = useMemo(() => {
    // These three requests load independently. Until all are available we
    // cannot know which categories are valid, so report `ready: false` and let
    // the menu show every category instead of briefly hiding valid ones.
    if (
      insightDirectory == undefined ||
      courseFeatures == undefined ||
      embeddableQuestions == undefined
    ) {
      return { ready: false as const, categories: undefined }
    }

    const categories = new Set<InsightCategory>(['Dashboard'])
    for (const insightName of Object.keys(insightDirectory)) {
      if (
        featureRequirementsMet(insightDirectory[insightName].requiredFeatures)
      ) {
        categories.add(insightDirectory[insightName].insightCategory)
      }
    }
    // The Embeddable Questions category has no entry in the insight directory,
    // so it is only added when the course actually has embeddable questions.
    if (embeddableQuestions.length > 0) {
      categories.add('Embeddable_Questions')
    }
    return { ready: true as const, categories }
  }, [
    insightDirectory,
    courseFeatures,
    embeddableQuestions,
    featureRequirementsMet,
  ])

  useEffect(() => {
    // While categories are still loading, do not redirect: the URL may point at
    // a category that is valid but not known yet. Once they are ready, a
    // category with no available insight falls back to the dashboard.
    if (!categoryVisibility.ready) {
      return
    }
    if (!categoryVisibility.categories.has(category)) {
      setCategory('Dashboard')
      router.replace(`/course/${courseId}/insights`)
    }
  }, [categoryVisibility, category, courseId, router])

  // Insight cards render asynchronously (directory, feature flags, presets), so
  // the browser cannot scroll to a `#hash` target on its own. Retry briefly
  // until the target exists, then stop.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) {
      return
    }
    const targetId = decodeURIComponent(window.location.hash.slice(1))
    let attempts = 0
    const tryScroll = () => {
      const target = document.getElementById(targetId)
      if (!target) {
        return false
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return true
    }
    if (tryScroll()) {
      return
    }
    const interval = window.setInterval(() => {
      attempts += 1
      if (tryScroll() || attempts >= 40) {
        window.clearInterval(interval)
      }
    }, 250)
    return () => window.clearInterval(interval)
  }, [category, insightDirectory, dashboardInsights, embeddableQuestions])

  const renderInsights = useCallback(
    (categories?: InsightDetail) => {
      if (insightDirectory == undefined) {
        return null
      }

      const validInsights = categories
        ? Object.keys(insightDirectory).filter(
            (v) =>
              dashboardInsights?.insights[v]?.active == true &&
              insightVisible(v),
          )
        : category == 'Dashboard'
          ? Object.keys(insightDirectory).filter(insightVisible)
          : Object.keys(insightDirectory).filter(
              (v) =>
                insightDirectory[v].insightCategory == category &&
                insightVisible(v),
            )

      const mappedInsights: { name: string; insight: InsightDisplayInfo }[] =
        validInsights.map((v) => {
          return {
            name: v,
            insight: insightDirectory[v],
          }
        })

      const valueClusters: React.ReactNode[] = []
      const valueOnly = mappedInsights.filter(
        (v) => v.insight.insightType == InsightType.Value,
      )
      while (valueOnly.length > 0) {
        const values = [valueOnly.pop(), valueOnly.pop(), valueOnly.pop()]
        valueClusters.push(
          <div
            key={`cluster-${valueOnly.length}`}
            className={'flex flex-auto flex-col gap-4'}
          >
            {values.map((v, index) =>
              v != undefined ? (
                <div
                  id={v.name}
                  key={'v' + v.name + index}
                  className="flex flex-auto scroll-mt-4"
                >
                  <InsightComponent courseId={courseId} insightName={v.name} />
                </div>
              ) : undefined,
            )}
          </div>,
        )
      }

      const insightRenders: React.ReactNode[] = mappedInsights
        .filter((v) => v.insight.insightType != InsightType.Value)
        .map((v, index) => (
          <div
            id={v.name}
            key={'i-' + v.name + +index}
            className="flex flex-auto scroll-mt-4"
          >
            <InsightComponent courseId={courseId} insightName={v.name} />
          </div>
        ))

      switch (insightRenders.length) {
        case 0:
        case 1:
        case 2:
          return insightRenders.concat(...valueClusters)
        default:
          const renders: React.ReactNode[] = []
          while (insightRenders.length > 0 || valueClusters.length > 0) {
            renders.push(
              ...[
                insightRenders.pop(),
                insightRenders.pop(),
                valueClusters.pop(),
              ],
            )
          }
          return renders
      }
    },
    [category, dashboardInsights, courseId, insightDirectory, insightVisible],
  )

  return (
    <>
      <InsightsPageMenu
        category={category}
        setCategory={setCategory}
        visibleCategories={
          categoryVisibility.categories == undefined
            ? undefined
            : [...categoryVisibility.categories]
        }
      />
      <InsightContextProvider courseId={courseId}>
        <div className="flex-1">
          {category == 'Dashboard' && (
            <DashboardPresetComponent
              courseId={courseId}
              allPresets={allPresets}
              setAllPresets={setAllPresets}
              selectedDashboard={selectedDashboard}
              setSelectedDashboard={setSelectedDashboard}
              insightDirectory={insightDirectory}
              insightVisible={insightVisible}
            />
          )}
          {category === 'Embeddable_Questions' &&
          embeddableQuestions != undefined &&
          embeddableQuestions.length > 0 ? (
            <div className="flex flex-1 p-5">
              <EmbeddableQuestionUsageInsights courseId={courseId} />
            </div>
          ) : (
            <div
              className={'flex flex-1 p-5'}
              style={{
                paddingTop: category == 'Dashboard' ? '2.25rem' : undefined,
              }}
            >
              <div className={'flex flex-1 flex-row flex-wrap gap-4'}>
                {category == 'Dashboard' ? (
                  <>
                    {(dashboardInsights != undefined &&
                      Object.keys(dashboardInsights.insights).length > 0 &&
                      renderInsights(dashboardInsights.insights)) ||
                      renderInsights()}
                  </>
                ) : (
                  renderInsights()
                )}
              </div>
            </div>
          )}
        </div>
      </InsightContextProvider>
    </>
  )
}
