export const setFields = {
  weightKg: { label: 'Вес, кг', inputMode: 'decimal', error: 'Введите неотрицательный вес.' },
  reps: { label: 'Повторы', inputMode: 'numeric', error: 'Введите целое положительное число повторов.' },
} as const
