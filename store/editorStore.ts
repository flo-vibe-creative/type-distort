import { create } from 'zustand'
import type {
  CanvasImage,
  CanvasImageFit,
  CanvasSettings,
  EditorDocument,
  Layer,
  LayerTransform,
  TextSpec,
} from '@/lib/document/types'
import { sourceSize } from '@/lib/document/types'
import { contentBounds } from '@/lib/render/canvasBounds'
import { createWarp, type WarpState } from '@/lib/warp/registry'
import { duplicateLayer, textLayerName } from '@/lib/document/createLayer'
import type { TextOutline } from '@/lib/text/outline'
import { createWarpEffect, type WarpEffect } from '@/lib/warp/stack'
import type { WarpType } from '@/lib/warp/types'

export const DEFAULT_CANVAS: CanvasSettings = {
  width: 1200,
  height: 800,
  background: '#ffffff',
  image: null,
  imageFit: 'cover',
  imagePosition: { x: 0.5, y: 0.5 },
  backgroundHidden: false,
}

/** 새 레이어가 앞의 것과 정확히 겹쳐 보이지 않도록 어긋나게 두는 간격 */
const CASCADE_STEP = 24
/** 붙여넣은 레이어를 원본과 구분되게 어긋나 놓는 거리 */
const PASTE_OFFSET = 24

/** 어긋난 레이어가 캔버스 밖으로 나가지 않도록 되돌아오는 주기 */
const CASCADE_WRAP = 8

/** 되돌리기로 거슬러 갈 수 있는 단계 수 */
export const HISTORY_LIMIT = 50

/**
 * 같은 값을 이 시간 안에 연달아 바꾸면 되돌리기 한 단계로 합친다 (ms).
 * 마지막으로 바꾼 때부터 재므로, 쉬지 않고 끄는 동안은 계속 한 단계로 이어진다.
 */
export const COALESCE_MS = 700

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 64
/** 크기를 0으로 만들면 형태가 사라져 되돌릴 수 없으므로 최소값을 둔다 */
export const MIN_SCALE = 0.01

/** 부호(뒤집기)는 유지하면서 크기가 0이 되지 않게 막는다 */
function clampScale(value: number): number {
  if (!Number.isFinite(value) || value === 0) return MIN_SCALE
  const sign = value < 0 ? -1 : 1
  return sign * Math.max(MIN_SCALE, Math.abs(value))
}

export interface Viewport {
  zoom: number
  panX: number
  panY: number
}

interface EditorState {
  document: EditorDocument
  /** 고른 레이어들. 여러 개를 골라 함께 옮길 수 있다. */
  selectedLayerIds: string[]
  viewport: Viewport
  /** 되돌리기용 이전 상태들 (뒤쪽이 가장 최근) */
  past: EditorDocument[]
  /** 되돌린 뒤 다시 갈 수 있는 상태들 */
  future: EditorDocument[]
  /** 드래그하는 동안에는 기록을 쌓지 않는다 */
  historyPaused: boolean
  /** 마지막으로 기록한 편집이 무엇이었는지 — 같은 편집이 이어지면 한 단계로 합친다 */
  lastEditKey: string | null
  lastEditAt: number
  /**
   * 왜곡 모드에서 골라 둔 조작점들. 여러 개를 골라 함께 옮길 때 쓴다.
   * 화면 조작을 위한 값이라 문서에 저장되거나 되돌리기에 쌓이지 않는다.
   */
  selectedWarpHandles: string[]
  /**
   * 점 편집 중인 레이어. 이 상태에서는 전체 선택 상자가 숨고,
   * 캔버스에서 끄는 동작이 레이어 이동이 아니라 조작점 고르기가 된다.
   */
  editingWarpLayerId: string | null
  /**
   * 패널에서 펼쳐 둔 왜곡 효과. 캔버스에는 이 효과의 조작점만 보인다.
   * 고른 레이어에 이 효과가 없으면 그 레이어의 첫 효과를 쓴다.
   */
  activeWarpId: string | null
  /** 복사해 둔 레이어들. 문서에 저장되지 않고 되돌리기에도 쌓이지 않는다. */
  clipboard: Layer[]

  reset: () => void
  addLayers: (layers: Layer[]) => void
  removeLayers: (ids: readonly string[]) => void
  /** 레이어 이름 바꾸기 */
  renameLayer: (id: string, name: string) => void
  /** 고른 레이어를 복사해 둔다 (붙여넣기 전까지 보관) */
  copyLayers: (ids: readonly string[]) => void
  /** 복사해 둔 레이어를 조금 어긋나게 붙여넣고, 붙인 것을 고른 상태로 둔다 */
  pasteLayers: () => void
  selectLayers: (ids: readonly string[]) => void
  toggleLayerSelection: (id: string) => void
  toggleLayerVisibility: (id: string) => void
  /** 레이어 잠그기·풀기. 잠그면 대지에서 고르거나 옮길 수 없다. */
  toggleLayerLock: (id: string) => void
  reorderLayer: (id: string, direction: 'up' | 'down') => void
  updateTransform: (id: string, patch: Partial<LayerTransform>) => void
  /** 여러 레이어의 배치를 한 번에 바꾼다 (함께 옮길 때) */
  updateTransforms: (updates: Record<string, Partial<LayerTransform>>) => void
  /** 효과를 목록 끝에 더하고 펼친다 */
  addWarpEffect: (layerId: string, type: WarpType) => void
  removeWarpEffect: (layerId: string, effectId: string) => void
  moveWarpEffect: (layerId: string, effectId: string, direction: 'up' | 'down') => void
  toggleWarpEffect: (layerId: string, effectId: string) => void
  /** 효과 종류를 바꾼다 (값은 새 종류의 기본값으로) */
  setWarpEffectType: (layerId: string, effectId: string, type: WarpType) => void
  updateWarpParams: (layerId: string, effectId: string, patch: Record<string, unknown>) => void
  /** 쌓인 효과들의 값을 모두 기본값으로 되돌린다 (목록과 순서는 그대로) */
  resetWarpEffects: (layerId: string) => void
  setActiveWarp: (effectId: string) => void
  setLetterSpacing: (id: string, spacing: number) => void
  setCanvasSize: (width: number, height: number) => void
  setCanvasBackground: (background: string) => void
  setBackgroundHidden: (hidden: boolean) => void
  setCanvasImage: (image: CanvasImage | null) => void
  setCanvasImageFit: (fit: CanvasImageFit) => void
  setCanvasImagePosition: (position: { x: number; y: number }) => void
  setLayerFill: (id: string, fill: string | null) => void
  /** 글자 레이어의 글자·폰트·굵기를 바꾸고, 새로 만든 윤곽선으로 갈아끼운다 */
  setLayerText: (id: string, text: TextSpec, outline: TextOutline) => void
  /** 보이는 레이어 전체에 맞춰 캔버스를 자른다 */
  fitCanvasToContent: (padding?: number) => void
  setZoom: (zoom: number) => void
  panBy: (dx: number, dy: number) => void
  setViewport: (viewport: Partial<Viewport>) => void
  setWarpHandleSelection: (handleIds: string[]) => void
  clearWarpHandleSelection: () => void
  beginWarpEditing: (layerId: string) => void
  endWarpEditing: () => void

  /** 드래그 한 번을 되돌리기 한 단계로 묶는다 */
  beginGesture: () => void
  endGesture: () => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  /** 저장본에서 문서를 통째로 되살린다 (되돌리기 기록은 비운다) */
  replaceDocument: (document: EditorDocument) => void
}

function emptyDocument(): EditorDocument {
  return { canvas: { ...DEFAULT_CANVAS }, layers: [] }
}

/**
 * 문서를 바꾸면서 되돌리기 기록도 함께 남긴다.
 *
 * - 드래그 중에는 기록을 멈춰, 한 번의 조작이 한 단계로 묶이게 한다.
 * - `editKey`를 주면, 같은 편집이 짧은 간격으로 이어질 때 새 단계를 만들지 않고 합친다.
 *   슬라이더를 끄는 동안 브라우저가 누름·뗌 신호를 보내지 않는 경우(Safari 등)에도
 *   값이 바뀔 때마다 한 단계씩 쌓이지 않게 하는 장치다.
 */
function withHistory(state: EditorState, document: EditorDocument, editKey?: string) {
  if (state.historyPaused) return { document }

  const now = Date.now()
  const continuing =
    editKey !== undefined &&
    editKey === state.lastEditKey &&
    now - state.lastEditAt < COALESCE_MS

  if (continuing) {
    return { document, future: [], lastEditAt: now }
  }

  return {
    document,
    past: [...state.past, state.document].slice(-HISTORY_LIMIT),
    future: [],
    lastEditKey: editKey ?? null,
    lastEditAt: now,
  }
}

/** 어떤 값들을 바꿨는지로 편집 종류를 구분한다 (순서와 무관하게 같은 이름이 나오도록) */
function fieldsOf(patch: object): string {
  return Object.keys(patch).sort().join(',')
}

/** 잠기지 않은 레이어만 남긴다 */
function unlockedOnly(state: EditorState, ids: readonly string[]): string[] {
  return ids.filter((id) => {
    const layer = state.document.layers.find((item) => item.id === id)
    return layer ? !layer.locked : false
  })
}

/** 특정 레이어만 바꾸는 흔한 형태를 한곳에 모은다 */
function mapLayer(
  state: EditorState,
  id: string,
  change: (layer: Layer) => Layer,
  editKey?: string
): Partial<EditorState> {
  if (!state.document.layers.some((layer) => layer.id === id)) return {}
  return withHistory(
    state,
    {
      ...state.document,
      layers: state.document.layers.map((layer) => (layer.id === id ? change(layer) : layer)),
    },
    editKey
  )
}

export const useEditorStore = create<EditorState>((set, get) => ({
  document: emptyDocument(),
  selectedLayerIds: [],
  viewport: { zoom: 1, panX: 0, panY: 0 },
  past: [],
  future: [],
  historyPaused: false,
  lastEditKey: null,
  lastEditAt: 0,
  selectedWarpHandles: [],
  editingWarpLayerId: null,
  activeWarpId: null,
  clipboard: [],

  reset: () =>
    set({
      document: emptyDocument(),
      clipboard: [],
      selectedLayerIds: [],
      viewport: { zoom: 1, panX: 0, panY: 0 },
      past: [],
      future: [],
      historyPaused: false,
      lastEditKey: null,
      lastEditAt: 0,
      selectedWarpHandles: [],
      editingWarpLayerId: null,
    }),

  addLayers: (incoming) =>
    set((state) => {
      if (incoming.length === 0) return {}
      const { canvas, layers } = state.document

      const placed = incoming.map((layer, index) => {
        const order = layers.length + index
        const offset = (order % CASCADE_WRAP) * CASCADE_STEP
        const size = sourceSize(layer.source)
        return {
          ...layer,
          transform: {
            ...layer.transform,
            x: Math.round((canvas.width - size.width) / 2) + offset,
            y: Math.round((canvas.height - size.height) / 2) + offset,
          },
        }
      })

      return {
        ...withHistory(state, { ...state.document, layers: [...layers, ...placed] }),
        selectedLayerIds: placed.map((layer) => layer.id),
        selectedWarpHandles: [],
        editingWarpLayerId: null,
      }
    }),

  renameLayer: (id, name) =>
    set((state) =>
      mapLayer(
        state,
        id,
        (layer) => ({ ...layer, name: name.trim() || layer.name }),
        `name:${id}`
      )
    ),

  copyLayers: (ids) =>
    set((state) => {
      const picked = state.document.layers.filter((layer) => ids.includes(layer.id))
      return picked.length === 0 ? {} : { clipboard: picked }
    }),

  pasteLayers: () =>
    set((state) => {
      if (state.clipboard.length === 0) return {}
      const pasted = state.clipboard.map((layer) => duplicateLayer(layer, PASTE_OFFSET))
      return {
        ...withHistory(state, {
          ...state.document,
          layers: [...state.document.layers, ...pasted],
        }),
        // 붙여넣은 것을 골라 두어 바로 옮길 수 있게 한다
        selectedLayerIds: pasted.map((layer) => layer.id),
        selectedWarpHandles: [],
        editingWarpLayerId: null,
        // 다시 붙여넣으면 또 어긋나게 쌓이도록 방금 붙인 것을 복사해 둔다
        clipboard: pasted,
      }
    }),

  removeLayers: (ids) =>
    set((state) => {
      const removing = new Set(ids)
      const firstIndex = state.document.layers.findIndex((layer) => removing.has(layer.id))
      if (firstIndex === -1) return {}

      const layers = state.document.layers.filter((layer) => !removing.has(layer.id))
      // 지운 자리에 남는 이웃으로 선택을 넘겨 흐름이 끊기지 않게 한다
      const neighbour = layers[firstIndex] ?? layers[firstIndex - 1] ?? null

      return {
        ...withHistory(state, { ...state.document, layers }),
        selectedLayerIds: neighbour ? [neighbour.id] : [],
        selectedWarpHandles: [],
        editingWarpLayerId: null,
      }
    }),

  selectLayers: (ids) =>
    set((state) => ({
      // 잠근 레이어는 고를 수 없다 (자물쇠를 풀어야 손댈 수 있다)
      selectedLayerIds: unlockedOnly(state, ids),
      selectedWarpHandles: [],
      // 다른 레이어로 넘어가면 점 편집에서 빠져나온다
      editingWarpLayerId:
        ids.length === 1 && ids[0] === state.editingWarpLayerId ? state.editingWarpLayerId : null,
    })),

  toggleLayerSelection: (id) =>
    set((state) => ({
      selectedLayerIds: state.selectedLayerIds.includes(id)
        ? state.selectedLayerIds.filter((item) => item !== id)
        : unlockedOnly(state, [...state.selectedLayerIds, id]),
      selectedWarpHandles: [],
      editingWarpLayerId: null,
    })),

  toggleLayerVisibility: (id) =>
    set((state) => mapLayer(state, id, (layer) => ({ ...layer, visible: !layer.visible }))),

  toggleLayerLock: (id) =>
    set((state) => {
      const target = state.document.layers.find((layer) => layer.id === id)
      if (!target) return {}
      const locking = !target.locked
      return {
        ...mapLayer(state, id, (layer) => ({ ...layer, locked: locking })),
        // 잠근 레이어는 고를 수 없으므로 선택과 점 편집에서도 빼 준다
        selectedLayerIds: locking
          ? state.selectedLayerIds.filter((selected) => selected !== id)
          : state.selectedLayerIds,
        editingWarpLayerId:
          locking && state.editingWarpLayerId === id ? null : state.editingWarpLayerId,
      }
    }),

  reorderLayer: (id, direction) =>
    set((state) => {
      const index = state.document.layers.findIndex((layer) => layer.id === id)
      if (index === -1) return {}

      // 배열 뒤쪽이 화면에서 위에 그려지므로 '위로'는 인덱스를 키우는 방향이다
      const target = direction === 'up' ? index + 1 : index - 1
      if (target < 0 || target >= state.document.layers.length) return {}

      const layers = [...state.document.layers]
      ;[layers[index], layers[target]] = [layers[target], layers[index]]
      return withHistory(state, { ...state.document, layers })
    }),

  updateTransform: (id, patch) =>
    set((state) =>
      mapLayer(
        state,
        id,
        (layer) => {
          const merged = { ...layer.transform, ...patch }
          return {
            ...layer,
            transform: {
              ...merged,
              scaleX: clampScale(merged.scaleX),
              scaleY: clampScale(merged.scaleY),
            },
          }
        },
        `transform:${id}:${fieldsOf(patch)}`
      )
    ),

  updateTransforms: (updates) =>
    set((state) => {
      const ids = Object.keys(updates)
      if (ids.length === 0) return {}
      const editKey = `transforms:${[...ids].sort().join(',')}:${fieldsOf(updates[ids[0]])}`
      return withHistory(state, {
        ...state.document,
        layers: state.document.layers.map((layer) => {
          const patch = updates[layer.id]
          if (!patch) return layer
          const merged = { ...layer.transform, ...patch }
          return {
            ...layer,
            transform: {
              ...merged,
              scaleX: clampScale(merged.scaleX),
              scaleY: clampScale(merged.scaleY),
            },
          }
        }),
      }, editKey)
    }),

  addWarpEffect: (layerId, type) =>
    set((state) => {
      const effect = createWarpEffect(type)
      const changed = mapLayer(state, layerId, (layer) => ({
        ...layer,
        warps: [...layer.warps, effect],
      }))
      if (!changed.document) return {}
      return { ...changed, activeWarpId: effect.id, selectedWarpHandles: [] }
    }),

  removeWarpEffect: (layerId, effectId) =>
    set((state) => ({
      ...mapLayer(state, layerId, (layer) => ({
        ...layer,
        warps: layer.warps.filter((warp) => warp.id !== effectId),
      })),
      selectedWarpHandles: [],
    })),

  moveWarpEffect: (layerId, effectId, direction) =>
    set((state) => {
      const layer = state.document.layers.find((item) => item.id === layerId)
      const index = layer ? layer.warps.findIndex((warp) => warp.id === effectId) : -1
      const target = direction === 'up' ? index - 1 : index + 1
      // 이미 끝에 있으면 아무 일도 없으니 되돌리기에도 쌓지 않는다
      if (!layer || index < 0 || target < 0 || target >= layer.warps.length) return {}
      return mapLayer(state, layerId, (current) => {
        const warps = [...current.warps]
        ;[warps[index], warps[target]] = [warps[target], warps[index]]
        return { ...current, warps }
      })
    }),

  toggleWarpEffect: (layerId, effectId) =>
    set((state) => ({
      ...mapLayer(state, layerId, (layer) => ({
        ...layer,
        warps: layer.warps.map((warp) =>
          warp.id === effectId ? { ...warp, enabled: !warp.enabled } : warp
        ),
      })),
      selectedWarpHandles: [],
    })),

  setWarpEffectType: (layerId, effectId, type) =>
    set((state) => ({
      ...mapLayer(state, layerId, (layer) => ({
        ...layer,
        warps: layer.warps.map((warp) =>
          warp.id === effectId ? { ...createWarp(type), id: warp.id, enabled: warp.enabled } : warp
        ),
      })),
      // 효과가 바뀌면 조작점 자체가 달라지므로 골라 둔 것을 비운다
      selectedWarpHandles: [],
    })),

  updateWarpParams: (layerId, effectId, patch) =>
    set((state) =>
      mapLayer(
        state,
        layerId,
        (layer) => ({
          ...layer,
          warps: layer.warps.map((warp) =>
            warp.id === effectId
              ? ({ ...warp, params: { ...warp.params, ...patch } } as WarpEffect)
              : warp
          ),
        }),
        `warp:${layerId}:${effectId}:${fieldsOf(patch)}`
      )
    ),

  resetWarpEffects: (layerId) =>
    set((state) => ({
      ...mapLayer(state, layerId, (layer) => ({
        ...layer,
        warps: layer.warps.map((warp) => ({
          ...(createWarp(warp.type) as WarpState),
          id: warp.id,
          enabled: warp.enabled,
        })),
      })),
      selectedWarpHandles: [],
    })),

  setActiveWarp: (effectId) =>
    set((state) =>
      state.activeWarpId === effectId ? {} : { activeWarpId: effectId, selectedWarpHandles: [] }
    ),

  setLetterSpacing: (id, spacing) =>
    set((state) =>
      mapLayer(
        state,
        id,
        (layer) => ({ ...layer, letterSpacing: Number.isFinite(spacing) ? spacing : 0 }),
        `spacing:${id}`
      )
    ),

  setCanvasSize: (width, height) =>
    set((state) =>
      withHistory(
        state,
        {
          ...state.document,
          canvas: {
            ...state.document.canvas,
            width: Math.max(1, Math.round(width)),
            height: Math.max(1, Math.round(height)),
          },
        },
        'canvas:size'
      )
    ),

  setCanvasBackground: (background) =>
    set((state) =>
      withHistory(
        state,
        { ...state.document, canvas: { ...state.document.canvas, background } },
        'canvas:background'
      )
    ),

  setBackgroundHidden: (backgroundHidden) =>
    set((state) =>
      withHistory(state, {
        ...state.document,
        canvas: { ...state.document.canvas, backgroundHidden },
      })
    ),

  setCanvasImage: (image) =>
    set((state) =>
      withHistory(state, { ...state.document, canvas: { ...state.document.canvas, image } })
    ),

  setCanvasImageFit: (imageFit) =>
    set((state) =>
      withHistory(state, { ...state.document, canvas: { ...state.document.canvas, imageFit } })
    ),

  setCanvasImagePosition: (imagePosition) =>
    set((state) =>
      withHistory(
        state,
        { ...state.document, canvas: { ...state.document.canvas, imagePosition } },
        'canvas:imagePosition'
      )
    ),

  setLayerText: (id, text, outline) =>
    set((state) =>
      mapLayer(
        state,
        id,
        (layer) => {
          if (layer.source.kind !== 'vector') return layer
          // 이름을 따로 고치지 않았다면 입력한 글자를 따라간다
          const followsText =
            !layer.source.text || layer.name === textLayerName(layer.source.text.content)
          return {
            ...layer,
            name: followsText ? textLayerName(text.content) : layer.name,
            source: { kind: 'vector', shapes: outline.shapes, bounds: outline.bounds, text },
          }
        },
        `text:${id}`
      )
    ),

  setLayerFill: (id, fill) =>
    set((state) =>
      mapLayer(state, id, (layer) => ({ ...layer, fillOverride: fill }), `fill:${id}`)
    ),

  fitCanvasToContent: (padding = 0) =>
    set((state) => {
      const bounds = contentBounds(state.document)
      if (!bounds) return {}

      const offsetX = bounds.minX - padding
      const offsetY = bounds.minY - padding
      return withHistory(state, {
        canvas: {
          ...state.document.canvas,
          width: Math.max(1, Math.round(bounds.maxX - bounds.minX + padding * 2)),
          height: Math.max(1, Math.round(bounds.maxY - bounds.minY + padding * 2)),
        },
        // 캔버스를 옮긴 만큼 레이어도 함께 옮겨 화면에 보이던 그대로를 유지한다
        layers: state.document.layers.map((layer) => ({
          ...layer,
          transform: {
            ...layer.transform,
            x: layer.transform.x - offsetX,
            y: layer.transform.y - offsetY,
          },
        })),
      })
    }),

  setZoom: (zoom) =>
    set((state) => ({
      viewport: { ...state.viewport, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) },
    })),

  panBy: (dx, dy) =>
    set((state) => ({
      viewport: {
        ...state.viewport,
        panX: state.viewport.panX + dx,
        panY: state.viewport.panY + dy,
      },
    })),

  setViewport: (viewport) => set((state) => ({ viewport: { ...state.viewport, ...viewport } })),

  setWarpHandleSelection: (handleIds) => set({ selectedWarpHandles: handleIds }),

  clearWarpHandleSelection: () =>
    set((state) => (state.selectedWarpHandles.length === 0 ? {} : { selectedWarpHandles: [] })),

  beginWarpEditing: (layerId) =>
    set({ editingWarpLayerId: layerId, selectedLayerIds: [layerId], selectedWarpHandles: [] }),

  endWarpEditing: () => set({ editingWarpLayerId: null, selectedWarpHandles: [] }),

  beginGesture: () =>
    set((state) => {
      if (state.historyPaused) return {}
      return {
        historyPaused: true,
        past: [...state.past, state.document].slice(-HISTORY_LIMIT),
        future: [],
        lastEditKey: null,
      }
    }),

  // 끌기가 끝난 뒤의 편집은 방금 끈 것과 섞이지 않도록 사슬을 끊는다
  endGesture: () => set({ historyPaused: false, lastEditKey: null }),

  // 되돌리기를 눌렀다는 것은 끌던 조작이 끝났다는 뜻이므로, 멈춰 있던 기록을 함께 푼다.
  // 조작 시작만 알려지고 끝이 오지 않은 경우에도 기록이 영영 멈춰 있지 않게 하는 안전장치다.
  undo: () =>
    set((state) => {
      const previous = state.past[state.past.length - 1]
      if (!previous) return { historyPaused: false, lastEditKey: null }
      return {
        document: previous,
        past: state.past.slice(0, -1),
        future: [state.document, ...state.future],
        historyPaused: false,
        lastEditKey: null,
      }
    }),

  redo: () =>
    set((state) => {
      const next = state.future[0]
      if (!next) return { historyPaused: false, lastEditKey: null }
      return {
        document: next,
        past: [...state.past, state.document],
        future: state.future.slice(1),
        historyPaused: false,
        lastEditKey: null,
      }
    }),

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,

  replaceDocument: (document) =>
    set({
      document,
      past: [],
      future: [],
      historyPaused: false,
      lastEditKey: null,
      selectedLayerIds: [],
      selectedWarpHandles: [],
      editingWarpLayerId: null,
    }),
}))
