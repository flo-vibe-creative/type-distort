import { describe, expect, it } from 'vitest'
import { CHEVRON_DEFAULT, chevronProfile, warpChevron } from '@/lib/warp/chevron'

/** 가로로 긴 글자 */
const ctx = { width: 600, height: 100 }

describe('warpChevron', () => {
  it('기본값에서는 원본 좌표를 그대로 돌려준다', () => {
    const p = warpChevron(0.3, 0.7, CHEVRON_DEFAULT, ctx)
    expect(p.x).toBeCloseTo(180, 6)
    expect(p.y).toBeCloseTo(70, 6)
  })

  it('접힘선에서 폭이 가운데로 모이고, 위아래 끝은 그대로다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 0.5 }
    expect(warpChevron(0, 0.5, params, ctx).x).toBeCloseTo(150, 6)
    expect(warpChevron(1, 0.5, params, ctx).x).toBeCloseTo(450, 6)
    expect(warpChevron(0, 0, params, ctx).x).toBeCloseTo(0, 6)
    expect(warpChevron(1, 1, params, ctx).x).toBeCloseTo(600, 6)
  })

  it('왼쪽은 오른쪽으로, 오른쪽은 왼쪽으로 마주 꺾인다 (한쪽으로 쏠리지 않는다)', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 0.6 }
    for (const v of [0.2, 0.5, 0.8]) {
      const left = warpChevron(0.2, v, params, ctx).x - 0.2 * ctx.width
      const right = warpChevron(0.8, v, params, ctx).x - 0.8 * ctx.width
      expect(left).toBeGreaterThan(0)
      expect(right).toBeCloseTo(-left, 6)
    }
  })

  it('가운데에서 멀수록 더 크게 꺾인다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 0.5 }
    const shift = (u: number) => warpChevron(u, 0.5, params, ctx).x - u * ctx.width
    expect(shift(0)).toBeGreaterThan(shift(0.25))
    expect(shift(0.25)).toBeGreaterThan(shift(0.45))
  })

  it('음수면 바깥으로 벌어진다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: -0.5 }
    expect(warpChevron(0, 0.5, params, ctx).x).toBeCloseTo(-150, 6)
  })

  it('한 점으로 사라지지 않게 꺾임 정도에 한계가 있다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 5 }
    expect(warpChevron(0, 0.5, params, ctx).x).toBeCloseTo(300 - 300 * 0.1, 6)
  })

  it('세로 위치는 건드리지 않는다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 0.8, axis: 0.3 }
    for (const v of [0, 0.3, 0.9]) {
      expect(warpChevron(0.6, v, params, ctx).y).toBeCloseTo(v * ctx.height, 6)
    }
  })

  it('접힘선 위치를 옮기면 그 높이에서 가장 많이 모인다', () => {
    const params = { ...CHEVRON_DEFAULT, amount: 1, axis: 0.25 }
    expect(chevronProfile(params, 0.25)).toBeCloseTo(1, 6)
    expect(chevronProfile(params, 0.125)).toBeCloseTo(0.5, 6)
    expect(chevronProfile(params, 0.625)).toBeCloseTo(0.5, 6)
  })

  it('끝에서 접힘선까지 곧게 늘어난다 (뾰족한 V)', () => {
    expect(chevronProfile(CHEVRON_DEFAULT, 0.25)).toBeCloseTo(0.5, 6)
    expect(chevronProfile(CHEVRON_DEFAULT, 0.5)).toBeCloseTo(1, 6)
    expect(chevronProfile(CHEVRON_DEFAULT, 0)).toBeCloseTo(0, 6)
  })

  it('글자 상자 바깥은 끝과 같아 꺾임이 커지지 않는다', () => {
    expect(chevronProfile(CHEVRON_DEFAULT, -0.5)).toBeCloseTo(0, 6)
    expect(chevronProfile(CHEVRON_DEFAULT, 1.4)).toBeCloseTo(0, 6)
  })
})
