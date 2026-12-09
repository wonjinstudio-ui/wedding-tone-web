// 작업 진행 화면에 보내는 값(2026-12-09: 다운로드 남은 시간 계산용 elapsed_s)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobView } from '../src/db.js';

const row = (o) => ({ id: 'j', kind: 'export', state: 'running', progress: 0.3, message: 'm', params: '{}', result: null, error: null,
  created_at: '2026-12-09T10:00:00+00:00', started_at: null, finished_at: null, ...o });

test('진행 중인 작업은 시작한 뒤 지난 초(서버 시계)를 붙임', () => {
  const started = new Date(Date.now() - 90_000).toISOString();
  const v = jobView(row({ started_at: started }));
  assert.ok(v.elapsed_s >= 89 && v.elapsed_s <= 92, String(v.elapsed_s));
});

test('기다리는 중이거나 끝난 작업은 null', () => {
  assert.equal(jobView(row({ state: 'queued' })).elapsed_s, null);
  assert.equal(jobView(row({ state: 'done', started_at: '2026-12-09T10:00:00+00:00' })).elapsed_s, null);
  assert.equal(jobView(row({ started_at: 'x' })).elapsed_s, null);
});
