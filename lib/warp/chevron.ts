import type { WarpFn } from '@/lib/warp/types'

export interface ChevronParams {
  /**
   * 꺾임 정도. 접힘선에서 글자 폭이 가운데로 얼마나 모이는지 (0 = 그대로, 0.9 = 거의 한 점).
   * 왼쪽 절반은 '>', 오른쪽 절반은 '<' 모양으로 가운데를 향해 꺾인다.
   * 음수면 반대로 바깥으로 벌어진다.
   */
  amount: number
  /** 접힘선 높이 (0 = 맨 위, 1 = 맨 아래) */
  axis: number
}

export const CHEVRON_DEFAULT: ChevronParams = {
  amount: 0,
  axis: 0.5,
}

/** 접힘선이 위아래 끝에 바짝 붙어도 나눗셈이 터지지 않게 한다 */
export const CHEVRON_AXIS_MIN = 0.05
export const CHEVRON_AXIS_MAX = 0.95

export function chevronAxis(params: ChevronParams): number {
  const axis = Number.isFinite(params.axis) ? params.axis : 0.5
  return Math.min(CHEVRON_AXIS_MAX, Math.max(CHEVRON_AXIS_MIN, axis))
}

/**
 * 세로 위치 v에서 얼마나 모이는지 (접힘선에서 1, 위아래 끝에서 0, 그 사이는 곧게).
 * 글자 상자 바깥(v < 0, v > 1)은 끝과 같게 두어 꺾임이 커지지 않게 한다.
 */
export function chevronProfile(params: ChevronParams, v: number): number {
  const axis = chevronAxis(params)
  const t = Math.min(1, Math.max(0, v))
  return t < axis ? t / axis : (1 - t) / (1 - axis)
}

/** 꺾임 정도의 한계 — 1이면 접힘선에서 글자가 한 점으로 사라진다 */
export const CHEVRON_AMOUNT_MIN = -1
export const CHEVRON_AMOUNT_MAX = 0.9

export function chevronAmount(params: ChevronParams): number {
  const amount = Number.isFinite(params.amount) ? params.amount : 0
  return Math.min(CHEVRON_AMOUNT_MAX, Math.max(CHEVRON_AMOUNT_MIN, amount))
}

/**
 * 수평 접힘선을 기준으로 글자 폭을 가운데로 모아 꺾는다.
 *
 * 접힘선에서 폭이 가장 많이 줄고 위아래 끝은 그대로라, 가운데에서 멀수록 크게 꺾인다.
 * 왼쪽과 오른쪽이 가운데를 향해 마주 꺾이므로 한쪽으로 쏠리지 않는다.
 * 세로 위치는 건드리지 않는다.
 */
export const warpChevron: WarpFn<ChevronParams> = (u, v, params, ctx) => {
  const squeeze = chevronAmount(params) * chevronProfile(params, v)
  return {
    x: (0.5 + (u - 0.5) * (1 - squeeze)) * ctx.width,
    y: v * ctx.height,
  }
}
