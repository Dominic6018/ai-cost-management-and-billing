/**
 * What a dashboard page shows while its data loads: the frame of the
 * shell, with placeholders where the title, figures and table will be.
 */
export function DashboardSkeleton() {
  return (
    <div className="min-h-screen lg:flex" role="status" aria-label="Loading">
      <div className="hidden w-64 shrink-0 flex-col gap-3 border-r border-line bg-card p-4 lg:flex">
        <div className="skeleton h-8 w-36" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skeleton h-6 w-full opacity-70" />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 lg:py-8">
          <div className="skeleton h-8 w-56" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="card flex gap-3.5 p-5">
                <div className="skeleton size-9 shrink-0 rounded-[10px]" />
                <div className="flex flex-1 flex-col gap-2">
                  <div className="skeleton h-4 w-24" />
                  <div className="skeleton h-7 w-32" />
                </div>
              </div>
            ))}
          </div>
          <div className="card flex flex-col gap-4 p-5">
            <div className="skeleton h-5 w-40" />
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-4 w-full" />
            ))}
          </div>
          <span className="sr-only">Loading…</span>
        </div>
      </div>
    </div>
  );
}
