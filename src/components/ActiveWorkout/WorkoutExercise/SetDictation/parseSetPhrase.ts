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
const pairSeparator = /(?<!\p{L})(?:на|[xх])(?!\p{L})|[×*]/u
const weightUnit = /(?<!\p{L})(?:кг|кило|килограмм(?:а|ов)?)$/u
const repetitionsUnit = /(?<!\p{L})(?:раза?|повтор(?:а|ов|ы|ение|ения|ений)?)$/u
const halfSuffix = ' с половиной'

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
  const withoutUnit = text
    .trim()
    .replace(field === 'weightKg' ? weightUnit : repetitionsUnit, '')
    .trimEnd()
  const half = field === 'weightKg' && withoutUnit.endsWith(halfSuffix)
  const whole = half ? withoutUnit.slice(0, -halfSuffix.length) : withoutUnit
  const words = parseWords(whole)
  const numeric = words === undefined ? whole.replaceAll(/\s*([.,])\s*/gu, '$1').replace('.', ',') : String(words)
  const value = half ? `${numeric},5` : numeric
  return typeof parseSetValue(field, value) === 'number' ? value : undefined
}

export const parseSetPhrase = (phrase: string) => {
  const parts = phrase
    .trim()
    .toLowerCase()
    .replace(/[.!?…]+$/u, '')
    .replaceAll(/\s+/gu, ' ')
    .split(pairSeparator)
  const [weight, repetitions] = parts
  if (parts.length !== 2 || !weight || !repetitions) return

  const weightKg = parsePhraseValue('weightKg', weight)
  const reps = parsePhraseValue('reps', repetitions)
  return weightKg === undefined || reps === undefined ? undefined : { weightKg, reps }
}
