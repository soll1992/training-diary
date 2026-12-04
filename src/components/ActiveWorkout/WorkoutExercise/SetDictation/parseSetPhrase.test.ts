import { describe, expect, it } from 'vitest'

import { parseSetPhrase } from './parseSetPhrase'

describe('Разбор фразы для подхода', () => {
  it.each([
    ['сорок на десять', '40', '10'],
    ['40 на 10', '40', '10'],
    ['42,5 на 10', '42,5', '10'],
    ['  Сто сорок два   на   десять. ', '142', '10'],
    ['Ноль на 1', '0', '1'],
  ])('разбирает «%s»', (phrase, weightKg, reps) => {
    expect(parseSetPhrase(phrase)).toStrictEqual({ weightKg, reps })
  })

  it.each(['40 на 10 или 12', '40 на 10 на 12', 'двадцать пятнадцать на десять', '40 на 0', '40 на 2,5', '-40 на 10'])(
    'отклоняет «%s»',
    (phrase) => {
      expect(parseSetPhrase(phrase)).toBeUndefined()
    },
  )
})
