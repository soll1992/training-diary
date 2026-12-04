import type { TSetField } from '@/storage/workoutSets'

import { parseSetValue } from '@/storage/workoutSets'

const small = [
  'ноль',
  'один',
  'два',
  'три',
  'четыре',
  'пять',
  'шесть',
  'семь',
  'восемь',
  'девять',
  'десять',
  'одиннадцать',
  'двенадцать',
  'тринадцать',
  'четырнадцать',
  'пятнадцать',
  'шестнадцать',
  'семнадцать',
  'восемнадцать',
  'девятнадцать',
]
const tens = ['двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто']
const hundreds = ['сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот']

const parseWords = (text: string) => {
  const words = text.split(' ')
  const hundred = (hundreds.indexOf(words[0] ?? '') + 1) * 100
  const [first, second, ...extra] = hundred ? words.slice(1) : words
  if (!first) return hundred || undefined
  if (extra.length > 0) return

  const smallValue = small.indexOf(first)
  if (second === undefined && smallValue >= (hundred ? 1 : 0)) return hundred + smallValue

  const ten = tens.indexOf(first)
  const unit = second === undefined ? 0 : small.indexOf(second)
  if (ten === -1 || (second !== undefined && (unit < 1 || unit > 9))) return
  return hundred + (ten + 2) * 10 + unit
}

const parsePhraseValue = (field: TSetField, text: string) => {
  const words = parseWords(text)
  const normalized = words === undefined ? text.replace('.', ',') : String(words)
  return typeof parseSetValue(field, normalized) === 'number' ? normalized : undefined
}

export const parseSetPhrase = (phrase: string) => {
  const parts = phrase.trim().toLowerCase().replace(/\.$/u, '').trimEnd().replaceAll(/\s+/gu, ' ').split(' на ')
  const [weight, repetitions] = parts
  if (parts.length !== 2 || !weight || !repetitions) return

  const weightKg = parsePhraseValue('weightKg', weight)
  const reps = parsePhraseValue('reps', repetitions)
  return weightKg === undefined || reps === undefined ? undefined : { weightKg, reps }
}
