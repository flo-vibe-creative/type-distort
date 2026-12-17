'use client'

import { useCallback, useState } from 'react'
import { createTextLayer } from '@/lib/document/createLayer'
import type { TextSpec } from '@/lib/document/types'
import { loadFont } from '@/lib/text/fonts'
import { outlineText } from '@/lib/text/outline'
import { useEditorStore } from '@/store/editorStore'
import { useNoticeStore } from '@/store/noticeStore'

/** 새 글자 레이어를 처음 만들 때 쓰는 값 */
const DEFAULT_TEXT: TextSpec = { content: 'TYPE', family: 'godskin', weight: 900 }

/** 툴바의 [+ 텍스트] — 폰트를 불러와 새 글자 레이어를 대지 가운데에 놓는다 */
export function useAddTextLayer() {
  const addLayers = useEditorStore((state) => state.addLayers)
  const notify = useNoticeStore((state) => state.notify)
  const [adding, setAdding] = useState(false)

  const addTextLayer = useCallback(async () => {
    setAdding(true)
    try {
      const font = await loadFont(DEFAULT_TEXT.family, DEFAULT_TEXT.weight)
      addLayers([createTextLayer(DEFAULT_TEXT, outlineText(font, DEFAULT_TEXT.content))])
    } catch {
      notify({
        reason: '폰트를 불러오지 못해 텍스트를 추가하지 못했습니다.',
        hint: '인터넷 연결을 확인하고 새로고침한 뒤 다시 시도해 주세요.',
        tone: 'error',
      })
    } finally {
      setAdding(false)
    }
  }, [addLayers, notify])

  return { addTextLayer, adding }
}
