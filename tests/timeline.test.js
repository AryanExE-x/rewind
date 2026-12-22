import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// history.js is a classic browser script so the static preview can run via file://.
const source = readFileSync(new URL('../dist/history.js', import.meta.url), 'utf8');
const { buildTimelineScale, buildHistory } = runInNewContext(source + '\n({ buildTimelineScale, buildHistory })');

function live(days) {
  const commits = days.map((day, i) => ({ day, additions: i, deletions: 1 }));
  return { isLive: true, commits: [null, ...commits] };
}

function checkPositions(scale, start, end) {
  assert.equal(scale.commitAt(0), start);
  assert.equal(scale.commitAt(1), end);
  let previous = 0;
  for (let i = start; i <= end; i++) {
    const x = scale.position(i);
    assert.ok(x > previous && x < 1);
    assert.equal(scale.commitAt(x), i);
    previous = x;
  }
}

test('40 commits on three dates have 40 selectable bars and three date groups', () => {
  const repo = live([...Array(20).fill(0), ...Array(17).fill(1), ...Array(3).fill(2)]);
  const scale = buildTimelineScale(repo, 1, 40);
  checkPositions(scale, 1, 40);
  assert.equal(scale.values.length, 40);
  assert.equal(scale.values[9], 10);
  assert.equal(scale.dates.length, 3);
  for (const [i, last] of [[1, 20], [2, 37]]) {
    const boundary = scale.dates[i].left;
    assert.ok(scale.position(last) < boundary && boundary < scale.position(last + 1));
  }
});

test('one commit, same-day subsets and out-of-order author dates preserve replay order', () => {
  const repo = live([5, 4, 4, 4, 1, 2]);
  for (const [start, end] of [[1, 1], [2, 4], [1, 6]]) {
    const scale = buildTimelineScale(repo, start, end);
    checkPositions(scale, start, end);
    assert.equal(scale.values.length, end - start + 1);
  }
});

test('long histories keep a bar per commit and scrubbing never reverses across gaps', () => {
  const repo = buildHistory();
  const scale = buildTimelineScale(repo, 1, repo.total);
  checkPositions(scale, 1, repo.total);
  assert.equal(scale.values.length, repo.total);
  let previous = 1;
  for (let i = 0; i <= 4000; i++) {
    const next = scale.commitAt(i / 4000);
    assert.ok(next >= previous);
    previous = next;
  }
});

test('compact bars grow until the commit slots and day gaps fill the available width', () => {
  const repo = live([...Array(10).fill(0), 1, ...Array(12).fill(2)]);
  const scale = buildTimelineScale(repo, 1, 23);
  const compact = scale.layout(1400);
  assert.ok(compact.width < 120);
  assert.ok(compact.barWidth > 3 && compact.barWidth < 4);
  assert.ok(compact.width > buildTimelineScale(live(Array(23).fill(0)), 1, 23).layout(1400).width);
  for (const available of [320, 768, 1400]) {
    const narrow = scale.layout(available, 0);
    const medium = scale.layout(available, 10);
    const fit = scale.layout(available, Infinity);
    assert.ok(narrow.barWidth < compact.barWidth && compact.barWidth < medium.barWidth);
    assert.ok(medium.barWidth < fit.barWidth && medium.width < fit.width);
    assert.equal(fit.width, available);
    assert.deepEqual(scale.layout(available, fit.maxStep * 2), fit);
    for (const { width, barWidth } of [narrow, compact, medium, fit]) {
      assert.ok(scale.position(1) * width >= barWidth / 2);
      assert.ok(scale.position(23) * width + barWidth / 2 <= width);
    }
  }
});
