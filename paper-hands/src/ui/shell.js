// @ts-check
/**
 * Tab shell (DESIGN §15): every tab is a row of full-screen swipe pages. Nothing scrolls: long
 * lists are paged, and each list fits itself to the room it has (rows per page shrink or grow
 * until the page fits). Rare screens are views: a page swaps to them with a Back button.
 */
import { makePager } from './pager.js';
import { onTap, setHtml } from './dom.js';

/** @typedef {import('./app.js').Ctx} Ctx */
/** @typedef {import('../sim/state.js').State} State */

/**
 * @typedef {Object} PageApi
 * @property {Record<string, any>} st this page's own state (list pages, segment picks)
 * @property {(id:string, rows:string[], opt?:{cols?:number, empty?:string, max?:number}) => string} list a paged list that fits the page
 * @property {(id:string, opts:[string, string][], def:string) => [string, string]} seg a segmented control: returns [html, picked]
 */
/**
 * @typedef {Object} PageDef
 * @property {string} id
 * @property {string} name
 * @property {(S: State) => boolean} [when] shown only when true
 * @property {(S: State, ctx: Ctx, P: PageApi) => string} [html]
 * @property {(a: string, v: string, w: string, ctx: Ctx, P: PageApi) => boolean|void} [tap]
 * @property {boolean} [live] redraw every market tick
 * @property {(S: State, ctx: Ctx) => string} [key] extra redraw key
 * @property {() => {mount:(el:HTMLElement, ctx:Ctx)=>void, update:(ctx:Ctx)=>void, unmount:()=>void}} [custom]
 * @property {boolean} [fit] the page lays itself out (market Trade)
 * @property {Record<string, PageView>} [views] full-page views opened from a button ("view:id"), with a Back button
 */
/**
 * @typedef {Object} PageView
 * @property {string} name
 * @property {(S: State, ctx: Ctx, P: PageApi) => string} html
 */

/**
 * @param {string} tab
 * @param {PageDef[]} defs
 */
export function tabScreen(tab, defs) {
  /** @type {HTMLElement} */ let root;
  /** @type {import('./pager.js').Pager|null} */ let pager = null;
  /** @type {PageDef[]} */ let vis = [];
  let visKey = '';
  /** @type {string[]} */ let keys = [];
  /** @type {HTMLElement[]} */ let bodies = [];
  /** @type {Record<string, any>} */ const custom = {};
  /** @type {Record<string, Record<string, any>>} */ const states = {};

  /** @param {string} id */
  const stOf = (id) => (states[id] = states[id] || { pl: {}, per: {}, seg: {} });

  /** @param {PageDef} d @returns {PageApi} */
  function api(d) {
    const st = stOf(d.id);
    return {
      st,
      list(id, rows, opt = {}) {
        const cols = opt.cols || 1;
        const per = Math.max(cols, Math.min(opt.max || 40, st.per[id] || 6 * cols));
        const pages = Math.max(1, Math.ceil(rows.length / per));
        const pg = Math.min(st.pl[id] || 0, pages - 1);
        st.pl[id] = pg;
        const body = rows.slice(pg * per, (pg + 1) * per).join('') || `<p class="small muted">${opt.empty || 'Nothing here yet.'}</p>`;
        const foot = pages > 1 ? `<div class="pfoot"><button data-act="pl:${id}:-1" ${pg === 0 ? 'disabled' : ''} aria-label="Previous page">‹</button><span>${pg + 1}/${pages}</span><button data-act="pl:${id}:1" ${pg >= pages - 1 ? 'disabled' : ''} aria-label="Next page">›</button></div>` : '';
        return `<div class="plist${cols > 1 ? ` grid c${cols}` : ''}" data-list="${id}" data-n="${rows.length}" data-cols="${cols}">${body}</div>${foot}`;
      },
      seg(id, opts, def) {
        const pick = opts.some((o) => o[0] === st.seg[id]) ? st.seg[id] : def;
        return [`<div class="seg subtabs">${opts.map(([k, n]) => `<button data-act="seg:${id}:${k}" class="${pick === k ? 'on' : ''}">${n}</button>`).join('')}</div>`, pick];
      },
    };
  }

  /** Render page j, then fit its lists. @param {number} j @param {Ctx} ctx */
  function render(j, ctx) {
    const d = vis[j];
    const el = bodies[j];
    if (!d.html || !el) return;
    const P = api(d);
    // Typed text survives redraws (pages redraw on every market tick).
    const draw = () => {
      /** @type {Record<string, string>} */ const typed = {};
      const focus = /** @type {HTMLElement|null} */ (document.activeElement);
      const fid = focus && el.contains(focus) ? focus.id : '';
      for (const i of /** @type {HTMLInputElement[]} */ ([...el.querySelectorAll('input[id]')])) if (i.value !== i.defaultValue) typed[i.id] = i.value;
      const v = d.views && P.st.view ? d.views[P.st.view] : null;
      setHtml(el, v ? `<div class="vhead"><button class="ghost tiny" data-act="back">‹ Back</button><b>${v.name}</b></div>${v.html(ctx.S, ctx, P)}` : d.html ? d.html(ctx.S, ctx, P) : '');
      for (const [id, v] of Object.entries(typed)) { const i = /** @type {HTMLInputElement|null} */ (el.querySelector(`#${id}`)); if (i) i.value = v; }
      if (fid) /** @type {HTMLElement|null} */ (el.querySelector(`#${fid}`))?.focus();
    };
    draw();
    if (!el.offsetHeight) return;
    // Fit: shrink lists that overflow, grow lists with a spare row.
    for (let guard = 0; guard < 12; guard++) {
      let changed = false;
      for (const l of /** @type {HTMLElement[]} */ ([...el.querySelectorAll('[data-list]')])) {
        const id = l.dataset.list || '';
        const n = Number(l.dataset.n || 0);
        const cols = Number(l.dataset.cols || 1);
        const per = P.st.per[id] || 6 * cols;
        const over = l.scrollHeight > l.clientHeight + 1 || el.scrollHeight > el.clientHeight + 1;
        const last = /** @type {HTMLElement|null} */ (l.lastElementChild);
        const rowH = last ? last.offsetHeight + 6 : 40;
        const free = last ? l.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom : 0;
        if (over && per > cols) { P.st.per[id] = per - cols; changed = true; }
        else if (!over && free > rowH && per < n) { P.st.per[id] = per + cols; changed = true; }
      }
      if (!changed) break;
      el.dataset.h = '';
      /** @type {any} */ (el)._h = undefined;
      draw();
    }
  }

  /** @param {Ctx} ctx */
  function build(ctx) {
    for (const k of Object.keys(custom)) { custom[k].unmount(); delete custom[k]; }
    vis = defs.filter((d) => !d.when || d.when(ctx.S));
    visKey = vis.map((d) => d.id).join(',');
    const pages = /** @type {Record<string, string>} */ (ctx.ui.pages || (ctx.ui.pages = {}));
    const start = Math.max(0, vis.findIndex((d) => d.id === pages[tab]));
    // A view asked for before this tab was open ("page/view").
    const want = ctx.ui.pendView;
    if (want) { ctx.ui.pendView = ''; const [pid, vid] = want.split('/'); stOf(pid).view = vid || ''; }
    pager = makePager(root, vis.map((d) => d.name), start, (i) => {
      if (!vis[i]) return;
      // Swiping away closes any open view on the other pages.
      for (const d of vis) if (d.id !== vis[i].id && states[d.id]) states[d.id].view = '';
      pages[tab] = vis[i].id;
      ctx.saveUi();
    });
    keys = vis.map(() => '');
    bodies = vis.map((d, i) => {
      const sec = /** @type {import('./pager.js').Pager} */ (pager).pages[i];
      if (d.custom) {
        sec.classList.add('fit');
        const c = d.custom();
        custom[d.id] = c;
        c.mount(sec, ctx);
        return sec;
      }
      const body = document.createElement('div');
      body.className = 'pgb';
      sec.replaceChildren(body);
      return body;
    });
  }

  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      visKey = '';
      onTap(root, (act) => {
        if (!pager) return;
        const d = vis[pager.index()];
        if (!d || d.custom) return;
        const [a, v, w] = act.split(':');
        const P = api(d);
        if (a === 'pl') { P.st.pl[v] = Math.max(0, (P.st.pl[v] || 0) + Number(w)); keys.fill(''); return; }
        if (a === 'seg') { P.st.seg[v] = w; keys.fill(''); return; }
        if (a === 'view') { P.st.view = v || ''; P.st.pl = {}; keys.fill(''); return; }
        if (a === 'back') { P.st.view = ''; keys.fill(''); return; }
        if (a === 'go') { ctx.goPage(v, w); return; }
        if (a === 'sym') { ctx.ui.sym = v; ctx.saveUi(); ctx.goPage('market', 'trade'); return; }
        if (d.tap) d.tap(a, v, w, ctx, P);
        keys.fill('');
      });
      build(ctx);
    },
    unmount() {
      for (const k of Object.keys(custom)) { custom[k].unmount(); delete custom[k]; }
    },
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const now = defs.filter((d) => !d.when || d.when(S)).map((d) => d.id).join(',');
      if (now !== visKey) build(ctx);
      if (!pager) return;
      const i = pager.index();
      for (const j of [i, i - 1, i + 1]) {
        const d = vis[j];
        if (!d) continue;
        if (d.custom) { if (j === i) custom[d.id].update(ctx); continue; }
        const k = `${ctx.rev}|${S.day}|${S.phase}|${d.live && S.phase === 'market' ? S.tick : ''}|${d.key ? d.key(S, ctx) : ''}`;
        if (keys[j] === k) continue;
        keys[j] = k;
        render(j, ctx);
      }
    },
    /** Jump to a page by id (or the first page); "page/view" also opens a view. @param {string} [id] */
    goto(id) {
      if (!pager) return;
      const [pid, vid] = (id || '').split('/');
      const j = pid ? vis.findIndex((d) => d.id === pid) : 0;
      if (j < 0) return;
      pager.go(j);
      stOf(vis[j].id).view = vid || '';
      keys.fill('');
    },
  };
}
