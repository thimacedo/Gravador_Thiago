export type JobStatus =
  | 'scheduled'
  | 'connecting'
  | 'recording'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface Job {
  id: string
  title: string
  meetLink: string
  gmail: string
  scheduledAt: string
  status: JobStatus
  recordingPath?: string
  downloadUrl?: string
  duration?: number
  fileSize?: number
  errorMessage?: string
  startedAt?: string
  completedAt?: string
  createdAt: string
  updatedAt: string
}
