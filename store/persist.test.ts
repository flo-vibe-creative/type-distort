import { describe, expect, it } from 'vitest'
import type { EditorDocument, Layer } from '@/lib/document/types'
import { deserializeDocument, serializeDocument } from '@/store/persist'
import { parsePathData } from '@/lib/svg/pathData'
import { createWarpEffect } from '@/lib/warp/stack'

function vectorLayer(): Layer {
  return {
    id: 'v1',
    name: '글자',
    visible: true,
    locked: false,
    source: {
      kind: 'vector',
      shapes: [
        {
          commands: parsePathData('M 0 0 L 10 0 L 10 10 Z'),
          fill: '#123456',
          fillRule: 'evenodd',
          opacity: 0.8,
        },
      ],
      bounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    },
    transform: { x: 5, y: 6, scaleX: 1.5, scaleY: 2, rotation: 30 },
    warps: [createWarpEffect('bulge', 'fx-1')],
    letterSpacing: 0.25,
    fillOverride: '#ff00ff',
  }
}

function rasterLayer(): Layer {
  return {
    id: 'r1',
    name: '사진',
    visible: false,
    locked: false,
    source: {
      kind: 'raster',
      bitmap: null as unknown as ImageBitmap,
      width: 300,
      height: 200,
      scaledDown: true,
      blob: new Blob(['x'], { type: 'image/png' }),
    },
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    warps: [createWarpEffect('mesh', 'fx-1')],
    letterSpacing: 0,
    fillOverride: null,
  }
}

const document: EditorDocument = {
  canvas: {
    width: 800,
    height: 600,
    background: '#fafafa',
    image: null,
    imageFit: 'cover',
    imagePosition: { x: 0.5, y: 0.5 },
    backgroundHidden: true,
  },
  layers: [vectorLayer(), rasterLayer()],
}

describe('serializeDocument', () => {
  it('그림 데이터를 뺀 나머지를 그대로 담는다', () => {
    const stored = serializeDocument(document)
    expect(stored.canvas).toEqual(document.canvas)
    expect(stored.layers).toHaveLength(2)
    expect(stored.layers[0]).toMatchObject({ id: 'v1', name: '글자', visible: true })
  })

  it('이미지 레이어는 원본을 따로 보관할 열쇠만 남긴다', () => {
    const stored = serializeDocument(document)
    const raster = stored.layers[1]
    expect(raster.source.kind).toBe('raster')
    if (raster.source.kind !== 'raster') return
    expect(raster.source.imageKey).toBe('r1')
    expect('bitmap' in raster.source).toBe(false)
    expect('blob' in raster.source).toBe(false)
  })

  it('JSON으로 바꿔도 정보가 사라지지 않는다', () => {
    const stored = serializeDocument(document)
    expect(JSON.parse(JSON.stringify(stored))).toEqual(stored)
  })
})

describe('deserializeDocument', () => {
  it('벡터 레이어를 그대로 되살린다', () => {
    const restored = deserializeDocument(serializeDocument(document), {})
    expect(restored).not.toBeNull()
    expect(restored!.canvas).toEqual(document.canvas)
    expect(restored!.layers[0]).toEqual(document.layers[0])
  })

  it('되살릴 그림이 없는 이미지 레이어는 빼고 되살린다', () => {
    const restored = deserializeDocument(serializeDocument(document), {})
    expect(restored!.layers.map((l) => l.id)).toEqual(['v1'])
  })

  it('그림을 넘겨주면 이미지 레이어도 되살린다', () => {
    const bitmap = { width: 300, height: 200 } as unknown as ImageBitmap
    const blob = new Blob(['x'], { type: 'image/png' })
    const restored = deserializeDocument(serializeDocument(document), {
      r1: { bitmap, blob },
    })
    expect(restored!.layers).toHaveLength(2)
    const source = restored!.layers[1].source
    expect(source.kind).toBe('raster')
    if (source.kind !== 'raster') return
    expect(source.bitmap).toBe(bitmap)
    expect(source.width).toBe(300)
  })

  it('저장본이 망가져 있으면 되살리지 않는다', () => {
    expect(deserializeDocument(null, {})).toBeNull()
    expect(deserializeDocument({ version: 1 } as never, {})).toBeNull()
    expect(
      deserializeDocument({ version: 999, canvas: document.canvas, layers: [] } as never, {})
    ).toBeNull()
  })

  it('레이어 하나가 망가져 있어도 나머지는 살린다', () => {
    const stored = serializeDocument(document)
    const broken = { ...stored, layers: [{ id: 'x' } as never, ...stored.layers] }
    const restored = deserializeDocument(broken, {})
    expect(restored!.layers.map((l) => l.id)).toEqual(['v1'])
  })
})

describe('예전 저장본 되살리기', () => {
  it('저장한 뒤에 생긴 왜곡 값은 기본값으로 채운다', () => {
    const stored = serializeDocument(document)
    // 아크에 기준점·회전이 없던 시절의 저장본을 흉내낸다
    stored.layers[0].warps = undefined
    stored.layers[0].warp = { type: 'arc', params: { angle: 90, strength: 1 } } as never

    const restored = deserializeDocument(stored, {})
    const warp = restored!.layers[0].warps[0]
    expect(warp.type).toBe('arc')
    expect(warp.params).toMatchObject({ angle: 90, strength: 1, anchor: 0.5, baseline: 0.5, rotation: 0 })
  })

  it('저장본에 있던 값은 기본값에 덮이지 않는다', () => {
    const stored = serializeDocument(document)
    stored.layers[0].warps = undefined
    stored.layers[0].warp = { type: 'arc', params: { angle: 90, anchor: 0.2 } } as never
    const restored = deserializeDocument(stored, {})
    expect(restored!.layers[0].warps[0].params).toMatchObject({ anchor: 0.2 })
  })
})

describe('효과 목록 저장', () => {
  it('여러 효과와 켜짐 상태, 순서를 그대로 되살린다', () => {
    const layer = document.layers[0]
    const withStack = {
      ...document,
      layers: [
        {
          ...layer,
          warps: [
            createWarpEffect('mesh', 'fx-a'),
            { ...createWarpEffect('bulge', 'fx-b'), enabled: false },
          ],
        },
        ...document.layers.slice(1),
      ],
    }
    const restored = deserializeDocument(serializeDocument(withStack), {})
    const warps = restored!.layers[0].warps
    expect(warps.map((w) => [w.id, w.type, w.enabled])).toEqual([
      ['fx-a', 'mesh', true],
      ['fx-b', 'bulge', false],
    ])
  })

  it('효과 하나만 쓰던 예전 저장본은 효과 1개짜리 목록이 된다', () => {
    const stored = serializeDocument(document)
    stored.layers[0].warps = undefined
    stored.layers[0].warp = { type: 'mesh', params: createWarpEffect('mesh').params } as never
    const warps = deserializeDocument(stored, {})!.layers[0].warps
    expect(warps).toHaveLength(1)
    expect(warps[0].type).toBe('mesh')
    expect(warps[0].enabled).toBe(true)
    expect(typeof warps[0].id).toBe('string')
  })
})

describe('글자 레이어 저장', () => {
  it('직접 입력한 글자·폰트·굵기를 저장했다가 그대로 되살린다', () => {
    const layer = vectorLayer()
    if (layer.source.kind !== 'vector') throw new Error('vector expected')
    layer.source.text = { content: 'TYPE', family: 'godskin', weight: 900 }
    const document: EditorDocument = {
      canvas: deserializeDocument(serializeDocument({ canvas: emptyCanvas(), layers: [] }), {})!.canvas,
      layers: [layer],
    }
    const restored = deserializeDocument(JSON.parse(JSON.stringify(serializeDocument(document))), {})
    const source = restored!.layers[0].source
    expect(source.kind === 'vector' && source.text).toEqual({
      content: 'TYPE',
      family: 'godskin',
      weight: 900,
    })
  })

  it('알 수 없는 폰트의 글자 정보는 버리고 일반 벡터 레이어로 되살린다', () => {
    const stored = serializeDocument({ canvas: emptyCanvas(), layers: [vectorLayer()] })
    ;(stored.layers[0].source as { text?: unknown }).text = { content: 'A', family: 'comic', weight: 400 }
    const restored = deserializeDocument(stored, {})
    const source = restored!.layers[0].source
    expect(source.kind === 'vector' && source.text).toBeUndefined()
  })
})

function emptyCanvas(): EditorDocument['canvas'] {
  return {
    width: 100,
    height: 100,
    background: '#ffffff',
    image: null,
    imageFit: 'cover',
    imagePosition: { x: 0.5, y: 0.5 },
    backgroundHidden: false,
  }
}
