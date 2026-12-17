import type { Font } from 'opentype.js'
import { boundsOfCommands, mergeBounds, type Bounds } from '@/lib/geometry/bbox'
import type { PathCommand } from '@/lib/svg/pathData'
import type { VectorShape } from '@/lib/svg/parse'

/** 윤곽선으로 바꿀 때 쓰는 글자 크기 (px). 이후 크기는 레이어 배율로 조절한다. */
export const TEXT_FONT_SIZE = 200

/** 입력 중에 띄어쓰기는 어떤 폰트든 허용한다 */
const ALWAYS_ALLOWED = new Set([' '])

/** 폰트에 그 글자의 모양이 들어 있는지 */
export function fontHasChar(font: Font, char: string): boolean {
  if (ALWAYS_ALLOWED.has(char)) return true
  return font.charToGlyphIndex(char) > 0
}

/** 폰트에 없는 글자들을 (중복 없이) 골라낸다 */
export function missingChars(font: Font, text: string): string[] {
  const missing = new Set<string>()
  for (const char of Array.from(text)) {
    if (!fontHasChar(font, char)) missing.add(char)
  }
  return Array.from(missing)
}

/** 폰트에 있는 글자만 남긴다 */
export function keepSupportedChars(font: Font, text: string): string {
  return Array.from(text)
    .filter((char) => fontHasChar(font, char))
    .join('')
}

interface OpentypeCommand {
  type: string
  x?: number
  y?: number
  x1?: number
  y1?: number
  x2?: number
  y2?: number
}

/**
 * opentype 경로를 이 툴의 명령 형식으로 옮긴다.
 * 이 툴은 M·L·C·Z만 다루므로 2차 곡선(Q)은 같은 모양의 3차 곡선으로 바꾼다.
 */
function toCommands(source: readonly OpentypeCommand[]): PathCommand[] {
  const commands: PathCommand[] = []
  let currentX = 0
  let currentY = 0

  for (const command of source) {
    switch (command.type) {
      case 'M':
        commands.push({ type: 'M', x: command.x!, y: command.y! })
        currentX = command.x!
        currentY = command.y!
        break
      case 'L':
        commands.push({ type: 'L', x: command.x!, y: command.y! })
        currentX = command.x!
        currentY = command.y!
        break
      case 'C':
        commands.push({
          type: 'C',
          x1: command.x1!,
          y1: command.y1!,
          x2: command.x2!,
          y2: command.y2!,
          x: command.x!,
          y: command.y!,
        })
        currentX = command.x!
        currentY = command.y!
        break
      case 'Q': {
        const qx = command.x1!
        const qy = command.y1!
        commands.push({
          type: 'C',
          x1: currentX + ((qx - currentX) * 2) / 3,
          y1: currentY + ((qy - currentY) * 2) / 3,
          x2: command.x! + ((qx - command.x!) * 2) / 3,
          y2: command.y! + ((qy - command.y!) * 2) / 3,
          x: command.x!,
          y: command.y!,
        })
        currentX = command.x!
        currentY = command.y!
        break
      }
      case 'Z':
        commands.push({ type: 'Z' })
        break
    }
  }
  return commands
}

export interface TextOutline {
  shapes: VectorShape[]
  bounds: Bounds
}

/**
 * 글자를 벡터 윤곽선으로 바꾼다.
 *
 * 글자마다 도형 하나씩 만들어 두면 자간 계산이 가져온 SVG와 똑같이 동작한다.
 * 기준 영역은 가져온 SVG처럼 잉크가 실제로 닿는 범위로 잡는다.
 * 그릴 글자가 하나도 없으면(빈칸뿐이면) 글자 한 칸 크기의 빈 영역을 돌려준다.
 */
export function outlineText(font: Font, text: string, fill = '#000000'): TextOutline {
  const shapes: VectorShape[] = []
  let bounds: Bounds | null = null

  const glyphPaths = font.getPaths(text, 0, 0, TEXT_FONT_SIZE, { kerning: true })
  for (const path of glyphPaths) {
    const commands = toCommands(path.commands as OpentypeCommand[])
    const shapeBounds = boundsOfCommands(commands)
    if (!shapeBounds) continue
    shapes.push({ commands, fill, fillRule: 'nonzero', opacity: 1, glyph: shapes.length })
    bounds = mergeBounds(bounds, shapeBounds)
  }

  return {
    shapes,
    bounds: bounds ?? {
      minX: 0,
      minY: -TEXT_FONT_SIZE * 0.7,
      maxX: TEXT_FONT_SIZE * 0.5,
      maxY: 0,
    },
  }
}
