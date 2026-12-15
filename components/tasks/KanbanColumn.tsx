'use client'

import { useState } from 'react'
import { Task, TaskStatus } from '@/types/project-management'
import { TaskCard } from './TaskCard'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface KanbanColumnProps {
  status: TaskStatus
  title: string
  tasks: Task[]
  onTaskClick: (task: Task) => void
  onDragStart: (e: React.DragEvent, taskId: string) => void
  onDropTask: (taskId: string, targetStatus: TaskStatus) => void
  canManage: boolean
  onQuickStatusChange: (taskId: string, newStatus: TaskStatus) => void
  onAddTask?: (status: TaskStatus) => void
}

export function KanbanColumn({
  status,
  title,
  tasks,
  onTaskClick,
  onDragStart,
  onDropTask,
  canManage,
  onQuickStatusChange,
  onAddTask,
}: KanbanColumnProps) {
  const [isOver, setIsOver] = useState(false)

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (!isOver) setIsOver(true)
  }

  const handleDragLeave = () => {
    setIsOver(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsOver(false)
    const taskId = e.dataTransfer.getData('text/plain')
    if (taskId) {
      onDropTask(taskId, status)
    }
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "snap-start md:snap-align-none flex flex-col min-w-[280px] sm:min-w-[295px] w-[85vw] sm:w-[310px] max-w-[330px] shrink-0 rounded-2xl bg-card border p-3.5 transition-all duration-200 shadow-xs",
        isOver
          ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md"
          : "border-border/70 hover:border-border"
      )}
    >
      {/* Column Header */}
      <div className="flex items-center justify-between pb-3 mb-2 border-b border-border/40 select-none">
        <div className="flex items-center gap-2">
          {status === 'TODO' && <div className="h-2 w-2 rounded-full bg-muted-foreground/60" />}
          {status === 'IN_PROGRESS' && <div className="h-2 w-2 rounded-full bg-blue-500" />}
          {status === 'IN_REVIEW' && <div className="h-2 w-2 rounded-full bg-purple-500" />}
          {status === 'DONE' && <div className="h-2 w-2 rounded-full bg-emerald-500" />}
          {status === 'ON_HOLD' && <div className="h-2 w-2 rounded-full bg-rose-500" />}
          <h3 className="font-bold text-xs uppercase tracking-wider text-foreground font-sans">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs px-2 py-0.5 rounded-md bg-muted border border-border/70 text-muted-foreground font-semibold font-mono">
            {tasks.length}
          </span>
          {canManage && onAddTask && status === 'TODO' && (
            <button
              type="button"
              onClick={() => onAddTask(status)}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title={`Add Task to ${title}`}
              aria-label={`Add Task to ${title}`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Task List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[calc(100vh-270px)] pr-0.5 custom-scrollbar min-h-[120px]">
        {tasks.length === 0 ? (
          <div className="py-8 px-4 text-center border border-dashed border-border/50 rounded-xl flex flex-col items-center justify-center gap-1.5 bg-background/30">
            <p className="text-xs font-medium text-muted-foreground">No tasks here</p>
            <span className="text-[10px] text-muted-foreground/70">
              {status === 'TODO' ? 'Drag a task here or create a new task.' : 'Drag a task here.'}
            </span>
          </div>
        ) : (
          tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onClick={() => onTaskClick(task)}
              onDragStart={onDragStart}
              canManage={canManage}
              onStatusChange={onQuickStatusChange}
            />
          ))
        )}
      </div>

      {/* Bottom "+ Add Task" */}
      {canManage && onAddTask && status === 'TODO' && (
        <button
          type="button"
          onClick={() => onAddTask(status)}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-xl transition-all border border-dashed border-border/60 hover:border-border shadow-2xs mt-2 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Task</span>
        </button>
      )}
    </div>
  )
}
