export default function AnnouncementsLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-muted/60" />
          <div className="h-6 w-44 rounded-lg bg-muted/60" />
        </div>
        <div className="h-9 w-full sm:w-44 rounded-xl bg-muted/50" />
      </div>
      <div className="space-y-2.5">
        <div className="h-10 w-full sm:w-80 rounded-lg bg-muted/40" />
        <div className="grid grid-cols-3 sm:flex gap-2">
          <div className="h-10 sm:w-32 rounded-lg bg-muted/40" />
          <div className="h-10 sm:w-32 rounded-lg bg-muted/40" />
          <div className="h-10 sm:w-36 rounded-lg bg-muted/40" />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-44 rounded-xl bg-muted/40 border border-border/50" />
        ))}
      </div>
    </div>
  )
}
