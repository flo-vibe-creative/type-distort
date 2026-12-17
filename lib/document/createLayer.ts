import { boundsOfCommands, mergeBounds, type Bounds } from '@/lib/geometry/bbox'
import type { Layer, TextSpec } from '@/lib/document/types'
import type { TextOutline } from '@/lib/text/outline'
import type { RasterSource } from '@/lib/raster/loadImage'
import type { ParsedSvg } from '@/lib/svg/parse'
import { createWarpEffect, nextWarpEffectId } from '@/lib/warp/stack'

let sequence = 0

function nextId(): string {
  sequence += 1
  return `layer-${Date.now().toString(36)}-${sequence}`
}

/**
 * 레이어를 그대로 베낀 새 레이어를 만든다 (붙여넣기용).
 *
 * 왜곡 값은 따로 떼어 베껴, 사본을 고쳐도 원본이 함께 바뀌지 않게 한다.
 * 그림 원본은 크기가 커서 함께 쓰지만, 그림 자체는 바뀌지 않으므로 문제가 없다.
 */
export function duplicateLayer(layer: Layer, offset: number): Layer {
  return {
    ...layer,
    id: nextId(),
    name: layer.name,
    transform: {
      ...layer.transform,
      x: layer.transform.x + offset,
      y: layer.transform.y + offset,
    },
    warps: layer.warps.map((warp) => ({
      ...warp,
      id: nextWarpEffectId(),
      params: structuredClone(warp.params),
    })) as Layer['warps'],
  }
}

/** 파일 이름에서 확장자를 떼어 레이어 이름으로 쓴다 */
export function layerNameFromFileName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '')
  return withoutExtension.trim() || '레이어'
}

/**
 * 파싱한 SVG를 레이어로 만든다.
 *
 * 왜곡은 도형이 실제로 차지하는 범위를 기준으로 걸리므로 아트보드의 빈 여백은 기준에서 뺀다.
 * 캔버스 위 어디에 놓을지는 스토어가 정하므로 여기서는 원점에 둔다.
 */
export function createVectorLayer(svg: ParsedSvg, fileName: string): Layer {
  let bounds: Bounds | null = null
  for (const shape of svg.shapes) {
    bounds = mergeBounds(bounds, boundsOfCommands(shape.commands))
  }
  const contentBounds: Bounds = bounds ?? { minX: 0, minY: 0, maxX: svg.width, maxY: svg.height }

  return {
    id: nextId(),
    name: layerNameFromFileName(fileName),
    visible: true,
    locked: false,
    source: { kind: 'vector', shapes: svg.shapes, bounds: contentBounds },
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    warps: [createWarpEffect('arc')],
    letterSpacing: 0,
    fillOverride: null,
  }
}

/** 불러온 이미지를 레이어로 만든다 */
export function createRasterLayer(image: RasterSource, fileName: string): Layer {
  return {
    id: nextId(),
    name: layerNameFromFileName(fileName),
    visible: true,
    locked: false,
    source: {
      kind: 'raster',
      bitmap: image.bitmap,
      width: image.width,
      height: image.height,
      scaledDown: image.scaledDown,
      blob: image.blob,
    },
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    warps: [createWarpEffect('arc')],
    letterSpacing: 0,
    fillOverride: null,
  }
}

/** 직접 입력한 글자로 레이어를 만든다. 레이어 이름은 입력한 글자를 따른다. */
export function createTextLayer(text: TextSpec, outline: TextOutline): Layer {
  return {
    id: nextId(),
    name: textLayerName(text.content),
    visible: true,
    locked: false,
    source: { kind: 'vector', shapes: outline.shapes, bounds: outline.bounds, text },
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    warps: [createWarpEffect('arc')],
    letterSpacing: 0,
    fillOverride: null,
  }
}

/** 글자 레이어의 이름 — 비어 있으면 '텍스트' */
export function textLayerName(content: string): string {
  return content.trim() || '텍스트'
}
