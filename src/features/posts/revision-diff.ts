import type { ImageInfo } from '../../api/client'

export type DiffLine = { kind: 'same' | 'add' | 'del'; text: string }

/** Client-side LCS line diff for Article revisions (REQ-SOC-013, WF-SOC-07). */
export function diffLines(a: string, b: string): DiffLine[] {
  const x = a.split('\n')
  const y = b.split('\n')
  const lcs: number[][] = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ kind: 'same', text: x[i] })
      i++
      j++
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ kind: 'del', text: x[i++] })
    } else {
      out.push({ kind: 'add', text: y[j++] })
    }
  }
  while (i < x.length) out.push({ kind: 'del', text: x[i++] })
  while (j < y.length) out.push({ kind: 'add', text: y[j++] })
  return out
}

export function diffImagesById(
  fromImages: ReadonlyArray<Pick<ImageInfo, 'imageId'>>,
  toImages: ReadonlyArray<Pick<ImageInfo, 'imageId'>>,
): { added: number; removed: number; kept: number } {
  const fromIds = new Set(fromImages.map((img) => img.imageId))
  const toIds = new Set(toImages.map((img) => img.imageId))
  let added = 0
  let kept = 0
  for (const id of toIds) {
    if (fromIds.has(id)) kept++
    else added++
  }
  let removed = 0
  for (const id of fromIds) {
    if (!toIds.has(id)) removed++
  }
  return { added, removed, kept }
}
