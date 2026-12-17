import { parse, type Font } from 'opentype.js'

/** 툴 안에서 바로 입력할 때 고를 수 있는 폰트 */
export type FontFamily = 'godskin' | 'pretendard'

export interface FontWeightOption {
  weight: number
  label: string
  file: string
}

export interface FontFamilyOption {
  id: FontFamily
  label: string
  /** 폰트에 없는 글자는 입력을 막는다 (영문 전용 폰트 등) */
  strictCharset: boolean
  /** 막을 때 보여줄 안내 */
  charsetHint: string
  weights: FontWeightOption[]
}

export const FONT_FAMILIES: readonly FontFamilyOption[] = [
  {
    id: 'godskin',
    label: 'Godskin',
    strictCharset: true,
    charsetHint: 'Godskin은 영문 전용 폰트라 한글은 입력할 수 없습니다. 한글은 Pretendard로 입력해 주세요.',
    weights: [
      { weight: 800, label: 'ExtraBold', file: 'Godskin/GodskinGrotesk-ExtraBold.otf' },
      { weight: 900, label: 'Black', file: 'Godskin/GodskinGrotesk-Black.otf' },
    ],
  },
  {
    id: 'pretendard',
    label: 'Pretendard',
    strictCharset: false,
    charsetHint: 'Pretendard에 없는 글자는 그려지지 않습니다.',
    weights: [
      { weight: 600, label: 'SemiBold', file: 'Pretendard/Pretendard-SemiBold.otf' },
      { weight: 700, label: 'Bold', file: 'Pretendard/Pretendard-Bold.otf' },
      { weight: 800, label: 'ExtraBold', file: 'Pretendard/Pretendard-ExtraBold.otf' },
      { weight: 900, label: 'Black', file: 'Pretendard/Pretendard-Black.otf' },
    ],
  },
]

export function familyOption(family: FontFamily): FontFamilyOption {
  return FONT_FAMILIES.find((option) => option.id === family) ?? FONT_FAMILIES[0]
}

/** 고른 굵기가 그 폰트에 없으면 가장 가까운 굵기를 쓴다 */
export function weightOption(family: FontFamily, weight: number): FontWeightOption {
  const { weights } = familyOption(family)
  return weights.reduce((best, option) =>
    Math.abs(option.weight - weight) < Math.abs(best.weight - weight) ? option : best
  )
}

/** 배포 경로(basePath) 아래에서도 폰트를 찾을 수 있게 주소를 만든다 */
function fontUrl(file: string): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ''
  return `${basePath}/fonts/${file}`
}

/** 같은 폰트 파일은 한 번만 내려받아 읽는다 */
const fontCache = new Map<string, Promise<Font>>()

export function loadFont(family: FontFamily, weight: number): Promise<Font> {
  const { file } = weightOption(family, weight)
  const cached = fontCache.get(file)
  if (cached) return cached

  const loading = fetch(fontUrl(file))
    .then((response) => {
      if (!response.ok) throw new Error(`폰트를 불러오지 못했습니다 (${response.status})`)
      return response.arrayBuffer()
    })
    .then((buffer) => parse(buffer))
  // 실패한 것은 남겨두지 않아 다음에 다시 시도할 수 있게 한다
  loading.catch(() => fontCache.delete(file))
  fontCache.set(file, loading)
  return loading
}
