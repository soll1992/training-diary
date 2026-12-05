import { useRef, useState } from 'react'

import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'
import type { TDiaryBackup } from '@/storage/diaryBackup'

import { compactLargeExercisePhoto } from '@/components/ActiveWorkout/WorkoutExercise/ExercisePhoto'
import { exportDiaryBackup, parseDiaryBackup } from '@/storage/diaryBackup'

import styles from './BackupPage.module.scss'

type Props = { diary: Pick<TWorkoutDiaryController, 'load' | 'write' | 'restoreBackup'> }
type TStatus = { kind: 'busy' | 'error' | 'success'; message: string }

const downloadBackup = (json: string) => {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `training-diary-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

export const BackupPage = ({ diary }: Props) => {
  const [status, setStatus] = useState<TStatus | null>(null)
  const [fileName, setFileName] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const candidate = useRef<TDiaryBackup>(null)
  const unavailable = diary.load.status === 'loading' || diary.write.status === 'saving' || status?.kind === 'busy'

  const exportBackup = async () => {
    setStatus({ kind: 'busy', message: 'Готовим резервную копию…' })
    try {
      downloadBackup(await exportDiaryBackup(compactLargeExercisePhoto))
      setStatus({ kind: 'success', message: 'Копия готова. Проверьте загрузки браузера.' })
    } catch {
      setStatus({ kind: 'error', message: 'Не удалось экспортировать дневник. Попробуйте ещё раз.' })
    }
  }

  const prepareImport = async (file: File) => {
    setFileName(file.name)
    setStatus({ kind: 'busy', message: 'Проверяем резервную копию…' })
    const json = await file.text().catch(() => null)
    if (json === null) {
      setStatus({ kind: 'error', message: 'Не удалось прочитать файл.' })
      return
    }
    try {
      candidate.current = await parseDiaryBackup(json)
      setStatus(null)
      dialog.current?.showModal()
    } catch (error) {
      candidate.current = null
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Не удалось прочитать файл.' })
    }
  }

  const importBackup = async (backup: TDiaryBackup) => {
    setStatus({ kind: 'busy', message: 'Восстанавливаем дневник…' })
    try {
      await diary.restoreBackup(backup)
      setStatus({ kind: 'success', message: 'Дневник восстановлен из резервной копии.' })
    } catch {
      setStatus({ kind: 'error', message: 'Не удалось восстановить дневник. Попробуйте импортировать файл снова.' })
    }
  }

  return (
    <div className={styles.page}>
      <h1 id="page-title">Резервная копия</h1>
      <section aria-labelledby="backup-export-title">
        <h2 id="backup-export-title">Экспорт</h2>
        <p>Скачайте JSON-файл с тренировками, каталогом и фотографиями. Крупные фото уменьшаются при экспорте.</p>
        <button type="button" className={styles.button} disabled={unavailable} onClick={exportBackup}>
          Скачать резервную копию
        </button>
      </section>
      <section aria-labelledby="backup-import-title">
        <h2 id="backup-import-title">Импорт</h2>
        <p>Выберите JSON-файл резервной копии, чтобы восстановить дневник.</p>
        <button
          type="button"
          className={styles.button}
          aria-disabled={unavailable}
          onClick={() => {
            if (!unavailable) picker.current?.click()
          }}
        >
          Выбрать JSON-файл
        </button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="Файл резервной копии"
          hidden
          onChange={({ currentTarget }) => {
            const file = currentTarget.files?.[0]
            currentTarget.value = ''
            if (file && !unavailable) void prepareImport(file)
          }}
        />
      </section>
      <output>{status?.kind === 'error' ? null : status?.message}</output>
      {status?.kind === 'error' ? <p role="alert">{status.message}</p> : null}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="backup-confirm-title"
        aria-describedby="backup-confirm-description"
        onClose={({ currentTarget }) => {
          const backup = candidate.current
          candidate.current = null
          const confirmed = currentTarget.returnValue === 'replace'
          currentTarget.returnValue = ''
          if (confirmed && backup) void importBackup(backup)
        }}
      >
        <h1 id="backup-confirm-title">Заменить дневник?</h1>
        <p id="backup-confirm-description">
          Импорт заменит все локальные данные дневника, включая активную тренировку, историю, каталог и фото.
        </p>
        <p className={styles.fileName}>{fileName}</p>
        <form method="dialog" className={styles.actions}>
          <button type="submit" className={styles.button} value="cancel">
            Отмена
          </button>
          <button type="submit" className={styles.replace} value="replace">
            Заменить дневник
          </button>
        </form>
      </dialog>
    </div>
  )
}
