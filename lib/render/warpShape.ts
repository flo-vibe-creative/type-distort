import type { Bounds } from '@/lib/geometry/bbox'
import { flattenPath, type Subpath } from '@/lib/svg/flatten'
import type { PathCommand } from '@/lib/svg/pathData'
import { serializeSubpaths } from '@/lib/svg/serialize'
import { applyWarpStack, type WarpStack } from '@/lib/warp/stack'
import type { Point } from '@/lib/warp/types'

/** 화면에서 이 정도 어긋나면 눈에 띈다고 보는 기준 (px) */
const SCREEN_TOLERANCE = 0.35
/** 드래그 중에는 이 배수만큼 거칠게 쪼개 반응 속도를 지킨다 */
const DRAGGING_FACTOR = 8
/** 확대를 아무리 해도 이보다 잘게 쪼개지 않는다 (점이 폭발하는 것을 막는다) */
const MIN_TOLERANCE = 0.002

/**
 * 원본 좌표계에서 얼마나 잘게 쪼갤지 정한다.
 * 화면 배율과 레이어 확대율을 모두 반영해, 확대할수록 곡선이 각져 보이지 않게 한다.
 */
export function toleranceForZoom(zoom: number, layerScale: number, dragging: boolean): number {
  const screenScale = Math.max(1e-6, zoom * layerScale)
  const base = SCREEN_TOLERANCE / screenScale
  return Math.max(MIN_TOLERANCE, dragging ? base * DRAGGING_FACTOR : base)
}

/**
 * 경로를 점열로 편 뒤 각 점을 왜곡 함수에 통과시킨다.
 * 결과는 기준 영역의 왼쪽 위를 원점으로 하는 좌표다.
 */
export function warpPointsOf(
  commands: readonly PathCommand[],
  bounds: Bounds,
  warps: WarpStack,
  tolerance: number
): Subpath[] {
  const width = bounds.maxX - bounds.minX
  const height = bounds.maxY - bounds.minY
  // 폭이나 높이가 0이면 정규화할 수 없으므로 왜곡 없이 원점으로만 옮긴다
  if (width <= 0 || height <= 0) {
    return flattenPath(commands, tolerance).map((subpath) => ({
      closed: subpath.closed,
      points: subpath.points.map((p) => ({ x: p.x - bounds.minX, y: p.y - bounds.minY })),
    }))
  }

  const context = { width, height }
  const warp = (point: Point): Point =>
    applyWarpStack(
      warps,
      (point.x - bounds.minX) / width,
      (point.y - bounds.minY) / height,
      context
    )
  return flattenPath(commands, tolerance).map((subpath) => ({
    closed: subpath.closed,
    points: warpPolyline(subpath.points, subpath.closed, warp, Math.max(tolerance, MIN_TOLERANCE)),
  }))
}

/** 곧은 선 하나를 이보다 잘게 나누지 않는다 (2^깊이 조각까지) */
const MAX_SPLIT_DEPTH = 10
/** 꺾인 자리를 놓치지 않도록 한 조각 안에서 살펴보는 자리 */
const PROBES = [0.25, 0.5, 0.75]

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

/**
 * 점열의 각 선분을 왜곡하면서, 왜곡 뒤에 휘는 선분은 필요한 만큼 쪼갠다.
 *
 * 글자의 곧은 획은 양 끝점 두 개뿐이라, 끝점만 옮기면 그 사이에서 꺾이거나 휘어야 할
 * 자리가 직선으로 이어져 버린다. 선분 안쪽 몇 자리를 왜곡해 보고, 양 끝을 이은 직선에서
 * 허용 오차보다 벗어나면 반으로 나눠 다시 살핀다. 왜곡이 없거나 선분을 그대로 옮기는
 * 왜곡이면 점이 늘지 않는다.
 */
function warpPolyline(
  points: readonly Point[],
  closed: boolean,
  warp: (point: Point) => Point,
  tolerance: number
): Point[] {
  if (points.length === 0) return []
  const out: Point[] = []
  const warped = points.map(warp)
  const segmentCount = closed ? points.length : points.length - 1
  for (let index = 0; index < points.length; index++) {
    out.push(warped[index])
    if (index >= segmentCount) continue
    const next = (index + 1) % points.length
    splitSegment(points[index], points[next], warped[index], warped[next], warp, tolerance, 0, out)
  }
  return out
}

/** 선분 a→b의 안쪽 점들을 out에 넣는다 (양 끝점은 넣지 않는다) */
function splitSegment(
  a: Point,
  b: Point,
  warpedA: Point,
  warpedB: Point,
  warp: (point: Point) => Point,
  tolerance: number,
  depth: number,
  out: Point[]
): void {
  if (depth >= MAX_SPLIT_DEPTH) return
  const bends = PROBES.some((t) => {
    const actual = warp(lerp(a, b, t))
    const straight = lerp(warpedA, warpedB, t)
    return Math.hypot(actual.x - straight.x, actual.y - straight.y) > tolerance
  })
  if (!bends) return
  const middle = lerp(a, b, 0.5)
  const warpedMiddle = warp(middle)
  splitSegment(a, middle, warpedA, warpedMiddle, warp, tolerance, depth + 1, out)
  out.push(warpedMiddle)
  splitSegment(middle, b, warpedMiddle, warpedB, warp, tolerance, depth + 1, out)
}

/** 왜곡한 결과를 SVG path의 `d` 문자열로 만든다 */
export function warpCommandsToPathData(
  commands: readonly PathCommand[],
  bounds: Bounds,
  warps: WarpStack,
  tolerance: number
): string {
  return serializeSubpaths(warpPointsOf(commands, bounds, warps, tolerance))
}
