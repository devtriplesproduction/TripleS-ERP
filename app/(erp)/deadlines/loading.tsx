export default function DeadlinesLoading() {
  return (
    <div className="space-y-5 max-w-6xl mx-auto animate-pulse">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-muted/60" />
        <div className="h-6 w-36 rounded-lg bg-muted/60" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl bg-muted/40 border border-border/50" />
        ))}
      </div>
      <div className="h-10 rounded-xl bg-muted/40 border border-border/50" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-muted/40 border border-border/50" />
        ))}
      </div>
    </div>
  )
}
