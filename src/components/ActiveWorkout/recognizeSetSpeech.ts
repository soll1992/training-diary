type TSpeechResult = {
  isFinal: boolean
  [index: number]: { transcript: string } | undefined
}

type TSpeechEvents = {
  result: Event & { resultIndex: number; results: ArrayLike<TSpeechResult> }
  error: Event & { error: string }
  end: Event
  nomatch: Event
}

type TSpeechRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  addEventListener: <T extends keyof TSpeechEvents>(
    event: T,
    listener: (event: TSpeechEvents[T]) => void,
    options: AddEventListenerOptions,
  ) => void
  start: () => void
  abort: () => void
}

type TSpeechConstructor = new () => TSpeechRecognition

export type TSpeechOutcome =
  | { status: 'recognized'; transcript: string }
  | { status: 'error'; message: string; canRetry: boolean }

const noSpeech = 'Речь не распознана. Попробуйте ещё раз или введите значения вручную.'
const unavailable = 'Браузер не поддерживает голосовой ввод. Введите значения вручную.'
const failed = 'Не удалось распознать речь. Попробуйте ещё раз или введите значения вручную.'
const sessionTimeoutMs = 20_000

const recognitionErrors = new Map([
  ['not-allowed', 'Нет доступа к микрофону. Проверьте разрешение в браузере или введите значения вручную.'],
  ['service-not-allowed', 'Служба распознавания недоступна. Проверьте настройки Siri или введите значения вручную.'],
  ['audio-capture', 'Микрофон недоступен. Проверьте подключение или введите значения вручную.'],
  ['network', 'Сервис распознавания не отвечает. Проверьте подключение к сети или введите значения вручную.'],
  ['language-not-supported', 'Распознавание русского языка недоступно. Введите значения вручную.'],
  ['no-speech', noSpeech],
])

export const recognizeSetSpeech = (resolve: (outcome: TSpeechOutcome) => void) => {
  const speechGlobal: typeof globalThis & {
    SpeechRecognition?: TSpeechConstructor
    webkitSpeechRecognition?: TSpeechConstructor
  } = globalThis
  const Recognition = speechGlobal.SpeechRecognition ?? speechGlobal.webkitSpeechRecognition
  const fail = (message: string, canRetry: boolean) => resolve({ status: 'error', message, canRetry })
  if (!Recognition) {
    fail(unavailable, false)
    return
  }

  let recognition: TSpeechRecognition
  try {
    recognition = new Recognition()
  } catch {
    fail(failed, true)
    return
  }
  recognition.lang = 'ru-RU'
  recognition.continuous = false
  recognition.interimResults = false
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const timeout = setTimeout(() => {
    if (listeners.signal.aborted) return
    listeners.abort()
    recognition.abort()
    fail('Микрофон не получил фразу вовремя. Попробуйте ещё раз или введите значения вручную.', true)
  }, sessionTimeoutMs)
  const cleanup = () => {
    clearTimeout(timeout)
    listeners.abort()
  }
  const cancel = () => {
    if (listeners.signal.aborted) return
    cleanup()
    recognition.abort()
  }
  const finish = (outcome: TSpeechOutcome) => {
    if (listeners.signal.aborted) return
    cleanup()
    resolve(outcome)
  }
  const noMatch = () => finish({ status: 'error', message: noSpeech, canRetry: true })

  const handleResult = ({ resultIndex, results }: TSpeechEvents['result']) => {
    const result = results[resultIndex]
    if (!result?.isFinal) return
    const transcript = result[0]?.transcript.trim()
    if (transcript) finish({ status: 'recognized', transcript })
    else noMatch()
  }
  const handleError = ({ error }: TSpeechEvents['error']) =>
    finish({ status: 'error', message: recognitionErrors.get(error) ?? failed, canRetry: true })
  recognition.addEventListener('result', handleResult, options)
  recognition.addEventListener('error', handleError, options)
  recognition.addEventListener('end', noMatch, options)
  recognition.addEventListener('nomatch', noMatch, options)

  try {
    recognition.start()
  } catch {
    finish({ status: 'error', message: failed, canRetry: true })
  }
  return cancel
}
