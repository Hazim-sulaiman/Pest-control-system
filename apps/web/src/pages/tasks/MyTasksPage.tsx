// =============================================================================
// MyTasksPage — apps/web/src/pages/tasks/MyTasksPage.tsx
//
// Inspector personal task dashboard.
// Three sections (overdue → today → follow-up) populated from
// GET /api/complaints/my-tasks. No filters, no mutations — read + navigate only.
// =============================================================================

import { useTranslation }  from 'react-i18next'
import { useMyTasks }      from '@/features/tasks/hooks/useMyTasks'
import { TaskCard }        from '@/features/tasks/components/TaskCard'
import { PageHeader }      from '@/components/layout/PageHeader/PageHeader'

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeading({
  emoji, label, count, labelClass,
}: {
  emoji: string; label: string; count: number; labelClass: string
}) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span role="img" aria-label={label}>{emoji}</span>
      <h2 className={`text-sm font-semibold ${labelClass}`}>{label}</h2>
      <span className="ml-auto inline-flex items-center justify-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
        {count}
      </span>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">
      {message}
    </p>
  )
}

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
      <div className="h-3 w-1/3 rounded bg-gray-200" />
      <div className="h-4 w-2/3 rounded bg-gray-200" />
      <div className="h-3 w-1/2 rounded bg-gray-200" />
      <div className="h-10 rounded-lg bg-gray-100" />
      <div className="h-8 rounded-md bg-gray-200" />
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function MyTasksPage() {
  const { t } = useTranslation()
  const { data, isLoading } = useMyTasks()

  return (
    <div>
      <PageHeader
        title={t('myTasks.title')}
        description={t('myTasks.description')}
      />

      {isLoading ? (
        /* Skeleton grid while fetching */
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="mt-6 space-y-10">

          {/* ── In Progress ────────────────────────────────────────────── */}
          <section>
            <SectionHeading
              emoji="🟢"
              label={t('myTasks.inProgress')}
              count={data?.inProgress.length ?? 0}
              labelClass="text-teal-700"
            />
            {data?.inProgress.length ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.inProgress.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </div>
            ) : (
              <EmptyState message={t('myTasks.noInProgress')} />
            )}
          </section>

          {/* ── Overdue ────────────────────────────────────────────────── */}
          <section>
            <SectionHeading
              emoji="🔴"
              label={t('myTasks.overdue')}
              count={data?.overdue.length ?? 0}
              labelClass="text-red-700"
            />
            {data?.overdue.length ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.overdue.map((task) => (
                  <TaskCard key={task.id} task={task} isOverdue />
                ))}
              </div>
            ) : (
              <EmptyState message={t('myTasks.noOverdue')} />
            )}
          </section>

          {/* ── Today ──────────────────────────────────────────────────── */}
          <section>
            <SectionHeading
              emoji="🟡"
              label={t('myTasks.today')}
              count={data?.today.length ?? 0}
              labelClass="text-yellow-700"
            />
            {data?.today.length ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.today.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </div>
            ) : (
              <EmptyState message={t('myTasks.noToday')} />
            )}
          </section>

          {/* ── Follow-ups ─────────────────────────────────────────────── */}
          <section>
            <SectionHeading
              emoji="🔵"
              label={t('myTasks.followUps')}
              count={data?.followUp.length ?? 0}
              labelClass="text-blue-700"
            />
            {data?.followUp.length ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.followUp.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </div>
            ) : (
              <EmptyState message={t('myTasks.noFollowUps')} />
            )}
          </section>

        </div>
      )}
    </div>
  )
}
