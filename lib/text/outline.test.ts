import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'opentype.js'
import { describe, expect, it } from 'vitest'
import { glyphCountOf } from '@/lib/render/letterSpacing'
import { keepSupportedChars, missingChars, outlineText } from '@/lib/text/outline'

function loadLocalFont(file: string) {
  const buffer = readFileSync(join(process.cwd(), 'public/fonts', file))
  return parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength))
}

const godskin = loadLocalFont('Godskin/GodskinGrotesk-Black.otf')
const pretendard = loadLocalFont('Pretendard/Pretendard-Bold.otf')

describe('outlineText', () => {
  it('영문을 글자마다 도형 하나씩 윤곽선으로 바꾼다', () => {
    const outline = outlineText(godskin, 'TYPE')
    expect(outline.shapes).toHaveLength(4)
    expect(glyphCountOf(outline.shapes)).toBe(4)
    expect(outline.bounds.maxX).toBeGreaterThan(outline.bounds.minX)
    expect(outline.bounds.maxY).toBeGreaterThan(outline.bounds.minY)
    for (const shape of outline.shapes) {
      expect(shape.commands.every((c) => ['M', 'L', 'C', 'Z'].includes(c.type))).toBe(true)
    }
  })

  it('Pretendard로 한글을 그린다', () => {
    const outline = outlineText(pretendard, '한글')
    expect(outline.shapes).toHaveLength(2)
  })

  it('빈칸은 도형을 만들지 않고, 빈 글자여도 기준 영역은 남는다', () => {
    expect(outlineText(godskin, 'A B').shapes).toHaveLength(2)
    const empty = outlineText(godskin, '')
    expect(empty.shapes).toHaveLength(0)
    expect(empty.bounds.maxX).toBeGreaterThan(empty.bounds.minX)
  })
})

describe('Godskin 글자 범위', () => {
  it('한글은 Godskin에 없는 글자로 본다', () => {
    expect(missingChars(godskin, 'ABC 가나')).toEqual(['가', '나'])
    expect(missingChars(godskin, 'Hello World')).toEqual([])
  })

  it('없는 글자만 걸러낸다', () => {
    expect(keepSupportedChars(godskin, 'A가B')).toBe('AB')
  })
})

describe('입력한 글자 내보내기', () => {
  it('글자 레이어도 SVG 경로로 내보낸다', async () => {
    const { createTextLayer } = await import('@/lib/document/createLayer')
    const { documentToSvgMarkup } = await import('@/lib/export/toSvg')
    const text = { content: 'TYPE', family: 'godskin' as const, weight: 900 }
    const layer = createTextLayer(text, outlineText(godskin, text.content))
    const markup = documentToSvgMarkup({
      canvas: {
        width: 1200,
        height: 800,
        background: '#ffffff',
        image: null,
        imageFit: 'cover',
        imagePosition: { x: 0.5, y: 0.5 },
        backgroundHidden: false,
      },
      layers: [{ ...layer, letterSpacing: 0.2 }],
    }, {})
    expect(markup.match(/<path /g)?.length).toBe(4)
  })
})
