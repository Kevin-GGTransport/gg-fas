import * as React from "react"

const MOBILE_BREAKPOINT = 768
const getServerSnapshot = () => false

export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const query = `(max-width: ${breakpoint - 1}px)`
  const subscribe = React.useCallback((onChange: () => void) => {
    const mql = window.matchMedia(query)
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [query])
  const getSnapshot = React.useCallback(() => window.matchMedia(query).matches, [query])
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
