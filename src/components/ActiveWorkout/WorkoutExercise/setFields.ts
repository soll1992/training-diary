export const setFields = {
  weightKg: { label: 'Вес, кг', inputMode: 'numeric', error: 'Введите целый неотрицательный вес.' },
  reps: { label: 'Повторы', inputMode: 'numeric', error: 'Введите целое положительное число повторов.' },
} as const
