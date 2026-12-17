import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Layer } from '@/lib/document/types'
import { COALESCE_MS, DEFAULT_CANVAS, HISTORY_LIMIT, useEditorStore } from '@/store/editorStore'
import { createWarpEffect } from '@/lib/warp/stack'

let counter = 0

function fakeLayer(name: string, width = 100, height = 50): Layer {
  counter += 1
  return {
    id: `test-${counter}`,
    name,
    visible: true,
    locked: false,
    source: {
      kind: 'vector',
      shapes: [],
      bounds: { minX: 0, minY: 0, maxX: width, maxY: height },
    },
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    warps: [createWarpEffect('arc', `fx-${counter}`)],
    letterSpacing: 0,
    fillOverride: null,
  }
}

const store = () => useEditorStore.getState()

beforeEach(() => {
  useEditorStore.getState().reset()
})

describe('레이어 추가', () => {
  it('추가한 레이어가 바로 선택된다', () => {
    const layer = fakeLayer('WOW')
    store().addLayers([layer])
    expect(store().document.layers).toHaveLength(1)
    expect(store().selectedLayerIds).toEqual([layer.id])
  })

  it('캔버스 가운데에 놓는다', () => {
    store().addLayers([fakeLayer('WOW', 100, 50)])
    const { transform } = store().document.layers[0]
    expect(transform.x).toBe((DEFAULT_CANVAS.width - 100) / 2)
    expect(transform.y).toBe((DEFAULT_CANVAS.height - 50) / 2)
  })

  it('이어서 추가한 레이어는 정확히 겹치지 않게 조금씩 어긋나 쌓인다', () => {
    store().addLayers([fakeLayer('A', 100, 50)])
    store().addLayers([fakeLayer('B', 100, 50)])
    const [a, b] = store().document.layers
    expect(b.transform.x).toBeGreaterThan(a.transform.x)
    expect(b.transform.y).toBeGreaterThan(a.transform.y)
  })

  it('여러 개를 한 번에 넣으면 순서대로 쌓이고 넣은 것들이 모두 선택된다', () => {
    const layers = [fakeLayer('A'), fakeLayer('B'), fakeLayer('C')]
    store().addLayers(layers)
    expect(store().document.layers.map((l) => l.name)).toEqual(['A', 'B', 'C'])
    expect(store().selectedLayerIds).toEqual(layers.map((l) => l.id))
  })
})

describe('레이어 목록 다루기', () => {
  it('삭제하면 목록에서 빠지고 선택이 다른 레이어로 넘어간다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().removeLayers([b.id])
    expect(store().document.layers.map((l) => l.id)).toEqual([a.id])
    expect(store().selectedLayerIds).toEqual([a.id])
  })

  it('마지막 레이어를 지우면 선택이 비워진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().removeLayers([a.id])
    expect(store().selectedLayerIds).toEqual([])
  })

  it('골라 둔 레이어 여러 개를 한 번에 지운다', () => {
    const [a, b, c] = [fakeLayer('A'), fakeLayer('B'), fakeLayer('C')]
    store().addLayers([a, b, c])
    store().removeLayers([a.id, c.id])
    expect(store().document.layers.map((l) => l.name)).toEqual(['B'])
  })

  it('숨기기를 켜고 끌 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().toggleLayerVisibility(a.id)
    expect(store().document.layers[0].visible).toBe(false)
    store().toggleLayerVisibility(a.id)
    expect(store().document.layers[0].visible).toBe(true)
  })

  it('위로 보내면 목록에서 뒤로 가 더 위에 그려진다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().reorderLayer(a.id, 'up')
    expect(store().document.layers.map((l) => l.name)).toEqual(['B', 'A'])
  })

  it('맨 위에서 더 위로 보내도 순서가 그대로다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().reorderLayer(b.id, 'up')
    expect(store().document.layers.map((l) => l.name)).toEqual(['A', 'B'])
  })

  it('아래로 보내면 목록에서 앞으로 간다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().reorderLayer(b.id, 'down')
    expect(store().document.layers.map((l) => l.name)).toEqual(['B', 'A'])
  })
})

describe('배치와 왜곡 수정', () => {
  it('배치 값을 부분적으로 바꾼다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateTransform(a.id, { rotation: 30 })
    expect(store().document.layers[0].transform.rotation).toBe(30)
    expect(store().document.layers[0].transform.scaleX).toBe(1)
  })

  it('가로세로 확대율을 따로 바꿀 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateTransform(a.id, { scaleX: 2 })
    expect(store().document.layers[0].transform.scaleX).toBe(2)
    expect(store().document.layers[0].transform.scaleY).toBe(1)
  })

  it('확대율이 0이 되지 않게 막되 뒤집기(음수)는 허용한다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateTransform(a.id, { scaleX: 0 })
    expect(Math.abs(store().document.layers[0].transform.scaleX)).toBeGreaterThan(0)
    store().updateTransform(a.id, { scaleX: -2 })
    expect(store().document.layers[0].transform.scaleX).toBe(-2)
  })

  it('왜곡 종류를 바꾸면 그 효과의 기본값으로 초기화된다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 90 })
    store().setWarpEffectType(a.id, a.warps[0].id, 'bulge')
    expect(store().document.layers[0].warps[0].type).toBe('bulge')
    store().setWarpEffectType(a.id, a.warps[0].id, 'arc')
    expect(store().document.layers[0].warps[0].params).toMatchObject({ angle: 0 })
  })

  it('왜곡 파라미터를 부분적으로 바꾼다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 45 })
    expect(store().document.layers[0].warps[0].params).toMatchObject({ angle: 45, strength: 1 })
  })

  it('없는 레이어를 수정해도 아무 일도 일어나지 않는다', () => {
    store().addLayers([fakeLayer('A')])
    const before = store().document
    store().updateTransform('없는-id', { rotation: 10 })
    expect(store().document).toBe(before)
  })
})

describe('화면 이동과 확대', () => {
  it('확대 배율은 정해진 범위를 벗어나지 않는다', () => {
    store().setZoom(1000)
    expect(store().viewport.zoom).toBeLessThanOrEqual(64)
    store().setZoom(0)
    expect(store().viewport.zoom).toBeGreaterThan(0)
  })

  it('화면을 밀면 이동 값이 쌓인다', () => {
    store().panBy(10, -5)
    store().panBy(5, 5)
    expect(store().viewport.panX).toBe(15)
    expect(store().viewport.panY).toBe(0)
  })
})

describe('레이어 선택', () => {
  it('여러 개를 골라 둘 수 있다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().selectLayers([a.id, b.id])
    expect(store().selectedLayerIds).toEqual([a.id, b.id])
  })

  it('Shift로 누르듯 하나씩 더하고 뺀다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().selectLayers([a.id])
    store().toggleLayerSelection(b.id)
    expect(store().selectedLayerIds).toEqual([a.id, b.id])
    store().toggleLayerSelection(a.id)
    expect(store().selectedLayerIds).toEqual([b.id])
  })

  it('선택이 바뀌면 골라 둔 조작점도 비워진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().setWarpHandleSelection(['mesh-1'])
    store().selectLayers([a.id])
    expect(store().selectedWarpHandles).toEqual([])
  })
})

describe('여러 레이어 함께 옮기기', () => {
  it('한 번에 여러 레이어의 배치를 바꾼다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().updateTransforms({ [a.id]: { x: 10 }, [b.id]: { x: 20, y: 5 } })
    expect(store().document.layers[0].transform.x).toBe(10)
    expect(store().document.layers[1].transform).toMatchObject({ x: 20, y: 5 })
  })

  it('함께 옮긴 것도 되돌리기 한 단계로 묶인다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    const before = store().document.layers.map((l) => l.transform.x)

    store().beginGesture()
    for (let step = 1; step <= 5; step += 1) {
      store().updateTransforms({ [a.id]: { x: before[0] + step }, [b.id]: { x: before[1] + step } })
    }
    store().endGesture()

    store().undo()
    expect(store().document.layers.map((l) => l.transform.x)).toEqual(before)
  })

  it('빈 목록을 넘기면 아무 일도 일어나지 않는다', () => {
    store().addLayers([fakeLayer('A')])
    const snapshot = store().document
    store().updateTransforms({})
    expect(store().document).toBe(snapshot)
  })
})

describe('내용에 맞춰 자르기', () => {
  it('보이는 레이어 전체에 맞춰 캔버스를 줄이고 레이어를 그만큼 옮긴다', () => {
    const a = fakeLayer('A', 100, 50)
    store().addLayers([a])
    store().updateTransform(a.id, { x: 300, y: 200 })
    store().fitCanvasToContent()

    expect(store().document.canvas).toMatchObject({ width: 100, height: 50 })
    expect(store().document.layers[0].transform).toMatchObject({ x: 0, y: 0 })
  })

  it('여백을 주면 그만큼 넉넉하게 자른다', () => {
    const a = fakeLayer('A', 100, 50)
    store().addLayers([a])
    store().fitCanvasToContent(20)
    expect(store().document.canvas).toMatchObject({ width: 140, height: 90 })
    expect(store().document.layers[0].transform).toMatchObject({ x: 20, y: 20 })
  })

  it('숨긴 레이어는 세지 않는다', () => {
    const [a, b] = [fakeLayer('A', 100, 50), fakeLayer('B', 400, 300)]
    store().addLayers([a, b])
    store().toggleLayerVisibility(b.id)
    store().fitCanvasToContent()
    expect(store().document.canvas).toMatchObject({ width: 100, height: 50 })
  })

  it('보이는 레이어가 없으면 아무것도 바꾸지 않는다', () => {
    const before = store().document
    store().fitCanvasToContent()
    expect(store().document).toBe(before)
  })
})

describe('되돌리기 / 다시하기', () => {
  it('처음에는 되돌릴 것도 다시 할 것도 없다', () => {
    expect(store().canUndo()).toBe(false)
    expect(store().canRedo()).toBe(false)
  })

  it('레이어를 추가한 뒤 되돌리면 없던 상태로 간다', () => {
    store().addLayers([fakeLayer('A')])
    expect(store().canUndo()).toBe(true)
    store().undo()
    expect(store().document.layers).toHaveLength(0)
    store().redo()
    expect(store().document.layers).toHaveLength(1)
  })

  it('여러 단계를 순서대로 거슬러 간다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    vi.useFakeTimers()
    store().updateTransform(a.id, { x: 10 })
    // 같은 값을 연달아 바꾸면 합쳐지므로, 따로 기록되도록 충분히 쉬었다가 바꾼다
    vi.advanceTimersByTime(COALESCE_MS + 100)
    store().updateTransform(a.id, { x: 20 })
    vi.useRealTimers()

    store().undo()
    expect(store().document.layers[0].transform.x).toBe(10)
    store().undo()
    expect(store().document.layers[0].transform.x).not.toBe(10)
    store().redo()
    expect(store().document.layers[0].transform.x).toBe(10)
  })

  it('되돌린 뒤 새로 고치면 다시 할 것이 사라진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().updateTransform(a.id, { x: 10 })
    store().undo()
    store().updateTransform(a.id, { x: 99 })
    expect(store().canRedo()).toBe(false)
  })

  it('드래그 한 번은 되돌리기 한 단계로 묶인다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    const before = store().document.layers[0].transform.x

    store().beginGesture()
    for (let step = 1; step <= 20; step += 1) {
      store().updateTransform(a.id, { x: before + step })
    }
    store().endGesture()

    store().undo()
    expect(store().document.layers[0].transform.x).toBe(before)
  })

  it('되돌리기 기록은 정해진 단계 수까지만 쌓인다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    vi.useFakeTimers()
    for (let step = 0; step < HISTORY_LIMIT + 20; step += 1) {
      store().updateTransform(a.id, { x: step })
      vi.advanceTimersByTime(COALESCE_MS + 100)
    }
    vi.useRealTimers()
    expect(store().past.length).toBe(HISTORY_LIMIT)
  })

  it('저장본을 되살리면 되돌리기 기록은 비워진다', () => {
    store().addLayers([fakeLayer('A')])
    store().replaceDocument({
      canvas: {
        width: 10,
        height: 10,
        background: '#ffffff',
        image: null,
        imageFit: 'cover',
        imagePosition: { x: 0.5, y: 0.5 },
        backgroundHidden: false,
      },
      layers: [],
    })
    expect(store().canUndo()).toBe(false)
    expect(store().document.canvas.width).toBe(10)
  })
})

describe('자간', () => {
  it('레이어마다 자간을 따로 둔다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().setLetterSpacing(a.id, 0.4)
    expect(store().document.layers[0].letterSpacing).toBe(0.4)
    expect(store().document.layers[1].letterSpacing).toBe(0)
  })

  it('숫자가 아닌 값이 들어오면 0으로 되돌린다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().setLetterSpacing(a.id, Number.NaN)
    expect(store().document.layers[0].letterSpacing).toBe(0)
  })

  it('자간 변경도 되돌릴 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().setLetterSpacing(a.id, 0.5)
    store().undo()
    expect(store().document.layers[0].letterSpacing).toBe(0)
  })
})

describe('왜곡 조작점 선택', () => {
  it('처음에는 골라 둔 점이 없다', () => {
    expect(store().selectedWarpHandles).toEqual([])
  })

  it('여러 점을 골라 둘 수 있다', () => {
    store().setWarpHandleSelection(['mesh-5', 'mesh-6'])
    expect(store().selectedWarpHandles).toEqual(['mesh-5', 'mesh-6'])
  })

  it('레이어를 바꾸면 골라 둔 점이 비워진다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().setWarpHandleSelection(['mesh-5'])
    store().selectLayers([a.id])
    expect(store().selectedWarpHandles).toEqual([])
  })

  it('효과를 바꾸면 조작점 자체가 달라지므로 선택이 비워진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().setWarpHandleSelection(['mesh-5'])
    store().setWarpEffectType(a.id, a.warps[0].id, 'perspective')
    expect(store().selectedWarpHandles).toEqual([])
  })

  it('선택을 비우는 것은 되돌리기에 쌓이지 않는다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    const stepsBefore = store().past.length
    store().setWarpHandleSelection(['mesh-5'])
    store().clearWarpHandleSelection()
    expect(store().past.length).toBe(stepsBefore)
  })
})

describe('점 편집 상태', () => {
  it('처음에는 점 편집 중이 아니다', () => {
    expect(store().editingWarpLayerId).toBeNull()
  })

  it('점 편집에 들어가면 그 레이어만 골라진다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().beginWarpEditing(b.id)
    expect(store().editingWarpLayerId).toBe(b.id)
    expect(store().selectedLayerIds).toEqual([b.id])
  })

  it('같은 레이어를 다시 고르는 것은 편집 상태를 깨지 않는다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().beginWarpEditing(a.id)
    store().selectLayers([a.id])
    expect(store().editingWarpLayerId).toBe(a.id)
  })

  it('다른 레이어로 넘어가면 점 편집에서 빠져나온다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().beginWarpEditing(a.id)
    store().selectLayers([b.id])
    expect(store().editingWarpLayerId).toBeNull()
  })

  it('나가면 골라 둔 점도 함께 비워진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().beginWarpEditing(a.id)
    store().setWarpHandleSelection(['mesh-1', 'mesh-2'])
    store().endWarpEditing()
    expect(store().editingWarpLayerId).toBeNull()
    expect(store().selectedWarpHandles).toEqual([])
  })

  it('레이어를 지우면 점 편집도 끝난다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().beginWarpEditing(a.id)
    store().removeLayers([a.id])
    expect(store().editingWarpLayerId).toBeNull()
  })
})

describe('캔버스 배경', () => {
  it('배경색을 바꾼다', () => {
    store().setCanvasBackground('#ff0000')
    expect(store().document.canvas.background).toBe('#ff0000')
  })

  it('투명하게 감췄다가 되돌려도 골라 둔 색과 이미지가 그대로 남는다', () => {
    const image = {
      bitmap: null as unknown as ImageBitmap,
      blob: new Blob(),
      width: 10,
      height: 10,
    }
    store().setCanvasBackground('#ff0000')
    store().setCanvasImage(image)

    store().setBackgroundHidden(true)
    expect(store().document.canvas.backgroundHidden).toBe(true)
    expect(store().document.canvas.background).toBe('#ff0000')
    expect(store().document.canvas.image).toBe(image)

    store().setBackgroundHidden(false)
    expect(store().document.canvas.backgroundHidden).toBe(false)
  })

  it('배경 이미지를 넣고 뺄 수 있다', () => {
    const image = {
      bitmap: null as unknown as ImageBitmap,
      blob: new Blob(),
      width: 100,
      height: 50,
    }
    store().setCanvasImage(image)
    expect(store().document.canvas.image).toBe(image)
    store().setCanvasImage(null)
    expect(store().document.canvas.image).toBeNull()
  })

  it('맞춤 방식을 바꾼다', () => {
    expect(store().document.canvas.imageFit).toBe('cover')
    store().setCanvasImageFit('contain')
    expect(store().document.canvas.imageFit).toBe('contain')
  })

  it('배경 변경도 되돌릴 수 있다', () => {
    const before = store().document.canvas.background
    store().setCanvasBackground('#123456')
    store().undo()
    expect(store().document.canvas.background).toBe(before)
  })
})

describe('레이어 색 덮어쓰기', () => {
  it('색을 지정하고 원래대로 되돌린다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    expect(store().document.layers[0].fillOverride).toBeNull()
    store().setLayerFill(a.id, '#3f3fff')
    expect(store().document.layers[0].fillOverride).toBe('#3f3fff')
    store().setLayerFill(a.id, null)
    expect(store().document.layers[0].fillOverride).toBeNull()
  })

  it('색 변경도 되돌릴 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().setLayerFill(a.id, '#ff0000')
    store().undo()
    expect(store().document.layers[0].fillOverride).toBeNull()
  })
})

describe('되돌리기 안전장치', () => {
  it('조작 시작만 알려지고 끝이 오지 않아도 되돌리기가 기록을 다시 켠다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])

    // 끌기를 시작했다가 끝을 알리지 못한 상태
    store().beginGesture()
    store().updateTransform(a.id, { x: 50 })
    expect(store().historyPaused).toBe(true)

    store().undo()
    expect(store().historyPaused).toBe(false)

    // 이후 변경이 다시 기록되어 되돌릴 수 있다
    const x = store().document.layers[0].transform.x
    store().updateTransform(a.id, { x: x + 10 })
    store().undo()
    expect(store().document.layers[0].transform.x).toBe(x)
  })
})

describe('배경 이미지 위치', () => {
  it('기본은 가운데다', () => {
    expect(store().document.canvas.imagePosition).toEqual({ x: 0.5, y: 0.5 })
  })

  it('위치를 바꾸고 되돌릴 수 있다', () => {
    store().setCanvasImagePosition({ x: 0, y: 1 })
    expect(store().document.canvas.imagePosition).toEqual({ x: 0, y: 1 })
    store().undo()
    expect(store().document.canvas.imagePosition).toEqual({ x: 0.5, y: 0.5 })
  })
})

describe('연달아 바꾼 값은 되돌리기 한 단계로 합친다', () => {
  // 브라우저에 따라 슬라이더를 끄는 동안 누름·뗌 신호가 오지 않을 수 있어,
  // 신호 없이도 같은 값을 연달아 바꾸면 한 단계로 묶여야 한다.
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-15T00:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const arcLayer = () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    return a
  }
  const angleOf = () =>
    (store().document.layers[0].warps[0].params as unknown as { angle: number }).angle

  it('슬라이더를 끄듯 각도를 잘게 여러 번 바꿔도 한 번에 되돌아간다', () => {
    const a = arcLayer()
    for (let angle = 2; angle <= 120; angle += 2) {
      store().updateWarpParams(a.id, a.warps[0].id, { angle })
      vi.advanceTimersByTime(16)
    }
    expect(angleOf()).toBe(120)

    store().undo()
    expect(angleOf()).toBe(0)
  })

  it('한참 쉬었다가 다시 바꾸면 따로 한 단계가 된다', () => {
    const a = arcLayer()
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 60 })
    vi.advanceTimersByTime(3000)
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 120 })

    store().undo()
    expect(angleOf()).toBe(60)
    store().undo()
    expect(angleOf()).toBe(0)
  })

  it('다른 값을 바꾸면 따로 기록한다', () => {
    const a = arcLayer()
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 90 })
    store().updateWarpParams(a.id, a.warps[0].id, { baseline: 1 })

    store().undo()
    expect(angleOf()).toBe(90)
  })

  it('다른 레이어를 바꾸면 따로 기록한다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 90 })
    store().updateWarpParams(b.id, b.warps[0].id, { angle: 45 })

    store().undo()
    const params = (id: string) =>
      store().document.layers.find((l) => l.id === id)!.warps[0].params as unknown as { angle: number }
    expect(params(a.id).angle).toBe(90)
    expect(params(b.id).angle).toBe(0)
  })

  it('되돌린 직후에 바꾼 값은 앞의 단계에 섞이지 않는다', () => {
    const a = arcLayer()
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 90 })
    store().undo()
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 30 })

    store().undo()
    expect(angleOf()).toBe(0)
  })

  it('중간에 다른 종류의 작업이 끼면 사슬이 끊긴다', () => {
    const a = arcLayer()
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 40 })
    store().toggleLayerVisibility(a.id)
    store().toggleLayerVisibility(a.id)
    store().updateWarpParams(a.id, a.warps[0].id, { angle: 80 })

    store().undo()
    expect(angleOf()).toBe(40)
  })

  it('자간·글자 색·위치 미세 이동도 연달아 바꾸면 한 단계다', () => {
    const a = arcLayer()
    for (const spacing of [0.1, 0.2, 0.3, 0.4]) store().setLetterSpacing(a.id, spacing)
    store().undo()
    expect(store().document.layers[0].letterSpacing).toBe(0)

    const x = store().document.layers[0].transform.x
    for (let step = 1; step <= 10; step += 1) {
      store().updateTransforms({ [a.id]: { x: x + step } })
    }
    store().undo()
    expect(store().document.layers[0].transform.x).toBe(x)
  })
})

describe('왜곡 효과 겹쳐 쓰기', () => {
  const layerWith = () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    return a
  }
  const warps = () => store().document.layers[0].warps

  it('효과를 더하면 목록 끝에 붙고 펼쳐진다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'bulge')
    store().addWarpEffect(a.id, 'bulge')
    expect(warps().map((w) => w.type)).toEqual(['arc', 'bulge', 'bulge'])
    expect(new Set(warps().map((w) => w.id)).size).toBe(3)
    expect(store().activeWarpId).toBe(warps()[2].id)
  })

  it('순서를 바꾸고, 끝에서는 더 가지 않는다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'mesh')
    const meshId = warps()[1].id
    store().moveWarpEffect(a.id, meshId, 'up')
    expect(warps().map((w) => w.type)).toEqual(['mesh', 'arc'])
    const before = store().past.length
    store().moveWarpEffect(a.id, meshId, 'up')
    expect(warps().map((w) => w.type)).toEqual(['mesh', 'arc'])
    expect(store().past.length).toBe(before)
  })

  it('끄고 켜고 지울 수 있고, 되돌리기로 돌아온다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'perspective')
    const id = warps()[1].id
    store().toggleWarpEffect(a.id, id)
    expect(warps()[1].enabled).toBe(false)
    store().removeWarpEffect(a.id, id)
    expect(warps()).toHaveLength(1)
    store().undo()
    expect(warps()).toHaveLength(2)
    expect(warps()[1].enabled).toBe(false)
  })

  it('값은 고른 효과에만 들어간다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'arc')
    const secondId = warps()[1].id
    store().updateWarpParams(a.id, secondId, { angle: 45 })
    expect(warps()[0].params).toMatchObject({ angle: 0 })
    expect(warps()[1].params).toMatchObject({ angle: 45 })
  })

  it('초기화하면 목록은 두고 값만 기본값으로 돌아간다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'bulge')
    store().updateWarpParams(a.id, warps()[0].id, { angle: 90 })
    store().updateWarpParams(a.id, warps()[1].id, { strength: 0.5 })
    store().resetWarpEffects(a.id)
    expect(warps().map((w) => w.type)).toEqual(['arc', 'bulge'])
    expect(warps()[0].params).toMatchObject({ angle: 0 })
    expect(warps()[1].params).toMatchObject({ strength: 0 })
  })

  it('다른 효과를 펼치면 골라 둔 조작점이 비워진다', () => {
    const a = layerWith()
    store().addWarpEffect(a.id, 'mesh')
    store().setWarpHandleSelection(['mesh-5'])
    store().setActiveWarp(warps()[0].id)
    expect(store().selectedWarpHandles).toEqual([])
  })
})

describe('레이어 복사·붙여넣기와 이름 바꾸기', () => {
  it('복사한 레이어를 어긋나게 붙여넣고 붙인 것을 고른다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    const before = store().document.layers[0]
    store().copyLayers([before.id])
    store().pasteLayers()

    const layers = store().document.layers
    expect(layers).toHaveLength(2)
    expect(layers[1].id).not.toBe(before.id)
    expect(layers[1].name).toBe(before.name)
    expect(layers[1].transform.x).toBe(before.transform.x + 24)
    expect(layers[1].transform.y).toBe(before.transform.y + 24)
    expect(store().selectedLayerIds).toEqual([layers[1].id])
  })

  it('사본의 왜곡은 따로 떨어져 원본이 함께 바뀌지 않는다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    const source = store().document.layers[0]
    store().copyLayers([source.id])
    store().pasteLayers()

    const copy = store().document.layers[1]
    expect(copy.warps[0].id).not.toBe(source.warps[0].id)
    store().updateWarpParams(copy.id, copy.warps[0].id, { angle: 90 })
    expect(store().document.layers[0].warps[0].params).toMatchObject({ angle: 0 })
    expect(store().document.layers[1].warps[0].params).toMatchObject({ angle: 90 })
  })

  it('여러 번 붙여넣으면 계속 어긋나게 쌓인다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    const x = store().document.layers[0].transform.x
    store().copyLayers([a.id])
    store().pasteLayers()
    store().pasteLayers()

    const layers = store().document.layers
    expect(layers).toHaveLength(3)
    expect(layers[1].transform.x).toBe(x + 24)
    expect(layers[2].transform.x).toBe(x + 48)
  })

  it('복사해 둔 것이 없으면 붙여넣어도 아무 일도 없다', () => {
    const before = store().past.length
    store().pasteLayers()
    expect(store().document.layers).toHaveLength(0)
    expect(store().past.length).toBe(before)
  })

  it('붙여넣기는 되돌릴 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().copyLayers([a.id])
    store().pasteLayers()
    store().undo()
    expect(store().document.layers).toHaveLength(1)
  })

  it('이름을 바꾸고, 빈 이름은 예전 이름을 지킨다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().renameLayer(a.id, '  제목 글자  ')
    expect(store().document.layers[0].name).toBe('제목 글자')
    store().renameLayer(a.id, '   ')
    expect(store().document.layers[0].name).toBe('제목 글자')
    store().undo()
    expect(store().document.layers[0].name).toBe('A')
  })
})

describe('레이어 잠금', () => {
  it('잠그면 고를 수 없고, 골라 둔 상태였다면 선택에서 빠진다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().selectLayers([a.id])
    expect(store().selectedLayerIds).toEqual([a.id])

    store().toggleLayerLock(a.id)
    expect(store().document.layers[0].locked).toBe(true)
    expect(store().selectedLayerIds).toEqual([])

    store().selectLayers([a.id])
    expect(store().selectedLayerIds).toEqual([])
  })

  it('Shift로 더해도 잠긴 것은 들어오지 않는다', () => {
    const [a, b] = [fakeLayer('A'), fakeLayer('B')]
    store().addLayers([a, b])
    store().toggleLayerLock(b.id)
    store().selectLayers([a.id])
    store().toggleLayerSelection(b.id)
    expect(store().selectedLayerIds).toEqual([a.id])
  })

  it('잠금을 풀면 다시 고를 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().toggleLayerLock(a.id)
    store().toggleLayerLock(a.id)
    store().selectLayers([a.id])
    expect(store().document.layers[0].locked).toBe(false)
    expect(store().selectedLayerIds).toEqual([a.id])
  })

  it('점 편집 중인 레이어를 잠그면 점 편집에서 빠져나온다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().beginWarpEditing(a.id)
    store().toggleLayerLock(a.id)
    expect(store().editingWarpLayerId).toBeNull()
  })

  it('잠금은 되돌릴 수 있다', () => {
    const a = fakeLayer('A')
    store().addLayers([a])
    store().toggleLayerLock(a.id)
    store().undo()
    expect(store().document.layers[0].locked).toBe(false)
  })
})

describe('글자 레이어 고치기', () => {
  const outline = (width: number) => ({
    shapes: [],
    bounds: { minX: 0, minY: 0, maxX: width, maxY: 40 },
  })

  it('글자를 바꾸면 윤곽선과 이름이 함께 바뀌고, 한 번에 되돌릴 수 있다', () => {
    const layer = fakeLayer('AB')
    if (layer.source.kind !== 'vector') throw new Error('vector expected')
    layer.source.text = { content: 'AB', family: 'godskin', weight: 900 }
    store().addLayers([layer])

    store().setLayerText(layer.id, { content: 'ABC', family: 'godskin', weight: 900 }, outline(300))
    store().setLayerText(layer.id, { content: 'ABCD', family: 'godskin', weight: 900 }, outline(400))

    const changed = store().document.layers[0]
    expect(changed.name).toBe('ABCD')
    expect(changed.source.kind === 'vector' && changed.source.bounds.maxX).toBe(400)
    expect(changed.warps).toEqual(layer.warps)

    // 이어서 친 글자는 한 단계로 묶인다
    store().undo()
    expect(store().document.layers[0].name).toBe('AB')
  })

  it('이름을 따로 고쳤다면 글자를 바꿔도 이름은 그대로 둔다', () => {
    const layer = fakeLayer('내 제목')
    if (layer.source.kind !== 'vector') throw new Error('vector expected')
    layer.source.text = { content: 'AB', family: 'godskin', weight: 900 }
    store().addLayers([layer])
    store().setLayerText(layer.id, { content: 'XY', family: 'godskin', weight: 900 }, outline(200))
    expect(store().document.layers[0].name).toBe('내 제목')
  })
})
