import { useEffect, useRef, useState } from 'react'

import { readExercisePhoto, writeExercisePhoto } from '@/storage/workoutDiary'

import styles from './ExercisePhoto.module.scss'
import { toPhotoJpeg } from './toPhotoJpeg'

type Props = { catalogId: string; name: string }
type TPhoto = { status: 'loading' | 'error' } | { status: 'ready'; image: Blob | null }

const loadPhoto = async (catalogId: string, signal: AbortSignal, update: (photo: TPhoto) => void) => {
  try {
    const record = await readExercisePhoto(catalogId)
    if (!signal.aborted) update({ status: 'ready', image: record?.image ?? null })
  } catch {
    if (!signal.aborted) update({ status: 'error' })
  }
}

export const ExercisePhoto = ({ catalogId, name }: Props) => {
  const [photo, setPhoto] = useState<TPhoto>({ status: 'loading' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const lifecycle = useRef<AbortSignal>(null)
  const picker = useRef<HTMLInputElement>(null)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const preview = useRef<HTMLImageElement>(null)
  const image = photo.status === 'ready' ? photo.image : null

  useEffect(() => {
    const controller = new AbortController()
    lifecycle.current = controller.signal
    void loadPhoto(catalogId, controller.signal, setPhoto)
    return () => controller.abort()
  }, [catalogId])

  useEffect(() => {
    if (!image || !preview.current) return

    const url = URL.createObjectURL(image)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [image])

  const changePhoto = async (file: File | null) => {
    const signal = lifecycle.current
    if (photo.status !== 'ready' || saving || !signal) return
    setSaving(true)
    setError('')

    try {
      const prepared = file ? await toPhotoJpeg(file).catch(() => null) : null
      signal.throwIfAborted()
      if (file && !prepared) {
        setError('Не удалось открыть фото. Выберите другое изображение.')
      } else {
        await writeExercisePhoto(catalogId, prepared)
        signal.throwIfAborted()
        setPhoto({ status: 'ready', image: prepared })
      }
    } catch {
      if (!signal.aborted) setError(file ? 'Не удалось сохранить фото.' : 'Не удалось удалить фото.')
    }

    if (!signal.aborted) setSaving(false)
  }

  if (photo.status === 'loading') return <p className={styles.progress}>Загружаем фото…</p>
  if (photo.status === 'error') {
    return (
      <div className={styles.photo}>
        <p role="alert" className={styles.error}>
          Не удалось загрузить фото.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => {
              const signal = lifecycle.current
              if (!signal) return
              setPhoto({ status: 'loading' })
              void loadPhoto(catalogId, signal, setPhoto)
            }}
          >
            Повторить загрузку фото
          </button>
        </div>
      </div>
    )
  }

  const chooseLabel = image ? 'Заменить фото' : 'Добавить фото'

  return (
    <div className={styles.photo}>
      {image ? <img ref={preview} className={styles.image} alt={`Фото упражнения «${name}»`} /> : null}
      <div className={styles.actions}>
        <input
          hidden
          ref={picker}
          type="file"
          aria-label="Файл фото"
          accept="image/*,.heic,.heif"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void changePhoto(file)
          }}
        />
        <button
          type="button"
          ref={pickerButton}
          aria-disabled={saving}
          onClick={() => {
            if (!saving) picker.current?.click()
          }}
        >
          {chooseLabel}
        </button>
        {image ? (
          <button
            type="button"
            aria-disabled={saving}
            onClick={() => {
              if (saving) return
              pickerButton.current?.focus()
              void changePhoto(null)
            }}
          >
            Удалить фото
          </button>
        ) : null}
      </div>
      {saving ? <p className={styles.progress}>Сохраняем изменения фото…</p> : null}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
