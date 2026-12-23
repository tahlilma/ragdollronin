// Choosing the next map when a duel is won. The relay deals the cards and counts; this only shows them.
// Number keys work while the mouse is captured, clicks when it is free (the duel menu).
import { PVP_MAPS } from './levels.js';
import { Net } from './net.js';

const $ = (id) => document.getElementById(id);
export const picture = (i) => `img/maps/${PVP_MAPS[i].pic}.jpg`;

export const Ballot = {
  on: false,
  open(o) {
    const last = o.opts.length - 1; $('voteCards').innerHTML = o.opts.map((m, i) => { const M = PVP_MAPS[m]; return `<button class="vote" data-act="vote" data-i="${i}" tabindex="-1"><img src="${picture(m)}" alt="" width="320" height="180"><kbd>${i + 1}</kbd><b>${M.name}</b><span class="what">${i === last ? 'Stay on this ground' : M.what}</span><span class="who"></span></button>`; }).join('');
    this.on = true; this.sec = -1; $('vote').classList.remove('hidden'); this.draw(o); this.tick(o);
  },
  draw(o) {
    const n = o.opts.map(() => 0); for (const i of o.by.values()) n[i]++; const top = Math.max(...n);
    document.querySelectorAll('#voteCards .vote').forEach((e, i) => {
      e.classList.toggle('on', o.by.get(Net.id) === i); e.classList.toggle('lead', top > 0 && n[i] === top); const w = e.querySelector('.who'); w.textContent = '';
      for (const [id, k] of o.by) if (k === i) { const r = Net.roster.get(id); if (!r) continue; const d = document.createElement('i'); d.style.background = r.color; d.title = r.name; w.appendChild(d); }
    });
  },
  tick(o) { const s = Math.max(1, Math.ceil(o.t)); if (this.on && s !== this.sec) { this.sec = s; $('voteTime').textContent = s; } },
  close() { if (!this.on) return; this.on = false; $('vote').classList.add('hidden'); },
};
// read straight from the keyboard: someone may have a number key bound to a move, and for these seconds it means the map
addEventListener('keydown', (e) => {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (!Ballot.on || !m || e.repeat || !Net.over || !Net.over.opts || m[1] > Net.over.opts.length) return;
  const s = document.querySelector('.screen:not(.hidden)'); if (s && s.id !== 'pause') return; e.stopImmediatePropagation(); Net.vote(m[1] - 1);
}, true);
