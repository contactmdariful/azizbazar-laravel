import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAMP_COLUMN } from './client';

const schema = JSON.parse(readFileSync(resolve(__dirname, '../../../../backend/database/schema_meta.json'), 'utf8'));

describe('polling stand-in for realtime', () => {
  it('watches every live admin table by a column it really has', () => {
    const tables = ['orders', 'order_events', 'courier_tracking_events', 'order_returns', 'pickup_batches', 'pickup_batch_items', 'order_courier_notes', 'order_return_items'];
    for (const table of tables) {
      expect(Object.keys(schema[table].columns), table).toContain(STAMP_COLUMN[table] || 'updated_at');
    }
  });
});
