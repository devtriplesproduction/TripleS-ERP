import { requireRole } from '@/lib/auth'
import { getProjectFileByIdAction } from '@/lib/actions/project-files'
import { ProjectFileViewer } from '@/components/projects/details/ProjectFileViewer'
import { notFound } from 'next/navigation'

interface PageProps {
  params: Promise<{
    projectId: string
    fileId: string
  }>
}

export async function generateMetadata({ params }: PageProps) {
  const { projectId, fileId } = await params
  const res = await getProjectFileByIdAction(projectId, fileId)
  return {
    title: res.data?.file?.file_name
      ? `${res.data.file.file_name} | TripleS ERP`
      : 'Document Viewer | TripleS ERP',
    description: 'Document preview and details.',
  }
}

export default async function ProjectFileViewerPage({ params }: PageProps) {
  await requireRole('/projects')
  const { projectId, fileId } = await params

  const res = await getProjectFileByIdAction(projectId, fileId)

  if (!res.success || !res.data) {
    notFound()
  }

  const { file, viewUrl, projectName, projectIdDisplay } = res.data

  return (
    <div className="max-w-7xl mx-auto">
      <ProjectFileViewer
        projectId={projectId}
        file={file}
        viewUrl={viewUrl}
        projectName={projectName}
        projectIdDisplay={projectIdDisplay}
      />
    </div>
  )
}
