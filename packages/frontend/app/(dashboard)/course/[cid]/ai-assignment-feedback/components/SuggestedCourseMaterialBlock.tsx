import type { Annotation } from '../assignmentFeedbackTypes'
import { getSuggestedCourseMaterialSource } from '../suggestedCourseMaterial'

export default function SuggestedCourseMaterialBlock({
  annotation,
}: {
  annotation: Annotation
}) {
  const { label, url } = getSuggestedCourseMaterialSource(annotation)

  return (
    <aside
      className="mt-3 rounded-lg border border-dashed border-fb-teal-mid bg-linear-to-br from-teal-700/6 to-teal-700/2 px-3 py-2.5"
      aria-label="Suggested course material"
    >
      <div className="mb-1.5 text-xs font-bold tracking-wider text-teal-700 uppercase">
        Suggested course material
      </div>
      <p className="mb-1.5 text-xs leading-normal text-stone-500">
        Review this lesson before revising:
      </p>
      <p className="m-0 text-sm leading-normal wrap-break-word">
        {url && url.length > 0 ? (
          <a
            className="font-semibold text-teal-700 underline underline-offset-2"
            href={url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            {label}
          </a>
        ) : (
          <span className="font-semibold text-stone-900">{label}</span>
        )}
      </p>
    </aside>
  )
}
