import type { ImageStorageAdapter, StoredImageRef } from './types'

/**
 * 默认空实现：配图仅内嵌随邮件发送，不在数据库或对象存储中持久化。
 * 后续若需要在网页中留图，可在此替换为免费额度内的 Cloudflare R2 适配器。
 */
export const noopImageStorage: ImageStorageAdapter = {
  async save(): Promise<StoredImageRef | null> {
    return null
  },
}

export function getImageStorage(): ImageStorageAdapter {
  return noopImageStorage
}
