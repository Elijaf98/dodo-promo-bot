import { pool } from '../db/connection.js';
import type { Api } from 'grammy';
import { logger } from '../utils/logger.js';

export interface BroadcastDraft {
  text: string;
  photoFileId?: string;
}

export interface BroadcastResult {
  totalSent: number;
  totalFailed: number;
}

export async function countEligibleUsers(): Promise<number> {
  const client = await pool.connect();
  try {
    const res = await client.query<{ cnt: string }>(`
      SELECT COUNT(*) as cnt FROM dodo.dodo_users
      WHERE notification_enabled = true AND telegram_subscribed = true
    `);
    return parseInt(res.rows[0]?.cnt ?? '0');
  } finally {
    client.release();
  }
}

export async function getEligibleUserIds(): Promise<number[]> {
  const client = await pool.connect();
  try {
    const res = await client.query<{ telegram_id: string }>(`
      SELECT telegram_id FROM dodo.dodo_users
      WHERE notification_enabled = true AND telegram_subscribed = true
      ORDER BY id
    `);
    return res.rows.map(r => parseInt(r.telegram_id));
  } finally {
    client.release();
  }
}

export async function sendBroadcast(
  api: Api,
  draft: BroadcastDraft,
  userIds: number[],
  onProgress?: (sent: number, total: number) => void,
): Promise<BroadcastResult> {
  let totalSent = 0;
  let totalFailed = 0;

  for (let i = 0; i < userIds.length; i++) {
    const telegramId = userIds[i];
    try {
      if (draft.photoFileId) {
        await api.sendPhoto(telegramId, draft.photoFileId, {
          caption: draft.text,
          parse_mode: 'HTML',
        });
      } else {
        await api.sendMessage(telegramId, draft.text, { parse_mode: 'HTML' });
      }
      totalSent++;
    } catch {
      totalFailed++;
    }

    await new Promise(r => setTimeout(r, 50));

    if (onProgress && (i + 1) % 50 === 0) {
      onProgress(totalSent, userIds.length);
    }
  }

  return { totalSent, totalFailed };
}

export async function saveBroadcast(
  draft: BroadcastDraft,
  sentBy: number,
  result: BroadcastResult,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(
      `INSERT INTO dodo.dodo_broadcasts (text, photo_file_id, sent_by, total_sent, total_failed, sent_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [draft.text, draft.photoFileId ?? null, sentBy, result.totalSent, result.totalFailed],
    );
  } catch (err) {
    logger.error({ err }, 'Ошибка сохранения рассылки в БД');
  } finally {
    client.release();
  }
}
