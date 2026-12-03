import { openDB } from 'idb'

import type { IDiarySchema, TDiaryStoreName } from './diaryTransactions'

import { createReadScope, createWriteScope } from './diaryTransactions'

const databaseName = 'training-diary'
const databaseVersion = 1

type TReadScope = ReturnType<typeof createReadScope>
type TWriteScope = ReturnType<typeof createWriteScope>

type TTransaction = {
  done: Promise<void>
  abort: () => void
}

const finishTransaction = async <TResult>(tx: TTransaction, run: () => Promise<TResult>): Promise<TResult> => {
  const settled = Promise.allSettled([tx.done])

  try {
    const result = await run()
    await tx.done

    return result
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // IndexedDB уже могла прервать транзакцию из-за ошибки запроса.
    }

    await settled
    throw error
  }
}

export const openDiaryDatabase = async (name = databaseName) => {
  const database = await openDB<IDiarySchema>(name, databaseVersion, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('catalog', { keyPath: 'id' })
        db.createObjectStore('photos', { keyPath: 'catalogId' })
        db.createObjectStore('activeWorkout')
        db.createObjectStore('history', { keyPath: 'id' })
      }
    },
    blocking: () => database.close(),
  })

  return {
    close: () => database.close(),
    // Внутри callback ожидаем только запросы этой транзакции. IndexedDB может завершить её при ожидании внешней операции.
    read: <TName extends TDiaryStoreName, TResult>(
      stores: readonly TName[],
      run: (scope: Pick<TReadScope, TName>) => Promise<TResult>,
    ) => {
      const tx = database.transaction<readonly TDiaryStoreName[]>(stores)

      return finishTransaction(tx, () => run(createReadScope(tx)))
    },
    // Подготовьте данные до вызова. Все запросы внутри callback должны использовать переданный scope.
    transaction: <TName extends TDiaryStoreName, TResult>(
      stores: readonly TName[],
      run: (scope: Pick<TWriteScope, TName>) => Promise<TResult>,
    ) => {
      const tx = database.transaction<readonly TDiaryStoreName[], 'readwrite'>(stores, 'readwrite')

      return finishTransaction(tx, () => run(createWriteScope(tx)))
    },
  }
}
