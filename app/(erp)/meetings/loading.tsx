export default function MeetingsLoading() {
  return (
    <div className="space-y-5 pb-10 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-muted/60" />
          <div className="h-6 w-32 rounded-lg bg-muted/60" />
        </div>
        <div className="h-9 w-full sm:w-40 rounded-lg bg-muted/50" />
      </div>
      <div className="rounded-2xl border border-border/60 bg-card/60 p-4 space-y-4">
        <div className="h-8 w-56 rounded-lg bg-muted/40" />
        <div className="grid grid-cols-7 gap-1.5 sm:hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-muted/40" />
          ))}
        </div>
        <div className="space-y-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-muted/40 border border-border/50" />
          ))}
        </div>
      </div>
    </div>
  )
}
