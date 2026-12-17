import type { Bounds } from '@/lib/geometry/bbox'
import type { VectorShape } from '@/lib/svg/parse'
import type { FontFamily } from '@/lib/text/fonts'
import type { WarpEffect } from '@/lib/warp/stack'

/** 왜곡과 별개인 레이어의 배치 값 */
export interface LayerTransform {
  /** 캔버스 위에서의 위치 (왜곡 결과의 왼쪽 위 기준) */
  x: number
  y: number
  /** 가로 확대율 — 모서리를 잡아 자유롭게 늘릴 수 있도록 축마다 따로 둔다 */
  scaleX: number
  scaleY: number
  /** 도 단위 회전 */
  rotation: number
}

/** 툴 안에서 직접 입력한 글자 — 이 값으로 언제든 윤곽선을 다시 만든다 */
export interface TextSpec {
  content: string
  family: FontFamily
  weight: number
}

export interface VectorLayerSource {
  kind: 'vector'
  shapes: VectorShape[]
  /** 도형이 실제로 차지하는 범위. 왜곡의 기준 영역이 된다. */
  bounds: Bounds
  /** 직접 입력한 글자 레이어일 때만 있다. 가져온 SVG에는 없다. */
  text?: TextSpec
}

export interface RasterLayerSource {
  kind: 'raster'
  bitmap: ImageBitmap
  width: number
  height: number
  /** 텍스처 한계를 넘어 자동으로 줄였는지 */
  scaledDown: boolean
  /** 새로고침 후 되살리기 위해 들고 있는 원본 파일 */
  blob: Blob
}

export type LayerSource = VectorLayerSource | RasterLayerSource

export interface Layer {
  id: string
  name: string
  visible: boolean
  /** 잠근 레이어는 대지에서 고르거나 옮길 수 없다 (보이기는 그대로) */
  locked: boolean
  source: LayerSource
  transform: LayerTransform
  /** 위에서부터 차례로 적용하는 왜곡 효과들 */
  warps: WarpEffect[]
  /**
   * 글자 사이 간격. 글자 높이에 대한 비율이며 0이면 원본 그대로.
   * 이미지 레이어에는 글자 단위가 없어 쓰이지 않는다.
   */
  letterSpacing: number
  /**
   * 글자 색을 덮어쓴다. null이면 원본 SVG의 색을 그대로 쓴다.
   * 이미지 레이어에는 쓰이지 않는다.
   */
  fillOverride: string | null
}

/** 배경 이미지를 캔버스에 맞추는 방식 */
export type CanvasImageFit = 'cover' | 'contain' | 'stretch'

/** 캔버스 배경으로 깔아 둔 이미지 */
export interface CanvasImage {
  bitmap: ImageBitmap
  /** 새로고침 후 되살리기 위해 들고 있는 원본 파일 */
  blob: Blob
  width: number
  height: number
}

export interface CanvasSettings {
  width: number
  height: number
  /** 골라 둔 배경색 */
  background: string
  /** 배경 이미지. 색 위에 덮인다. */
  image: CanvasImage | null
  imageFit: CanvasImageFit
  /**
   * 채우기일 때 이미지를 어디에 맞출지 (0~1). 0.5면 가운데.
   * 넘치는 양 안에서만 움직이므로 어디에 두든 여백이 생기지 않는다.
   */
  imagePosition: { x: number; y: number }
  /**
   * 배경을 잠시 감춘다. 켜면 색과 이미지가 모두 보이지 않아 투명해지지만,
   * 골라 둔 값은 그대로 남아 있어 끄면 곧바로 되돌아온다.
   */
  backgroundHidden: boolean
}

export interface EditorDocument {
  canvas: CanvasSettings
  /** 뒤에 있는 것이 위에 그려진다 (레이어 패널은 뒤집어 보여준다) */
  layers: Layer[]
}

/** 왜곡이 적용될 원본 영역의 크기 */
export function sourceSize(source: LayerSource): { width: number; height: number } {
  if (source.kind === 'raster') {
    return { width: source.width, height: source.height }
  }
  return {
    width: source.bounds.maxX - source.bounds.minX,
    height: source.bounds.maxY - source.bounds.minY,
  }
}
