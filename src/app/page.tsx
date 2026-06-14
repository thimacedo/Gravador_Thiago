'use client'

import { useState } from 'react'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format, formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale/pt-BR'
import { motion, AnimatePresence } from 'framer-motion'
import { toast, Toaster as SonnerToaster } from 'sonner'
import {
  Video,
  Calendar,
  Play,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
  EyeOff,
  Download,
  Trash2,
  XCircle,
  Loader2,
  Plus,
  MonitorPlay,
  Activity,
  CircleDot,
  Cpu,
  ExternalLink,
  ClipboardList,
  ArrowRightLeft,
  StickyNote,
  CalendarPlus,
} from 'lucide-react'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { parseGoogleInvite } from '@/lib/invite-parser'
import { createJob } from '@/app/actions/jobs'
import type { JobStatus } from '@/app/types/jobs'

// ============================================================
// Types
// ============================================================

type JobStatus =
  | 'scheduled'
  | 'connecting'
  | 'recording'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'

interface Job {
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

// ============================================================
// Form Schema
// ============================================================

const createJobSchema = z.object({
  title: z.string().min(1, 'Título é obrigatório'),
  gmail: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha é obrigatória'),
  meetLink: z
    .string()
    .url('Deve ser uma URL válida')
    .refine((url) => url.includes('meet.google.com/'), {
      message: 'Deve ser um link do Google Meet (meet.google.com/...)',
    }),
  scheduledAt: z.string().min(1, 'Data e hora são obrigatórias'),
})

type CreateJobValues = z.infer<typeof createJobSchema>

// ============================================================
// Status Configuration
// ============================================================

interface StatusConfig {
  label: string
  className: string
  icon: React.ElementType
  pulse?: boolean
}

const statusConfig: Record<JobStatus, StatusConfig> = {
  scheduled: {
    label: 'Agendada',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-50',
    icon: Clock,
  },
  connecting: {
    label: 'Conectando',
    className: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-50',
    icon: Activity,
  },
  recording: {
    label: 'Gravando',
    className:
      'bg-red-50 text-red-700 border-red-200 hover:bg-red-50',
    icon: CircleDot,
    pulse: true,
  },
  processing: {
    label: 'Processando',
    className:
      'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-50',
    icon: Loader2,
  },
  completed: {
    label: 'Concluída',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50',
    icon: CheckCircle2,
  },
  failed: {
    label: 'Falhou',
    className:
      'bg-red-50 text-red-700 border-red-200 hover:bg-red-50',
    icon: AlertCircle,
  },
  cancelled: {
    label: 'Cancelada',
    className:
      'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-50',
    icon: XCircle,
  },
}

// ============================================================
// API Functions
// ============================================================

async function fetchJobs(): Promise<Job[]> {
  const res = await fetch('/api/jobs')

  if (!res.ok) {
    throw new Error('Falha ao buscar gravações')
  }

  return res.json()
}

// ============================================================
// Helper Functions
// ============================================================

function formatDuration(seconds?: number): string {
  if (!seconds) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function formatFileSize(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function truncateLink(link: string, maxLen = 40): string {
  if (link.length <= maxLen) return link
  return link.substring(0, maxLen) + '...'
}

// ============================================================
// Status Badge Component
// ============================================================

function StatusBadge({ status }: { status: JobStatus }) {
  const config = statusConfig[status]
  const Icon = config.icon

  return (
    <Badge
      variant="outline"
      className={`${config.className} gap-1 font-medium ${
        config.pulse ? 'animate-pulse' : ''
      } ${status === 'processing' ? '[&>svg]:animate-spin' : ''}`}
    >
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  )
}

// ============================================================
// Stats Cards Component
// ============================================================

function StatsCards({ jobs }: { jobs: Job[] }) {
  const stats = [
    {
      label: 'Total de Gravações',
      value: jobs.length,
      icon: MonitorPlay,
      color: 'text-teal-600',
      bg: 'bg-teal-50',
    },
    {
      label: 'Agendadas',
      value: jobs.filter((j) => j.status === 'scheduled').length,
      icon: Clock,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
    {
      label: 'Em Andamento',
      value: jobs.filter(
        (j) => j.status === 'connecting' || j.status === 'recording'
      ).length,
      icon: Play,
      color: 'text-red-600',
      bg: 'bg-red-50',
    },
    {
      label: 'Concluídas',
      value: jobs.filter((j) => j.status === 'completed').length,
      icon: CheckCircle2,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, index) => {
        const Icon = stat.icon
        return (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1, duration: 0.3 }}
          >
            <Card className="py-4">
              <CardContent className="flex items-center gap-4 px-4">
                <div
                  className={`${stat.bg} ${stat.color} p-3 rounded-xl shrink-0`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground truncate">
                    {stat.label}
                  </p>
                  <p className="text-2xl font-bold tracking-tight">
                    {stat.value}
                  </p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )
      })}
    </div>
  )
}

// ============================================================
// Stats Skeleton Component
// ============================================================

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="py-4">
          <CardContent className="flex items-center gap-4 px-4">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-10" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// ============================================================
// New Recording Form Component
// ============================================================

function NewRecordingForm() {
  const queryClient = useQueryClient()
  const [showPassword, setShowPassword] = useState(false)

  const form = useForm<CreateJobValues>({
    resolver: zodResolver(createJobSchema),
    defaultValues: {
      title: '',
      gmail: '',
      password: '',
      meetLink: '',
      scheduledAt: '',
    },
  })

  const createMutation = useMutation({
    mutationFn: createJob,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] })
      toast.success('Gravação agendada com sucesso!')
      form.reset()
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Erro ao agendar gravação')
    },
  })

  function onSubmit(data: CreateJobValues) {
    createMutation.mutate(data)
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4, duration: 0.3 }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-teal-600" />
            Nova Gravação
          </CardTitle>
          <CardDescription>
            Agende uma nova gravação de reunião no Google Meet
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Title */}
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Título da Reunião</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Ex: Reunião de Planejamento"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Gmail */}
                <FormField
                  control={form.control}
                  name="gmail"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Conta Gmail</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="seuemail@gmail.com"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Password */}
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Senha</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Sua senha"
                            className="pr-10"
                            {...field}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                            onClick={() => setShowPassword(!showPassword)}
                            tabIndex={-1}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Eye className="h-4 w-4 text-muted-foreground" />
                            )}
                          </Button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Meet Link */}
                <FormField
                  control={form.control}
                  name="meetLink"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Link do Google Meet</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="https://meet.google.com/xxx-xxxx-xxx"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Scheduled At */}
                <FormField
                  control={form.control}
                  name="scheduledAt"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel>Data e Hora</FormLabel>
                      <FormControl>
                        <Input type="datetime-local" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <Separator />

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="bg-teal-600 hover:bg-teal-700 text-white min-w-[160px]"
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Agendando...
                    </>
                  ) : (
                    <>
                      <Calendar className="h-4 w-4 mr-2" />
                      Agendar Gravação
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ============================================================
// Recordings Table Component
// ============================================================

function RecordingsTable({
  jobs,
  isLoading,
}: {
  jobs: Job[]
  isLoading: boolean
}) {
  const queryClient = useQueryClient()

  const deleteMutation = useMutation({
    mutationFn: deleteJob,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] })
      toast.success('Gravação cancelada/removida com sucesso')
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Erro ao cancelar gravação')
    },
  })

  function handleDownload(downloadUrl: string) {
    window.open(downloadUrl, '_blank')
  }

  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6, duration: 0.3 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Video className="h-5 w-5 text-teal-600" />
              Gravações
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-8 w-20" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.6, duration: 0.3 }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Video className="h-5 w-5 text-teal-600" />
            Gravações
          </CardTitle>
          <CardDescription>
            {jobs.length === 1 ? '1 gravação encontrada' : `${jobs.length} gravações encontradas`}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="bg-gray-100 p-4 rounded-full mb-4">
                <Video className="h-8 w-8 text-gray-400" />
              </div>
              <p className="text-muted-foreground font-medium">
                Nenhuma gravação encontrada
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Agende uma nova gravação usando o formulário acima
              </p>
            </div>
          ) : (
            <ScrollArea className="max-h-[500px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Título</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Meet Link
                    </TableHead>
                    <TableHead className="hidden md:table-cell">
                      Agendado para
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Duração
                    </TableHead>
                    <TableHead className="text-right pr-6">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <AnimatePresence mode="popLayout">
                    {jobs.map((job) => (
                      <motion.tr
                        key={job.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.2 }}
                        className="hover:bg-muted/50 border-b transition-colors"
                      >
                        <TableCell className="pl-6">
                          <div className="min-w-0">
                            <p className="font-medium truncate max-w-[200px]">
                              {job.title}
                            </p>
                            <p className="text-xs text-muted-foreground sm:hidden">
                              {truncateLink(job.meetLink, 25)}
                            </p>
                            {job.errorMessage && (
                              <p className="text-xs text-red-500 mt-0.5 truncate max-w-[200px]">
                                {job.errorMessage}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <a
                            href={job.meetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-teal-600 hover:text-teal-700 hover:underline inline-flex items-center gap-1 text-sm"
                          >
                            {truncateLink(job.meetLink)}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="text-sm">
                            {format(
                              new Date(job.scheduledAt),
                              "dd/MM/yyyy HH:mm"
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(job.scheduledAt), {
                              addSuffix: true,
                              locale: ptBR,
                            })}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={job.status} />
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <div className="text-sm">
                            {formatDuration(job.duration)}
                          </div>
                          {job.fileSize ? (
                            <div className="text-xs text-muted-foreground">
                              {formatFileSize(job.fileSize)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right pr-6">
                          <div className="flex items-center justify-end gap-1">
                            {job.status === 'completed' && job.downloadUrl && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-teal-600 hover:text-teal-700 hover:bg-teal-50"
                                onClick={() =>
                                  handleDownload(job.downloadUrl!)
                                }
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                            )}
                            {job.status === 'scheduled' && (
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                                  >
                                    <XCircle className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>
                                      Cancelar gravação
                                    </AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Tem certeza que deseja cancelar a
                                      gravação &ldquo;{job.title}&rdquo;? Esta
                                      ação não pode ser desfeita.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>
                                      Não, manter
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-amber-600 hover:bg-amber-700 text-white"
                                      onClick={() =>
                                        deleteMutation.mutate(job.id)
                                      }
                                    >
                                      Sim, cancelar
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                            {(job.status === 'failed' ||
                              job.status === 'cancelled' ||
                              job.status === 'completed') && (
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 text-red-500 hover:text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>
                                      Remover gravação
                                    </AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Tem certeza que deseja remover a
                                      gravação &ldquo;{job.title}&rdquo;? Esta
                                      ação não pode ser desfeita.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>
                                      Cancelar
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-red-600 hover:bg-red-700 text-white"
                                      onClick={() =>
                                        deleteMutation.mutate(job.id)
                                      }
                                    >
                                      Remover
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                          </div>
                        </TableCell>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ============================================================
// Dashboard Component
// ============================================================

function Dashboard() {
  const { data: jobs = [], isLoading } = useQuery({
    queryKey: ['jobs'],
    queryFn: fetchJobs,
    refetchInterval: 10000,
    staleTime: 5000,
  })

  return (
    <div className="min-h-screen flex flex-col bg-gray-50/50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <div className="bg-teal-600 p-2 rounded-lg shadow-sm">
            <Video className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 tracking-tight">
              MeetRecorder
            </h1>
            <p className="text-xs text-gray-500">
              Agente Autônomo de Gravação
            </p>
          </div>
          <div className="ml-auto">
            <Badge
              variant="outline"
              className="hidden sm:flex items-center gap-1 text-xs border-teal-200 text-teal-700 bg-teal-50"
            >
              <Cpu className="h-3 w-3" />
              {isLoading
                ? 'Conectando...'
                : jobs.length > 0
                ? `${jobs.filter((j) => j.status === 'recording' || j.status === 'connecting').length} ativa${jobs.filter((j) => j.status === 'recording' || j.status === 'connecting').length !== 1 ? 's' : ''}`
                : 'Online'}
            </Badge>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 container mx-auto px-4 py-6 space-y-6">
        {/* Stats Cards */}
        {isLoading ? <StatsSkeleton /> : <StatsCards jobs={jobs} />}

        {/* New Recording Form */}
        <NewRecordingForm />

        {/* Recordings Table */}
        <RecordingsTable jobs={jobs} isLoading={isLoading} />
      </main>

      {/* Footer */}
      <footer className="mt-auto bg-white border-t border-gray-200 py-4">
        <div className="container mx-auto px-4 text-center text-sm text-gray-500">
          MeetRecorder © 2025 — Agente Autônomo de Gravação de Reuniões
        </div>
      </footer>
    </div>
  )
}

// ============================================================
// Page Component (with Providers)
// ============================================================

export default function Home() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5000,
            retry: 1,
            refetchOnWindowFocus: true,
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
      <SonnerToaster
        position="top-right"
        richColors
        closeButton
        toastOptions={{
          duration: 4000,
        }}
      />
    </QueryClientProvider>
  )
}
