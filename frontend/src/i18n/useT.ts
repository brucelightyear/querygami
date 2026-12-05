import { useStore } from '../state/store'
import { MESSAGES, type Messages } from './messages'

/** Strings of the current interface language. */
export function useT(): Messages {
  return MESSAGES[useStore((s) => s.locale)]
}
