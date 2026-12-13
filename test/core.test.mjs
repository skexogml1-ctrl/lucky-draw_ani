// index.html의 <script id="core"> 블록만 꺼내 실행해 순수 로직을 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const core = vm.runInNewContext(
  `${src}\n;({ mod, randInt, shuffle, slotAt, spinUpDistance, liveSlots, markDrawn, buildSlots, settingsError, defaultState, isSaved })`,
  { crypto, Uint32Array },
);

test('화살이 꽂힌 칸이 미리 정한 칸과 같고, 칸 가운데 60% 안에 꽂힌다 (1,000회)', () => {
  const { mod, randInt, slotAt, spinUpDistance } = core;
  for (let i = 0; i < 1000; i++) {
    const n = 1 + randInt(20);                    // 1~20칸 (추첨 중 1칸까지 줄어든다)
    const idx = randInt(n);
    const frac = 0.2 + 0.6 * randInt(1001) / 1000;
    const r0 = randInt(360000) / 1000;
    const H = randInt(360000) / 1000;
    const D = spinUpDistance(r0, idx, frac, n, H);
    assert.ok(D >= 360 && D < 720, `회전량 ${D}`);
    const local = H - (r0 + D);                   // 명중 순간 촉의 원판 좌표 각도
    assert.equal(slotAt(local, n), idx);
    const inSlot = mod(local, 360) / (360 / n) - idx;
    assert.ok(inSlot >= 0.2 - 1e-9 && inSlot <= 0.8 + 1e-9, `칸 안 위치 ${inSlot}`);
  }
});

test('뽑힌 칸은 경품·꽝 모두 빠지고, 남은 칸 순서는 그대로이며, 다 뽑으면 0칸이 된다', () => {
  const { liveSlots, markDrawn, randInt } = core;
  let slots = ['a', 'b', 'c', 'd', 'e'].map((label, i) => ({ id: 's' + i, type: i % 2 ? 'miss' : 'prize', label, drawn: false }));
  slots = markDrawn(slots, 's1');                       // 꽝
  assert.deepEqual(liveSlots(slots).map(s => s.label), ['a', 'c', 'd', 'e']);
  slots = markDrawn(slots, 's2');                       // 경품
  assert.deepEqual(liveSlots(slots).map(s => s.label), ['a', 'd', 'e']);
  while (liveSlots(slots).length) {
    const live = liveSlots(slots);
    slots = markDrawn(slots, live[randInt(live.length)].id);
  }
  assert.equal(slots.length, 5);                        // 원본 목록은 유지(처음부터 다시용)
  assert.equal(liveSlots(slots).length, 0);
});

test('칸 펼치기: 경품 수 + 꽝 수만큼 만들고, 이미 뽑힌 칸은 같은 이름에 넘겨준다', () => {
  const { buildSlots, markDrawn } = core;
  let s = buildSlots(['에어팟', '커피 쿠폰', '커피 쿠폰'], 2);
  assert.equal(s.length, 5);
  assert.equal(s.filter(x => x.type === 'miss' && x.label === '꽝').length, 2);
  assert.equal(new Set(s.map(x => x.id)).size, 5);
  // 커피 쿠폰 1개와 꽝 1개가 나간 뒤 경품을 하나 추가해도, 나간 칸은 계속 나간 상태
  s = markDrawn(s, s.find(x => x.label === '커피 쿠폰').id);
  s = markDrawn(s, s.find(x => x.type === 'miss').id);
  const t = buildSlots(['에어팟', '커피 쿠폰', '커피 쿠폰', '텀블러'], 2, s);
  assert.equal(t.length, 6);
  assert.equal(t.filter(x => x.drawn).length, 2);
  assert.equal(t.filter(x => x.drawn && x.label === '커피 쿠폰').length, 1);
  assert.equal(t.filter(x => x.drawn && x.type === 'miss').length, 1);
  assert.equal(t.find(x => x.label === '텀블러').drawn, false);
});

test('칸 개수 제한: 2~20칸, 꽝 0 이상, 경품 이름 필수', () => {
  const { settingsError } = core;
  assert.equal(settingsError(['a'], 1), '');
  assert.equal(settingsError(['a', 'b'], 0), '');
  assert.match(settingsError(['a'], 0), /최소/);
  assert.match(settingsError(Array(15).fill('a'), 6), /최대/);
  assert.equal(settingsError(Array(15).fill('a'), 5), '');
  assert.match(settingsError(['a', 'b'], -1), /0 이상/);
  assert.match(settingsError(['a', ' '], 1), /이름/);
});

test('저장 형식 확인: 기본값은 통과하고, 앞뒤가 안 맞는 값은 거른다', () => {
  const { defaultState, isSaved } = core;
  const d = defaultState();
  assert.ok(isSaved(d));
  assert.ok(isSaved(JSON.parse(JSON.stringify(d))));
  assert.ok(!isSaved(null));
  assert.ok(!isSaved({ ...d, missCount: d.missCount + 1 }));             // 칸 수가 안 맞음
  assert.ok(!isSaved({ ...d, slots: d.slots.map(s => ({ ...s, id: 's1' })) })); // id 중복
  assert.ok(!isSaved({ ...d, soundOn: 'yes' }));
});

test('섞기는 원소를 잃거나 늘리지 않는다', () => {
  const a = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual([...core.shuffle(a)].sort((x, y) => x - y), a);
});
