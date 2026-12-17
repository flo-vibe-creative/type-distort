'use client'

import { useEffect, useRef, useState } from 'react'
import type { Font } from 'opentype.js'
import { PanelSection } from '@/components/editor/PanelSection'
import { Text } from '@/components/ui/Text'
import type { Layer, TextSpec } from '@/lib/document/types'
import { FONT_FAMILIES, familyOption, loadFont, weightOption, type FontFamily } from '@/lib/text/fonts'
import { TEXT_FONT_SIZE, keepSupportedChars, outlineText } from '@/lib/text/outline'
import { useNumericDraft } from '@/hooks/useNumericDraft'
import { useEditorStore } from '@/store/editorStore'
import { useNoticeStore } from '@/store/noticeStore'

/** 폰트를 아직 못 불러왔을 때 대신 쓰는 판정 — 영문 전용 폰트에서 한글을 막는다 */
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/gu

function filterForFamily(text: string, family: FontFamily, font: Font | null): string {
  if (!familyOption(family).strictCharset) return text
  return font ? keepSupportedChars(font, text) : text.replace(HANGUL, '')
}

/** 같은 설정인지 비교하기 위한 열쇠 */
function specKey(spec: TextSpec): string {
  return `${spec.family}:${spec.weight}:${spec.content}`
}

/** 직접 입력한 글자 레이어의 글자·폰트·굵기 */
export function TextSection({ layer, text }: { layer: Layer; text: TextSpec }) {
  const setLayerText = useEditorStore((state) => state.setLayerText)
  const notify = useNoticeStore((state) => state.notify)

  // 고른 값은 화면에 바로 보여야 하므로(한글 조합, 큰 폰트 불러오는 동안 포함) 따로 들고 있는다.
  // 윤곽선은 폰트가 준비되는 대로 이 값의 최신 상태로 만든다.
  const [spec, setSpec] = useState<TextSpec>(text)
  const [blocked, setBlocked] = useState(false)
  const [font, setFont] = useState<Font | null>(null)
  const lastApplied = useRef(specKey(text))
  const requestId = useRef(0)

  // 되돌리기처럼 바깥에서 바뀌면 패널도 따라간다
  useEffect(() => {
    if (specKey(text) !== lastApplied.current) {
      lastApplied.current = specKey(text)
      setSpec(text)
    }
  }, [text])

  // 고른 폰트를 미리 불러 두어 글자 검사에 쓴다
  useEffect(() => {
    let alive = true
    setFont(null)
    loadFont(spec.family, spec.weight)
      .then((loaded) => alive && setFont(loaded))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [spec.family, spec.weight])

  /** 새 설정으로 윤곽선을 만들어 레이어에 반영한다. 늦게 도착한 옛 결과는 버린다. */
  const apply = async (next: TextSpec) => {
    setSpec(next)
    const id = ++requestId.current
    lastApplied.current = specKey(next)
    try {
      const loaded = await loadFont(next.family, next.weight)
      if (id !== requestId.current) return
      setLayerText(layer.id, next, outlineText(loaded, next.content))
    } catch {
      notify({
        reason: `${familyOption(next.family).label} 폰트를 불러오지 못했습니다.`,
        hint: '인터넷 연결을 확인하고 새로고침한 뒤 다시 시도해 주세요.',
        tone: 'error',
      })
    }
  }

  const handleInput = (value: string) => {
    const allowed = filterForFamily(value, spec.family, font)
    setBlocked(allowed !== value)
    if (allowed === spec.content) {
      // 막힌 글자만 들어왔다면 입력 칸을 원래대로 돌려놓는다
      setSpec({ ...spec })
      return
    }
    void apply({ ...spec, content: allowed })
  }

  const family = familyOption(spec.family)
  const currentWeight = weightOption(spec.family, spec.weight)
  /** 지금 글자에 그 폰트에 없는 글자가 있는지 — 영문 전용 폰트로 바꿀 수 없는 이유가 된다 */
  const unsupportedIn = (target: FontFamily): boolean =>
    familyOption(target).strictCharset &&
    filterForFamily(spec.content, target, target === spec.family ? font : null) !== spec.content

  return (
    <PanelSection title="텍스트">
      <input
        value={spec.content}
        onChange={(event) => handleInput(event.target.value)}
        placeholder="글자를 입력하세요"
        spellCheck={false}
        className="w-full rounded border border-border bg-surface px-2 py-1.5 text-[13px] leading-[18px] outline-none focus:border-blue-800"
      />
      {blocked && (
        <Text variant="caption12" color="text-semantic-error">
          {family.charsetHint}
        </Text>
      )}

      {/* 피그마처럼: 폰트 한 줄, 그 아래 굵기와 크기 */}
      <SelectBox
        label="폰트"
        value={spec.family}
        onChange={(value) => {
          const next = value as FontFamily
          setBlocked(false)
          void apply({ ...spec, family: next, weight: weightOption(next, spec.weight).weight })
        }}
        options={FONT_FAMILIES.map((option) => ({
          value: option.id,
          label: unsupportedIn(option.id) && option.id !== spec.family
            ? `${option.label} (영문 전용)`
            : option.label,
          disabled: option.id !== spec.family && unsupportedIn(option.id),
        }))}
      />
      {unsupportedIn('godskin') && spec.family !== 'godskin' && (
        <Text variant="caption12" color="text-fg-tertiary">
          한글이 들어 있어 Godskin(영문 전용)으로 바꿀 수 없습니다.
        </Text>
      )}

      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SelectBox
            label="굵기"
            value={String(currentWeight.weight)}
            onChange={(value) => void apply({ ...spec, weight: Number(value) })}
            options={family.weights.map((option) => ({
              value: String(option.weight),
              label: option.label,
            }))}
          />
        </div>
        <div className="w-[104px] shrink-0">
          <FontSizeField layer={layer} />
        </div>
      </div>

      {!font && (
        <Text variant="caption12" color="text-fg-tertiary">
          {family.label} {currentWeight.label} 폰트를 불러오는 중…
        </Text>
      )}
    </PanelSection>
  )
}

/** 펼침 표시 (∨) */
function Chevron() {
  return (
    <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden className="text-fg-secondary">
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

/** 피그마의 드롭다운처럼 생긴 선택 칸 — 실제 목록은 브라우저 기본 목록을 쓴다 */
function SelectBox({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full cursor-pointer appearance-none rounded-md border border-border bg-surface pl-3 pr-8 text-[13px] leading-[18px] text-fg-primary outline-none hover:border-fg-tertiary focus:border-blue-800"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
        <Chevron />
      </span>
    </div>
  )
}

/** 자주 쓰는 글자 크기 */
const FONT_SIZE_PRESETS = [24, 32, 48, 64, 72, 96, 128, 160, 200, 256, 320, 400]

/**
 * 글자 크기 (px).
 * 글자 윤곽선은 늘 같은 크기로 만들고, 크기는 레이어 배율로 조절한다.
 * 그래서 대지에서 모서리로 키운 것도 여기 숫자에 그대로 반영된다.
 * 가로·세로를 따로 늘려 두었다면 그 비율은 그대로 두고 함께 키운다.
 */
function FontSizeField({ layer }: { layer: Layer }) {
  const updateTransform = useEditorStore((state) => state.updateTransform)
  const size = TEXT_FONT_SIZE * layer.transform.scaleY

  const setSize = (next: number) => {
    if (!Number.isFinite(next) || next <= 0 || size <= 0) return
    const ratio = next / size
    updateTransform(layer.id, {
      scaleX: layer.transform.scaleX * ratio,
      scaleY: layer.transform.scaleY * ratio,
    })
  }

  const input = useNumericDraft(size, { decimals: 0, min: 1, max: 4000, step: 1, onCommit: setSize })

  return (
    <div className="flex h-9 overflow-hidden rounded-md border border-transparent bg-surface-minimal focus-within:border-blue-800">
      <input
        {...input}
        aria-label="글자 크기"
        className="w-full min-w-0 bg-transparent pl-3 text-[13px] leading-[18px] text-fg-primary outline-none"
      />
      <div className="relative flex w-8 shrink-0 items-center justify-center border-l border-surface">
        <Chevron />
        <select
          aria-label="자주 쓰는 글자 크기"
          value=""
          onChange={(event) => setSize(Number(event.target.value))}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          <option value="" disabled>
            크기
          </option>
          {FONT_SIZE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {preset}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
