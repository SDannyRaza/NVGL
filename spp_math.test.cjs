'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => readFileSync(path.join(__dirname, 'public', name), 'utf8');
const library = source('vendor/katex-0.16.47.min.js');
const adapter = source('spp_math.js');

function browser() {
  const scripts = [];
  const document = {
    getElementById: () => ({dataset: {src: '/vendor/katex-0.16.47.min.js?v=test'}}),
    createElement: () => ({remove() {}}),
    head: {append: script => scripts.push(script)}
  };
  const context = vm.createContext({document});
  context.window = context;
  vm.runInContext(adapter, context);
  return {api: context.SPPMath, scripts, load() {
    // Use the same UMD distribution as the browser.
    vm.runInContext(library, context);
    scripts.at(-1).onload();
  }};
}

test('one local math download serves all 38 SPP lessons as accessible MathML', async () => {
  const {api, scripts, load} = browser();
  assert.equal(scripts.length, 0);
  const first = api.ready(), second = api.ready();
  assert.equal(first, second);
  assert.equal(scripts.length, 1);
  assert.match(scripts[0].src, /katex.*\?v=test$/);
  load();
  assert.equal(await first, true);
  const lessons = JSON.parse(source('spp_multi_content.json')).flatMap(chapter => chapter.lessons);
  assert.equal(lessons.length, 38);
  for (const lesson of lessons) {
    assert.ok(lesson.formula_tex, lesson.title);
    assert.ok(lesson.terms.length >= 2, lesson.title + ' has a symbol glossary');
    for (const term of lesson.terms) {
      assert.ok(term.symbol && term.meaning, lesson.title);
      assert.match(api.render(term.symbol, false), /<math\b/, lesson.title + ': ' + term.symbol);
    }
    assert.match(api.terms(lesson.terms), /Meaning of each term/);
    assert.doesNotMatch(api.terms(lesson.terms), /spp-tex-source/);
    const html = api.render(lesson.formula_tex);
    assert.match(html, /<math\b/, lesson.title + ' could not be typeset');
    assert.match(html, /encoding="application\/x-tex"/);
    assert.doesNotMatch(html, /katex-error|spp-tex-source/);
  }
  assert.match(api.render('1+2', false), /<math\b/);
  assert.equal(scripts.length, 1);
});

test('unavailable math stays readable, escapes markup and allows a later retry', async () => {
  const {api, scripts, load} = browser();
  const pending = api.ready();
  scripts[0].onerror();
  assert.equal(await pending, false);
  assert.match(api.render('<img src=x>'), /&lt;img src=x&gt;/);
  const retried = api.ready();
  assert.equal(scripts.length, 2);
  load();
  assert.equal(await retried, true);
  assert.doesNotMatch(api.render(String.raw`\href{javascript:alert(1)}{x}`), /<a\b/);
});
