import assert from 'node:assert/strict'
import test from 'node:test'
import { buildChapterBindingPatch, chapterNodeIds, groupOutlineBindings } from '../src/views/knowledge/kp/chapter-bindings.js'

const oldOutline = '90071992547409931'
const otherOutline = '90071992547409932'
const nextOutline = '90071992547409933'
const pendingOutline = '90071992547409934'
const oldChapter = '90071992547409941'
const anotherChapter = '90071992547409942'
const newChapter = '90071992547409943'
const originals = groupOutlineBindings([
  { outlineId: oldOutline, nodeId: oldChapter },
  { outlineId: oldOutline, nodeId: anotherChapter },
  { outlineId: otherOutline, nodeId: '57' },
  { outlineId: pendingOutline, nodeId: null }
])

test('prefills all saved locations and ignores untouched or reordered locations', () => {
  assert.deepEqual(chapterNodeIds(originals.get(oldOutline)), [oldChapter, anotherChapter])
  assert.deepEqual(chapterNodeIds(originals.get(pendingOutline)), [])
  assert.deepEqual(buildChapterBindingPatch(
    [oldOutline, otherOutline, pendingOutline], originals,
    new Map([[oldOutline, [anotherChapter, oldChapter]]])
  ), [])
})

test('replaces selected positions and preserves other outlines', () => {
  assert.deepEqual(buildChapterBindingPatch(
    [oldOutline, otherOutline, pendingOutline], originals,
    new Map([[oldOutline, [anotherChapter, newChapter]]])
  ), [{ outlineId: oldOutline, nodeIds: [anotherChapter, newChapter] }])
})

test('moves to a chapter in another outline and explicitly removes old bindings', () => {
  assert.deepEqual(buildChapterBindingPatch(
    [otherOutline, nextOutline], originals,
    new Map([[nextOutline, [newChapter]], [oldOutline, [anotherChapter]]])
  ), [
    { outlineId: oldOutline, nodeIds: [] },
    { outlineId: nextOutline, nodeIds: [newChapter] }
  ])
})

test('clearing chapter selections keeps the outline available for later placement', () => {
  assert.deepEqual(buildChapterBindingPatch(
    [oldOutline, otherOutline], originals, new Map([[oldOutline, []]])
  ), [{ outlineId: oldOutline, nodeIds: [] }])
})
