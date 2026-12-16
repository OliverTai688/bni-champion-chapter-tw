// Tests for src/lib/a-qi/deck-recipe.ts (PLN-010 DK-006): the site checks 阿麒's 組裝清單 with the same rules
// as tools/weekly-deck/run_job.py, and keeps the 成品頁碼對照 for next week's base.
// Run: pnpm run test:deck-recipe (Node 24 strips the TypeScript types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRange, outputPageMap, pagesOf, recipeFromModel, validateRecipe, finishedDeckName } from '../src/lib/a-qi/deck-recipe.ts';

const inventory = {
  base: { kind: 'pptx', slides: 103, hidden: [] },
  files: {
    f1: { kind: 'pptx', slides: 11, hidden: [3] },
    f2: { kind: 'pptx', slides: 28, hidden: [19, 20] },
    f3: { kind: 'pdf', pages: 14 },
    f4: { kind: 'image' },
    f5: { kind: 'video' },
  },
};

test('ranges follow the runner', () => {
  assert.equal(checkRange('all', 3), true);
  assert.equal(checkRange('1-3,5', 5), true);
  assert.equal(checkRange('1-3,6', 5), false);
  assert.equal(checkRange('0', 5), false);
  assert.equal(checkRange('3-1', 5), false);
  assert.equal(checkRange('1 - 3', 5), false);
  assert.equal(checkRange('all', 0), false);
  assert.equal(checkRange(3, 5), false);
  assert.deepEqual(pagesOf('1-3,5', 9), [1, 2, 3, 5]);
  assert.deepEqual(pagesOf('all', 3), [1, 2, 3]);
});

test('a good recipe passes', () => {
  const recipe = {
    slides: [
      ['base', '1-3', '01 開場'],
      ['f1', '2', '02 來賓名單'],
      ['f2', '1-18', '07+08'],
      ['pdf:f3', 'all', '12 主題簡報'],
      ['base', '103', '18 結尾'],
    ],
    pdf_layout: ['base', 87],
  };
  assert.deepEqual(validateRecipe(recipe, inventory), []);
});

test('unknown codes, file names, images and pages out of range are refused', () => {
  const recipe = {
    slides: [
      ['f9', '1', 'x'],
      ['2026-12-17/來賓.pptx', '1', 'x'],
      ['f4', '1', 'x'],
      ['f1', '12', 'x'],
      ['pdf:f1', '1', 'x'],
      ['f3', '1', 'x'],
    ],
    pdf_layout: null,
  };
  const errors = validateRecipe(recipe, inventory);
  assert.equal(errors.length, 6);
  assert.match(errors[3], /f1 只有 11 頁/);
});

test('a PDF needs a layout page that exists', () => {
  const rows = [['pdf:f3', '1-2', '12']];
  assert.equal(validateRecipe({ slides: rows, pdf_layout: null }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: rows, pdf_layout: ['base', 104] }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: rows, pdf_layout: ['pdf:f3', 1] }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: rows, pdf_layout: ['f2', 5] }, inventory).length, 1, 'f2 is not opened by the runner');
  assert.deepEqual(validateRecipe({ slides: [...rows, ['f2', '1', '07']], pdf_layout: ['f2', 5] }, inventory), []);
  assert.deepEqual(validateRecipe({ slides: rows, pdf_layout: ['base', 87] }, inventory), []);
  assert.deepEqual(validateRecipe({ slides: [], pdf_layout: null }, inventory), ['組裝清單是空的']);
});

test('the model output becomes runner rows', () => {
  const recipe = recipeFromModel({
    slides: [{ source: ' f1 ', pages: '1 - 3', note: '02' }],
    pdfLayout: { source: '', page: 0 },
    checks: [],
  });
  assert.deepEqual(recipe, { slides: [['f1', '1-3', '02']], pdf_layout: null });
  assert.deepEqual(recipeFromModel({ slides: [{ source: 'base', pages: '5', note: '' }], pdfLayout: { source: 'base', page: 87 } })?.pdf_layout, ['base', 87]);
  assert.equal(recipeFromModel({ slides: 'x' }), null);
  assert.equal(recipeFromModel(null), null);
});

test('the page map numbers the finished deck', () => {
  const map = outputPageMap(
    {
      slides: [
        ['base', '1-3', '01 開場'],
        ['f1', '2', '02 來賓名單'],
        ['pdf:f3', 'all', '12 主題簡報'],
        ['f9', '1', '壞掉的列'],
        ['base', '103', '18 結尾'],
      ],
      pdf_layout: ['base', 87],
    },
    inventory,
  );
  assert.deepEqual(map, [
    { note: '01 開場', pages: '1-3' },
    { note: '02 來賓名單', pages: '4' },
    { note: '12 主題簡報', pages: '5-18' },
    { note: '壞掉的列', pages: '' },
    { note: '18 結尾', pages: '19' },
  ]);
});

test('finished deck name', () => {
  assert.equal(finishedDeckName('2026-12-17'), '第24屆20261217.pptx');
});

test('a video is one slide of its own', () => {
  const recipe = {
    slides: [
      ['base', '1-3', '01 開場'],
      ['video:f5', '1', '引薦分享影片'],
      ['base', '4', '會員分享收穫'],
    ],
    pdf_layout: null,
  };
  assert.deepEqual(validateRecipe(recipe, inventory), []);
  assert.deepEqual(outputPageMap(recipe, inventory).map((row) => row.pages), ['1-3', '4', '5']);
  assert.equal(validateRecipe({ slides: [['video:f5', '1-2', 'x']], pdf_layout: null }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: [['video:f4', '1', 'x']], pdf_layout: null }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: [['f5', '1', 'x']], pdf_layout: null }, inventory).length, 1);
});

test('text replacements ride on pptx rows', () => {
  const model = recipeFromModel({
    slides: [
      { source: 'f1', pages: '4-10', note: '09 來賓自我介紹', replace: [{ from: '20 SECONDS', to: '15 SECONDS' }, { from: '', to: 'x' }] },
      { source: 'base', pages: '1', note: '封面', replace: [] },
    ],
    pdfLayout: { source: '', page: 0 },
    checks: [],
  });
  assert.deepEqual(model.slides[0], ['f1', '4-10', '09 來賓自我介紹', [['20 SECONDS', '15 SECONDS']]]);
  assert.deepEqual(model.slides[1], ['base', '1', '封面']);
  assert.deepEqual(validateRecipe({ slides: [['f1', '4-10', 'x']], pdf_layout: null }, { ...inventory, files: { ...inventory.files, f1: { kind: 'pptx', slides: 11, hidden: [] } } }), []);
  assert.equal(validateRecipe({ slides: [['video:f5', '1', 'x', [['a', 'b']]]], pdf_layout: null }, inventory).length, 1);
  assert.equal(validateRecipe({ slides: [['base', '1', 'x', Array.from({ length: 11 }, () => ['a', 'b'])]], pdf_layout: null }, inventory).length, 1);
});
