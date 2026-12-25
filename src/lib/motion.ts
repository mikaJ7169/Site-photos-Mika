import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/** Valeurs partagées avec les tokens --motion-* de styles.css. */
export const MOTION = {
  micro: 140,
  fast: 180,
  viewExit: 160,
  viewEnter: 240,
  panelExit: 180,
  shared: 380,
  sharedExit: 300,
  flip: 300,
  easeOut: 'cubic-bezier(.2,.75,.2,1)',
  easeInOut: 'cubic-bezier(.4,0,.2,1)',
  easeIn: 'cubic-bezier(.4,0,1,1)',
} as const

export type MotionPhase = 'idle' | 'exiting' | 'entering'

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function motionDuration(duration: number) {
  return prefersReducedMotion() ? 0 : duration
}

/** Garde un overlay monté pendant sa sortie et annule ce délai s’il rouvre. */
export function usePresence(open: boolean, exitDuration: number, onExited: () => void) {
  const [visible, setVisible] = useState(open)
  const [exiting, setExiting] = useState(false)
  const mountedRef = useRef(open)
  const onExitedRef = useRef(onExited)
  onExitedRef.current = onExited

  useEffect(() => {
    let timer = 0
    if (open) {
      mountedRef.current = true
      setVisible(true)
      setExiting(false)
    } else if (mountedRef.current) {
      setExiting(true)
      timer = window.setTimeout(() => {
        mountedRef.current = false
        setVisible(false)
        setExiting(false)
        onExitedRef.current()
      }, motionDuration(exitDuration))
    }
    return () => window.clearTimeout(timer)
  }, [open, exitDuration])

  return { visible, exiting }
}

interface SwapResult<T, E extends HTMLElement> {
  ref: RefObject<E | null>
  current: T
  phase: MotionPhase
}

/**
 * Remplace une valeur après une courte sortie, puis anime son entrée.
 * Les clics rapides ne conservent que le dernier objectif ; une inversion
 * repart des styles calculés au lieu de réinitialiser brutalement l’opacité.
 */
export function useAnimatedSwap<T, E extends HTMLElement>(
  value: T,
  exitDuration: number = MOTION.viewExit,
  enterDuration: number = MOTION.viewEnter,
  axis: 'x' | 'y' = 'y',
  direction: 1 | -1 = 1,
): SwapResult<T, E> {
  const ref = useRef<E>(null)
  const [current, setCurrent] = useState(value)
  const [phase, setPhase] = useState<MotionPhase>('idle')
  const currentRef = useRef(value)
  const targetRef = useRef(value)
  const phaseRef = useRef<MotionPhase>('idle')
  const directionRef = useRef(direction)
  const optionsRef = useRef({ exitDuration, enterDuration, axis })
  const animationRef = useRef<Animation | null>(null)
  const mountedRef = useRef(false)
  const previousValueRef = useRef(value)
  const enterPendingRef = useRef(false)
  directionRef.current = direction
  optionsRef.current = { exitDuration, enterDuration, axis }

  const updatePhase = useCallback((next: MotionPhase) => {
    phaseRef.current = next
    if (mountedRef.current) setPhase(next)
  }, [])

  const clearInlineStyles = useCallback(() => {
    const element = ref.current
    element?.style.removeProperty('opacity')
    element?.style.removeProperty('transform')
  }, [])

  const cancelAnimation = useCallback((preserve = true) => {
    const animation = animationRef.current
    animationRef.current = null
    if (!animation) return
    const element = ref.current
    if (element && preserve) {
      const computed = getComputedStyle(element)
      element.style.opacity = computed.opacity
      element.style.transform = computed.transform
    }
    animation.cancel()
  }, [])

  const distance = useCallback((amount: number) => {
    const sign = directionRef.current
    return optionsRef.current.axis === 'x' ? `translateX(${amount * sign}px)` : `translateY(${amount}px)`
  }, [])

  const runEnter = useCallback((fromCurrent: boolean) => {
    const element = ref.current
    const { enterDuration: duration } = optionsRef.current
    if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) {
      cancelAnimation(false)
      clearInlineStyles()
      updatePhase('idle')
      return
    }
    const computed = getComputedStyle(element)
    const from = fromCurrent
      ? { opacity: computed.opacity, transform: computed.transform }
      : { opacity: '0', transform: distance(-8) }
    cancelAnimation()
    clearInlineStyles()
    updatePhase('entering')
    const animation = element.animate([from, { opacity: '1', transform: 'translate(0, 0)' }], {
      duration: motionDuration(duration),
      easing: MOTION.easeOut,
      fill: 'both',
    })
    animationRef.current = animation
    animation.onfinish = () => {
      if (animationRef.current !== animation) return
      animationRef.current = null
      animation.cancel()
      clearInlineStyles()
      updatePhase('idle')
    }
  }, [cancelAnimation, clearInlineStyles, distance, updatePhase])

  const runExit = useCallback(() => {
    const target = targetRef.current
    const element = ref.current
    const unchanged = Object.is(target, currentRef.current)
    if (prefersReducedMotion() || !element || typeof element.animate !== 'function') {
      cancelAnimation(false)
      clearInlineStyles()
      enterPendingRef.current = false
      if (!unchanged) {
        currentRef.current = target
        if (mountedRef.current) setCurrent(target)
      }
      updatePhase('idle')
      return
    }
    if (phaseRef.current === 'exiting') {
      if (unchanged) runEnter(true)
      return
    }
    if (unchanged && phaseRef.current === 'idle') return

    const computed = getComputedStyle(element)
    const from = { opacity: computed.opacity, transform: computed.transform }
    cancelAnimation()
    clearInlineStyles()
    updatePhase('exiting')
    const animation = element.animate([from, { opacity: '0', transform: distance(6) }], {
      duration: motionDuration(optionsRef.current.exitDuration),
      easing: MOTION.easeIn,
      fill: 'forwards',
    })
    animationRef.current = animation
    animation.onfinish = () => {
      if (animationRef.current !== animation) return
      const latest = targetRef.current
      if (Object.is(latest, currentRef.current)) {
        runEnter(true)
        return
      }
      currentRef.current = latest
      enterPendingRef.current = true
      if (mountedRef.current) setCurrent(latest)
      updatePhase('entering')
    }
  }, [cancelAnimation, clearInlineStyles, distance, runEnter, updatePhase])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      cancelAnimation(false)
    }
  }, [cancelAnimation])

  useEffect(() => {
    targetRef.current = value
    if (Object.is(previousValueRef.current, value)) return
    previousValueRef.current = value
    runExit()
  }, [value, runExit])

  useLayoutEffect(() => {
    if (!enterPendingRef.current) return
    enterPendingRef.current = false
    runEnter(false)
  }, [current, runEnter])

  return { ref, current, phase }
}

interface FlipRect {
  left: number
  top: number
  width: number
  height: number
}

function rectangleOf(element: HTMLElement): FlipRect {
  const rect = element.getBoundingClientRect()
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
}

/** Anime uniquement transform/opacity lors des changements de grille. */
export function useFlip(root: RefObject<HTMLElement | null>, dependency: string, disabled = false) {
  const rectanglesRef = useRef(new Map<string, FlipRect>())
  const animationsRef = useRef(new Map<string, Animation>())
  const initializedRef = useRef(false)

  useLayoutEffect(() => {
    const container = root.current
    if (!container) return
    const nodes = new Map([...container.querySelectorAll<HTMLElement>('[data-flip-id]')].map((node) => [node.dataset.flipId ?? '', node]))

    if (disabled || prefersReducedMotion() || !initializedRef.current) {
      for (const animation of animationsRef.current.values()) animation.cancel()
      animationsRef.current.clear()
      rectanglesRef.current = disabled ? new Map() : new Map([...nodes].map(([id, node]) => [id, rectangleOf(node)]))
      initializedRef.current = !disabled
      return
    }

    for (const [id, animation] of animationsRef.current) {
      const node = nodes.get(id)
      if (node) rectanglesRef.current.set(id, rectangleOf(node))
      animation.cancel()
    }
    animationsRef.current.clear()

    const nextRectangles = new Map([...nodes].map(([id, node]) => [id, rectangleOf(node)]))
    const nextAnimations = new Map<string, Animation>()
    for (const [id, node] of nodes) {
      const previous = rectanglesRef.current.get(id)
      const next = nextRectangles.get(id)
      if (!next) continue
      if (!previous) {
        const animation = node.animate([{ opacity: '0' }, { opacity: '1' }], { duration: motionDuration(MOTION.fast), easing: MOTION.easeOut })
        nextAnimations.set(id, animation)
        continue
      }
      const deltaX = previous.left - next.left
      const deltaY = previous.top - next.top
      const scaleX = next.width ? previous.width / next.width : 1
      const scaleY = next.height ? previous.height / next.height : 1
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1 && Math.abs(scaleX - 1) < .01 && Math.abs(scaleY - 1) < .01) continue
      const animation = node.animate([
        { transformOrigin: 'top left', transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})` },
        { transformOrigin: 'top left', transform: 'translate(0, 0) scale(1, 1)' },
      ], { duration: motionDuration(MOTION.flip), easing: MOTION.easeInOut })
      nextAnimations.set(id, animation)
    }
    rectanglesRef.current = nextRectangles
    animationsRef.current = nextAnimations
  }, [dependency, disabled, root])

  useEffect(() => () => {
    for (const animation of animationsRef.current.values()) animation.cancel()
  }, [])
}
