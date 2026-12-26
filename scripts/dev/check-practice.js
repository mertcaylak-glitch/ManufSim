// Uses the practice tab of every operation like a person would; run in the page with drive-ui.mjs, in several parts at once:
//   [{ "open": "" }, { "file": "scripts/dev/check-practice.js", "set": "globalThis.PART = [0, 3]", "to": "practice0.json" }]
// Shows the solution, types the result, answers the second question, opens the case in the simulator and compares the numbers.
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, what) => { for (let i = 0; i < 200; i++) { const x = f(); if (x) return x; await wait(10); } throw new Error('missing: ' + what); };
const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const type = (el, x) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, x); el.dispatchEvent(new Event('input', { bubbles: true })); };
await until(() => $('.nav-item'), 'menu');
const turkish = document.documentElement.lang === 'tr';
const ops = $$('.nav-item[data-op]').map((b) => [b.dataset.mod, b.dataset.op]);
const [part, of] = globalThis.PART ?? [0, 1];
const bad = []; let count = 0, opened = 0; const without = [];
const ENGLISH = /\b(the|of|and|with|for|from|to|at|is|speed|diameter|thickness|length|force|time|rate|angle|given|same|every|per)\b/i;
for (const [n, [mod, op]] of ops.entries()) {
  if (n % of !== part) continue;
  const name = `${mod}/${op}`;
  try {
    $(`.nav-item[data-mod="${mod}"][data-op="${op}"]`).click(); await wait(30);
    const tab = $$('[role=tab]').find((b) => /^(Practice|Alıştırma)$/.test(b.textContent));
    if (!tab) { without.push(name); continue; }
    tab.click();
    await until(() => $('.practice'), 'panel');
    for (let k = 0; k < 4; k++) {
      $('.practice .practice-head-actions .seg-btn').click(); await wait(15); // this operation: a new question
      count++;
      const text = (e) => { const c = e.cloneNode(true); $$('.tex', c).forEach((t) => t.remove()); return c.textContent; };
      if ($('.practice .steps')) bad.push([name, 'solution open at the start']);
      $$('.practice-actions button')[0].click(); await until(() => $('.practice .steps li'), 'steps');
      const result = $('.practice [role=status] b').textContent;
      type($('.practice-answer input'), result.split(' ')[0].replace('.', ',')); await wait(5);
      $('.practice-answer button').click(); await wait(10);
      if (!$('.practice [role=status] .verdict.right')) bad.push([name, 'its own result is not accepted', result, $('.practice [role=status]').textContent]);
      $$('.practice-trends button')[k % 3].click(); await wait(10);
      const marks = [$$('.practice-trends .is-right').length, $$('.practice-trends .is-wrong').length].join();
      if (marks !== '1,0' && marks !== '1,1') bad.push([name, 'marks', marks]);
      // KaTeX ends a symbol with an index with an invisible space of 2 px
      for (const e of $$('.practice, .given > div, .given dd, .verdict, .practice-change p, .practice-answer, .practice-head')) if (e.scrollWidth > e.clientWidth + 3) bad.push([name, 'too wide', e.className, text(e).slice(0, 80)]);
      const said = [...$$('.given dt, .given dd, .practice-answer label, .practice-change p, .practice-actions, .verdict')].map(text);
      for (const s of said) {
        if (turkish && ENGLISH.test(s)) bad.push([name, 'English', s.slice(0, 90)]);
        if (/NaN|undefined|Infinity|\{|\}|—$|\(0 = /.test(s)) bad.push([name, 'text', s.slice(0, 90)]);
      }
      if (k === 0) {
        $$('.practice-actions button').at(-1).click(); await wait(80);
        const main = $$('.results .outputs dd').map((d) => d.textContent.trim());
        if (!main.some((d) => d.replace(/\s+/g, ' ') === result.replace(/\s+/g, ' ').trim())) bad.push([name, 'simulator shows another result', result, main.slice(0, 4).join(' | ')]);
        else opened++;
        if (!$('.practice .steps')) bad.push([name, 'question lost']);
      }
    }
  } catch (e) { bad.push([name, String(e.message ?? e)]); }
}
return JSON.stringify({ count, opened, without, bad }, null, 1);
