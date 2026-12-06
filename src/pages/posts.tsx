import { PostDetailView } from '../features/posts/PostDetailView'
import { PostFormView } from '../features/posts/PostFormView'
import type { PostKind } from '../types'

export function PostFormPage({ kind, mode }: { kind: PostKind; mode: 'create' | 'edit' }) {
  return <PostFormView kind={kind} mode={mode} />
}

export function PostDetailPage({ kind }: { kind: PostKind }) {
  return <PostDetailView kind={kind} />
}
