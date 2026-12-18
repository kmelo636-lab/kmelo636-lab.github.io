/* Visor de reportes estilo Power BI con datos ficticios.
   Lee data/specs.json (páginas y visuales) y data/<reporte>.json (tablas), y calcula las medidas en el navegador. */
(function () {
  'use strict';
  const SORT = { 'dCalendario[NombreMes]': 'Mes', 'dCalendario[MesAnio]': 'AnioMes', 'dCalendario[Semana]': 'InicioSemana', 'dCalendario[Dia]': 'Dia', 'dMonto[Unidad]': 'Orden' };
  const COLORS = ['#0F172A', '#0284C7', '#94A3B8', '#F59E0B', '#7C3AED'];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- utilidades de medidas
  const sum = (rows, c) => (rows.length ? rows.reduce((a, r) => a + (+r[c] || 0), 0) : null);
  const div = (a, b) => (a == null || b == null || !b ? null : a / b);
  const distinct = (rows, f) => new Set(rows.map(typeof f === 'function' ? f : (r) => r[f])).size;
  const byKey = (rows, f) => { const m = new Map(); rows.forEach((r) => { const k = typeof f === 'function' ? f(r) : r[f]; (m.get(k) || m.set(k, []).get(k)).push(r); }); return m; };
  const avgGroups = (rows, k, c) => { if (!rows.length) return null; const g = byKey(rows, k); let s = 0; g.forEach((v) => (s += sum(v, c))); return s / g.size; };
  const ult = (rows, c) => { if (!rows.length) return null; const m = rows.reduce((a, r) => (r[c] > a ? r[c] : a), ''); return 'Datos al ' + m.slice(8, 10) + '-' + m.slice(5, 7) + '-' + m.slice(0, 4); };
  const facturados = (F, ft, filt, pt, col) => {
    const fr = F.t(ft).filter(filt || (() => true));
    if (!fr.length) return null;
    const ms = new Set(fr.map((r) => r['dCalendario[AnioMes]']));
    return sum(F.t(pt).filter((r) => ms.has(r['dCalendario[AnioMes]'])), col);
  };
  const bajoMeta = (rows, ok) => { const g = byKey(rows, 'IdTecnico'); let n = 0; g.forEach((v) => { if (ok(v) === false) n++; }); return n; };

  const MEASURES = {
    proyeccion: {
      'Divisor': (F) => ({ '$': 1, 'M$': 1e3, 'MM$': 1e6 })[F.sel('dMonto[Unidad]')] || 1e6,
      'Proyección': (F) => div(sum(F.t('fProyeccion'), 'Monto'), F.m('Divisor')),
      'Facturación': (F) => div(sum(F.t('fFacturacion'), 'MontoFacturado'), F.m('Divisor')),
      'Proyección meses facturados': (F) => div(facturados(F, 'fFacturacion', null, 'fProyeccion', 'Monto'), F.m('Divisor')),
      'Variación %': (F) => { const p = F.m('Proyección meses facturados'), f = F.m('Facturación'); return div(f == null || p == null ? null : f - p, p); },
      'Precisión %': (F) => { const v = F.m('Variación %'); return v == null ? null : 1 - Math.abs(v); },
      'Días de anticipación': (F) => { const r = F.t('fFacturacion'); if (!r.length) return null; return r.reduce((a, x) => { const m = new Date(x.MesServicio); const fin = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)); return a + (new Date(x.FechaEmision) - fin) / 864e5; }, 0) / r.length; },
      'Proyección cierre de mes': (F) => { const hab = F.cal().filter((r) => r.EsHabil === 1).length, trab = distinct(F.t('fProyeccion'), 'Fecha'); return trab ? div(F.m('Proyección'), trab) * hab : null; },
      'Actividades': (F) => sum(F.t('fProyeccion'), 'Actividades'),
      'Técnicos promedio': (F) => avgGroups(F.t('fProyeccion'), 'Fecha', 'Tecnicos'),
      'Producción por técnico': (F) => div(F.m('Actividades'), sum(F.t('fProyeccion'), 'Tecnicos')),
      'Última actualización': (F) => ult(F.t('fProyeccion'), 'Fecha'),
    },
    productividad: {
      'Actividades': (F) => sum(F.t('fMovil'), 'Actividades'),
      'Jornadas presentes': (F) => sum(F.t('fMovil'), 'Presente'),
      'Técnicos presentes por día': (F) => avgGroups(F.t('fMovil'), 'Fecha', 'Presente'),
      'Promedio producción': (F) => div(F.m('Actividades'), F.m('Jornadas presentes')),
      'Meta producción': (F) => { const r = F.t('fMovil'); return div(r.reduce((a, x) => a + x.Presente * x['dMeta[MetaDiaria]'], 0), F.m('Jornadas presentes')); },
      'Cumplimiento de meta %': (F) => div(F.m('Promedio producción'), F.m('Meta producción')),
      'Asistencia %': (F) => { const r = F.t('fMovil'); return r.length ? sum(r, 'Presente') / r.length : null; },
      'Móvil equivalente': (F) => { const m = F.m('Meta producción'); return m ? div(F.m('Actividades'), m * distinct(F.t('fMovil'), 'Fecha')) : null; },
      'Participación %': (F) => div(F.m('Actividades'), sum(F.t('fMovil', ['dTecnico[EmpresaPrestadora]']), 'Actividades')),
      'Técnicos bajo meta': (F) => { const r = F.t('fMovil'); if (!r.length) return null; return bajoMeta(r, (v) => { const p = sum(v, 'Presente'); return p ? sum(v, 'Actividades') / p >= v[0]['dMeta[MetaDiaria]'] : null; }); },
      'Última actualización': (F) => ult(F.t('fMovil'), 'Fecha'),
    },
    calidad: {
      'Actividades': (F) => sum(F.t('fCalidad'), 'Actividades'),
      'Trabajos repetidos': (F) => sum(F.t('fCalidad'), 'Fallas'),
      'Repetición %': (F) => div(F.m('Trabajos repetidos'), F.m('Actividades')),
      'Calidad %': (F) => { const r = F.m('Repetición %'); return r == null ? null : 1 - r; },
      'Meta calidad %': () => 0.94,
      'Calidad acumulada del mes %': (F) => {
        const c = F.cal(); if (!c.length) return null;
        const max = c.reduce((a, r) => (r.Fecha > a ? r.Fecha : a), ''), ini = max.slice(0, 8) + '01';
        const r = F.t('fCalidad', ['dCalendario[Dia]']).filter((x) => x.Fecha >= ini && x.Fecha <= max);
        const a = sum(r, 'Actividades'); return a ? 1 - sum(r, 'Fallas') / a : null;
      },
      'Actividades por técnico': (F) => sum(F.t('fCalidadTecnico'), 'Actividades'),
      'Repetidos por técnico': (F) => sum(F.t('fCalidadTecnico'), 'Fallas'),
      'Calidad técnico %': (F) => { const a = F.m('Actividades por técnico'); return a ? 1 - F.m('Repetidos por técnico') / a : null; },
      'Técnicos bajo meta': (F) => { const r = F.t('fCalidadTecnico'); if (!r.length) return null; return bajoMeta(r, (v) => { const a = sum(v, 'Actividades'); return a ? 1 - sum(v, 'Fallas') / a >= 0.94 : null; }); },
      'Última actualización': (F) => ult(F.t('fCalidad'), 'Fecha'),
    },
    millicom: {
      'Proyección ATC (MM$)': (F) => div(sum(F.t('fATC'), 'Valor'), 1e6),
      'Facturación ATC (MM$)': (F) => div(sum(F.t('fFacturacion').filter((r) => r.Proyecto === 'Atención al Cliente'), 'MontoFacturado'), 1e6),
      'Variación ATC %': (F) => { const p = facturados(F, 'fFacturacion', (r) => r.Proyecto === 'Atención al Cliente', 'fATC', 'Valor'), f = F.m('Facturación ATC (MM$)'); return p == null || f == null ? null : (f * 1e6 - p) / p; },
      'Órdenes': (F) => sum(F.t('fATC'), 'Ordenes'),
      'Puntos baremo': (F) => sum(F.t('fATC'), 'Puntos'),
      'Jornadas técnico': (F) => { const r = F.t('fATC'); return r.length ? distinct(r, (x) => x.Fecha + x.IdTecnico) : null; },
      'Puntos por técnico-día': (F) => div(F.m('Puntos baremo'), F.m('Jornadas técnico')),
      'Meta puntos por día': (F) => (F.m('Jornadas técnico') ? 13 : null),
      'Cumplimiento baremo %': (F) => div(F.m('Puntos por técnico-día'), F.m('Meta puntos por día')),
      'Valor indicador': (F) => { const r = F.t('fKPI'); return r.length ? sum(r, 'Valor') / r.length : null; },
      'Meta indicador': (F) => { const r = F.t('fKPI'); return r.length ? sum(r, 'Meta') / r.length : null; },
      'Indicadores en meta %': (F) => { const r = F.t('fKPI'); return r.length ? sum(r, 'Cumple') / r.length : null; },
      'Proyección PEXT (MM$)': (F) => div(sum(F.t('fPEXT'), 'Valor'), 1e6),
      'Facturación PEXT (MM$)': (F) => div(sum(F.t('fFacturacion').filter((r) => r.Proyecto === 'Planta Externa'), 'MontoFacturado'), 1e6),
      'Variación PEXT %': (F) => { const p = facturados(F, 'fFacturacion', (r) => r.Proyecto === 'Planta Externa', 'fPEXT', 'Valor'), f = F.m('Facturación PEXT (MM$)'); return p == null || f == null ? null : (f * 1e6 - p) / p; },
      'Unidades': (F) => sum(F.t('fPEXT'), 'Unidades'),
      'Unidades por cuadrilla': (F) => div(F.m('Unidades'), sum(F.t('fPEXT'), 'Cuadrillas')),
      'Última actualización': (F) => ult(F.t('fATC'), 'Fecha'),
    },
    onnet: {
      'Facturación': (F) => sum(F.t('fTickets').filter((r) => r.Estado === 'Validado'), 'Pago'),
      'Tickets gestionados': (F) => F.t('fTickets').length || null,
      'Tickets validados': (F) => F.t('fTickets').filter((r) => r.Estado === 'Validado').length || null,
      'Tickets por revisar': (F) => F.t('fTickets').filter((r) => r.Estado !== 'Validado').length || null,
      'Diferencia promedio (días)': (F) => { const r = F.t('fTickets'); return r.length ? sum(r, 'DiferenciaDias') / r.length : null; },
      'Técnicos': (F) => distinct(F.t('fTickets'), 'IdTecnico') || null,
      'Días trabajados': (F) => distinct(F.t('fTickets'), 'Fecha') || null,
      'Días hábiles': (F) => F.cal().filter((r) => r.EsHabil === 1).length || null,
      'Promedio diario': (F) => div(F.m('Facturación'), F.m('Días trabajados')),
      'Proyección mensual': (F) => { const p = F.m('Promedio diario'); return p == null ? null : p * F.m('Días hábiles'); },
      'Última actualización': (F) => ult(F.t('fTickets'), 'Fecha'),
    },
    seguridad: {
      'Formularios requeridos': (F) => sum(F.t('fSeguridad'), 'Requeridos'),
      'Formularios firmados': (F) => sum(F.t('fSeguridad'), 'Firmados'),
      'Formularios pendientes': (F) => { const r = F.m('Formularios requeridos'); return r == null ? null : r - F.m('Formularios firmados'); },
      'Cumplimiento %': (F) => div(F.m('Formularios firmados'), F.m('Formularios requeridos')),
      'Meta %': () => 0.95,
      'Técnicos bajo meta': (F) => { const r = F.t('fSeguridad'); if (!r.length) return null; return bajoMeta(r, (v) => sum(v, 'Firmados') / sum(v, 'Requeridos') >= 0.95); },
      'Última actualización': () => 'Datos al 20-11-2026',
    },
  };

  // ---------- formato es-CL
  function fmt(v, f) {
    if (v == null || Number.isNaN(v)) return '';
    if (typeof v === 'string') return v;
    const n = (d) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
    if (f === '0.0%') return (v * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    if (f === '#,0.0') return n(1);
    if (f === '0.00') return n(2);
    if (f === '0.0') return n(1);
    return n(0);
  }
  function short(v, f) {
    if (f === '0.0%') return Math.round(v * 100) + '%';
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' M';
    if (a >= 1e4) return (v / 1e3).toLocaleString('es-CL', { maximumFractionDigits: 0 }) + ' mil';
    return v.toLocaleString('es-CL', { maximumFractionDigits: a < 10 ? 2 : 0 });
  }
  const cellText = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v.slice(8, 10) + '-' + v.slice(5, 7) + '-' + v.slice(0, 4) : typeof v === 'number' ? v.toLocaleString('es-CL') : v);

  // ---------- modelo
  let SPECS = null, CAL = null;
  const MODELS = {};
  async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); }

  function toObjs(t, tab) {
    return tab.r.map((row) => { const o = {}; tab.c.forEach((c, i) => { o[c] = row[i]; o[t + '[' + c + ']'] = row[i]; }); return o; });
  }
  async function loadModel(key) {
    if (MODELS[key]) return MODELS[key];
    if (!SPECS) SPECS = await getJSON('data/specs.json');
    if (!CAL) CAL = await getJSON('data/calendario.json');
    const spec = SPECS.find((s) => s.key === key);
    const raw = await getJSON('data/' + key + '.json');
    const T = { dCalendario: toObjs('dCalendario', CAL) };
    Object.keys(raw).forEach((t) => (T[t] = toObjs(t, raw[t])));
    // índices de dimensiones y unión recursiva (copo de nieve)
    const idx = {};
    spec.rels.forEach(([, , b, bc]) => { const k = b + '|' + bc; if (!idx[k]) { idx[k] = new Map(); T[b].forEach((r) => idx[k].set(r[bc], r)); } });
    const done = new Set();
    const resolve = (t) => {
      if (done.has(t)) return; done.add(t);
      const rs = spec.rels.filter(([a]) => a === t);
      rs.forEach(([, , b]) => resolve(b));
      T[t].forEach((r) => rs.forEach(([, ac, b, bc]) => { const d = idx[b + '|' + bc].get(r[ac]); if (d) for (const k in d) if (k.includes('[')) r[k] = d[k]; }));
    };
    Object.keys(T).forEach(resolve);
    const keys = {}; Object.keys(T).forEach((t) => (keys[t] = new Set(Object.keys(T[t][0] || {}))));
    return (MODELS[key] = { spec, T, keys, M: MEASURES[key] });
  }

  // ---------- contexto de evaluación
  function context(model, filters) {
    const cache = new Map();
    const filt = (t, f) => { const ks = Object.keys(f).filter((k) => f[k] != null && model.keys[t].has(k)); return ks.length ? model.T[t].filter((r) => ks.every((k) => r[k] === f[k])) : model.T[t]; };
    const make = (local) => {
      const all = Object.assign({}, filters, local);
      const memo = new Map();
      const F = {
        t(t, ignore) {
          const f = Object.assign({}, all); (ignore || []).forEach((k) => delete f[k]);
          const ck = t + JSON.stringify(f);
          if (!cache.has(ck)) cache.set(ck, filt(t, f));
          return cache.get(ck);
        },
        cal() { return F.t('dCalendario'); },
        sel(ref) { return all[ref] ?? null; },
        m(name) { if (!memo.has(name)) { const fn = model.M[name]; memo.set(name, fn ? fn(F) : null); } return memo.get(name); },
        with(extra) { return make(Object.assign({}, local, extra)); },
      };
      return F;
    };
    return make({});
  }

  function categories(model, F, ref) {
    const t = ref.split('[')[0], col = ref.slice(t.length + 1, -1);
    let rows = t === 'dCalendario' ? F.cal() : F.t(t);
    const sc = SORT[ref], seen = new Map();
    rows.forEach((r) => { if (!seen.has(r[ref])) seen.set(r[ref], sc ? r[sc] : r[ref]); });
    return [...seen.entries()].sort((a, b) => (a[1] > b[1] ? 1 : a[1] < b[1] ? -1 : 0)).map((e) => e[0]).filter((v) => v != null && col);
  }

  // ---------- gráficos SVG
  function axisMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }

  function drawChart(el, v, data, fmts) {
    const W = Math.max(260, el.clientWidth), H = el.clientHeight || 220;
    const series = data.series, cats = data.cats;
    if (!cats.length) { el.innerHTML = '<p class="pb-empty">Sin datos para la selección</p>'; return; }
    const f0 = fmts[0];
    const vals = series.flatMap((s) => s.vals).filter((x) => x != null);
    let lo = Math.min(0, ...vals), hi = Math.max(...vals);
    const pct = f0 === '0.0%';
    if (v.type === 'line' && pct) { lo = Math.max(0, Math.floor((Math.min(...vals) - 0.02) * 20) / 20); hi = Math.min(1, Math.ceil((hi + 0.01) * 20) / 20); }
    else hi = axisMax(hi * 1.08);
    const legend = series.length > 1;
    let s = '';
    if (v.type === 'bar') {
      const L = Math.min(150, Math.max(70, ...cats.map((c) => String(c).length * 6.4))) + 8, top = legend ? 22 : 6, bh = (H - top - 6) / cats.length;
      cats.forEach((c, i) => {
        const y = top + i * bh;
        s += `<text x="${L - 6}" y="${y + bh / 2 + 4}" text-anchor="end" class="pb-ax">${esc(String(c).length > 22 ? String(c).slice(0, 21) + '…' : c)}</text>`;
        series.forEach((se, j) => {
          const val = se.vals[i]; if (val == null) return;
          const h = Math.max(4, (bh * 0.72) / series.length), yy = y + bh * 0.14 + j * h, w = ((W - L - 60) * val) / hi;
          s += `<rect x="${L}" y="${yy}" width="${Math.max(1, w)}" height="${h - 1}" fill="${COLORS[j]}"><title>${esc(c)}: ${fmt(val, fmts[j])}</title></rect>`;
          s += `<text x="${L + w + 4}" y="${yy + h / 2 + 4}" class="pb-lbl">${fmt(val, fmts[j])}</text>`;
        });
      });
    } else {
      const L = 46, R = 8, top = legend ? 26 : 10, B = 24, pw = W - L - R, ph = H - top - B, n = cats.length, step = pw / n;
      const Y = (x) => top + ph - ((x - lo) / (hi - lo)) * ph;
      for (let k = 0; k <= 4; k++) { const val = lo + ((hi - lo) * k) / 4, y = Y(val); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="pb-grid"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="pb-ax">${short(val, f0)}</text>`; }
      const every = Math.ceil(n / Math.max(1, Math.floor(pw / 46)));
      cats.forEach((c, i) => { if (i % every === 0) s += `<text x="${L + step * i + step / 2}" y="${H - 6}" text-anchor="middle" class="pb-ax">${esc(String(c).replace(/^Sem /, ''))}</text>`; });
      if (v.type === 'col') {
        const gw = step * 0.72, bw = gw / series.length;
        series.forEach((se, j) => se.vals.forEach((val, i) => {
          if (val == null) return; const x = L + step * i + (step - gw) / 2 + j * bw, y = Y(Math.max(val, lo));
          s += `<rect x="${x}" y="${Math.min(y, Y(0))}" width="${Math.max(1, bw - 1)}" height="${Math.abs(Y(0) - y)}" fill="${COLORS[j]}"><title>${esc(cats[i])}: ${fmt(val, fmts[j])}</title></rect>`;
          if (n * series.length <= 14) s += `<text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" class="pb-lbl">${short(val, fmts[j])}</text>`;
        }));
      } else {
        series.forEach((se, j) => {
          let d = '';
          se.vals.forEach((val, i) => { if (val == null) return; d += (d ? 'L' : 'M') + (L + step * i + step / 2).toFixed(1) + ' ' + Y(val).toFixed(1); });
          const dash = /^Meta/.test(se.name) ? ' stroke-dasharray="5 4"' : '';
          s += `<path d="${d}" fill="none" stroke="${COLORS[j]}" stroke-width="2.2"${dash}/>`;
          if (n <= 40 && !dash) se.vals.forEach((val, i) => { if (val != null) s += `<circle cx="${L + step * i + step / 2}" cy="${Y(val)}" r="3" fill="${COLORS[j]}"><title>${esc(cats[i])}: ${fmt(val, fmts[j])}</title></circle>`; });
        });
      }
    }
    if (legend) { let x = 8; series.forEach((se, j) => { s += `<rect x="${x}" y="6" width="10" height="10" rx="2" fill="${COLORS[j]}"/><text x="${x + 14}" y="15" class="pb-ax">${esc(se.name)}</text>`; x += 26 + se.name.length * 6.2; }); }
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(v.title)}">${s}</svg>`;
  }

  // ---------- render
  function renderPage(root, model, state) {
    const spec = model.spec, pi = state.page;
    const tabs = ['Índice', ...spec.pages.map((p) => p.name)];
    const tabsHtml = tabs.map((t, i) => `<button type="button" data-p="${i - 1}" ${i - 1 === pi ? 'aria-current="page"' : ''}>${esc(t)}</button>`).join('');
    const F0 = context(model, {});
    if (pi < 0) {
      root.innerHTML = `<div class="pb-frame"><div class="pb-index"><div><h4>${esc(spec.title)}</h4><p>${esc(spec.subtitle)}</p><small>Datos ficticios · ${esc(F0.m('Última actualización'))}</small></div>
        <div class="pb-nav">${spec.pages.map((p, i) => `<button type="button" data-p="${i}">${esc(p.name)}</button>`).join('')}</div></div>
        <nav class="pb-tabs" aria-label="Páginas del reporte">${tabsHtml}</nav></div>`;
      return;
    }
    const pg = spec.pages[pi];
    const filters = {};
    pg.slicers.forEach((sl) => { const v = state.sel[sl[0]]; if (v != null && v !== '') filters[sl[0]] = v; });
    pg.slicers.forEach((sl) => {
      const ref = sl[0]; if (filters[ref] == null) return;
      const o = Object.assign({}, filters); delete o[ref]; if (ref === 'dCalendario[Anio]') delete o['dCalendario[NombreMes]'];
      if (!categories(model, context(model, o), ref).some((x) => String(x) === String(filters[ref]))) { delete filters[ref]; state.sel[ref] = null; }
    });
    const F = context(model, filters);
    const slicerHtml = pg.slicers.map((sl) => {
      const ref = sl[0], t = ref.split('[')[0], label = ref.slice(t.length + 1, -1).replace('NombreMes', 'Mes').replace('Anio', 'Año').replace('EmpresaPrestadora', 'Empresa').replace('TipoTrabajo', 'Tipo de trabajo').replace('Tecnico', 'Técnico');
      const others = Object.assign({}, filters); delete others[ref]; if (ref === 'dCalendario[Anio]') delete others['dCalendario[NombreMes]'];
      const opts = categories(model, context(model, others), ref);
      const cur = state.sel[ref] ?? '';
      if (sl[1] === 'Basic' && opts.length <= 4) {
        return `<fieldset class="pb-sl"><legend>${esc(label)}</legend><div class="pb-seg">${opts.map((o) => `<button type="button" data-ref="${esc(ref)}" data-v="${esc(o)}" aria-pressed="${String(o) === String(cur)}">${esc(o)}</button>`).join('')}</div></fieldset>`;
      }
      return `<label class="pb-sl"><span>${esc(label)}</span><select data-ref="${esc(ref)}"><option value="">Todas</option>${opts.map((o) => `<option ${String(o) === String(cur) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    }).join('');
    const cardsHtml = pg.cards.map((m) => `<div class="pb-card"><b>${esc(fmt(F.m(m), spec.fmt[m]) || '—')}</b><span>${esc(m)}</span></div>`).join('');
    const vis = pg.visuals.map((v, i) => `<section class="pb-v pb-${v.slot}"><h5>${esc(v.title)}</h5><div class="pb-body" data-i="${i}"></div></section>`).join('');
    root.innerHTML = `<div class="pb-frame"><header class="pb-head"><h4>${esc(pg.name)}</h4><span>${esc(F.m('Última actualización'))}</span></header>
      <div class="pb-canvas"><aside class="pb-slicers">${slicerHtml}</aside><div class="pb-main"><div class="pb-cards">${cardsHtml}</div><div class="pb-grid2">${vis}</div></div></div>
      <nav class="pb-tabs" aria-label="Páginas del reporte">${tabsHtml}</nav></div>`;
    pg.visuals.forEach((v, i) => {
      const el = root.querySelector(`.pb-body[data-i="${i}"]`);
      if (v.type === 'rows') {
        let rows = F.t(v.cols[0].split('[')[0]).slice().sort((a, b) => (b.DiferenciaDias || 0) - (a.DiferenciaDias || 0));
        const n = rows.length; rows = rows.slice(0, 150);
        const head = v.cols.map((c) => c.slice(c.indexOf('[') + 1, -1).replace('IdTicket', 'Ticket').replace('FechaCierre', 'Cierre').replace('DiferenciaDias', 'Diferencia (días)').replace('Tecnico', 'Técnico'));
        el.innerHTML = `<div class="pb-tw"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${v.cols.map((c) => `<td class="${typeof r[c] === 'number' ? 'n' : ''}">${esc(cellText(r[c]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="pb-note">${n.toLocaleString('es-CL')} tickets${n > 150 ? ' · se muestran los 150 con mayor diferencia' : ''}</p>`;
        return;
      }
      if (v.type === 'table') {
        let groups = [{}];
        v.x.forEach((ref) => { const ng = []; groups.forEach((g) => categories(model, F.with(g), ref).forEach((c) => ng.push(Object.assign({}, g, { [ref]: c })))); groups = ng; });
        let rows = groups.map((g) => { const G = F.with(g); return { g, vals: v.y.map((m) => G.m(m)) }; }).filter((r) => r.vals.some((x) => x != null && x !== 0));
        if (v.sort) { const k = v.y.indexOf(v.sort[0]); rows.sort((a, b) => ((a.vals[k] ?? 0) - (b.vals[k] ?? 0)) * (v.sort[1] === 'Ascending' ? 1 : -1)); }
        const head = [...v.x.map((r) => r.slice(r.indexOf('[') + 1, -1).replace('EmpresaPrestadora', 'Empresa').replace('Tecnico', 'Técnico').replace('TipoTrabajo', 'Tipo de trabajo')), ...v.y];
        const tot = v.y.map((m) => F.m(m));
        el.innerHTML = `<div class="pb-tw"><table><thead><tr>${head.map((h, j) => `<th class="${j >= v.x.length ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${v.x.map((x) => `<td>${esc(r.g[x])}</td>`).join('')}${r.vals.map((x, j) => `<td class="n${spec.fmt[v.y[j]] === '0.0%' && /Cumplimiento|Calidad/.test(v.y[j]) && x != null && x < 1 && x < (F.m('Meta calidad %') || F.m('Meta %') || 1) ? ' bad' : ''}">${esc(fmt(x, spec.fmt[v.y[j]]))}</td>`).join('')}</tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="${v.x.length}">Total</td>${tot.map((x, j) => `<td class="n">${esc(fmt(x, spec.fmt[v.y[j]]))}</td>`).join('')}</tr></tfoot></table></div>`;
        return;
      }
      let cats = categories(model, F, v.x), series;
      if (v.series) {
        const sv = categories(model, F, v.series);
        series = sv.map((s) => ({ name: s, vals: cats.map((c) => F.with({ [v.x]: c, [v.series]: s }).m(v.y[0])) }));
      } else series = v.y.map((m) => ({ name: m, vals: cats.map((c) => F.with({ [v.x]: c }).m(m)) }));
      const keep = cats.map((_, i) => series[0].vals[i] != null || (v.series && series.some((s) => s.vals[i] != null)));
      cats = cats.filter((_, i) => keep[i]); series.forEach((s) => (s.vals = s.vals.filter((_, i) => keep[i])));
      if (v.type === 'bar') { const o = cats.map((c, i) => i).sort((a, b) => (series[0].vals[b] ?? 0) - (series[0].vals[a] ?? 0)); cats = o.map((i) => cats[i]); series.forEach((s) => (s.vals = o.map((i) => s.vals[i]))); }
      const fm = v.series ? series.map(() => spec.fmt[v.y[0]]) : v.y.map((m) => spec.fmt[m]);
      const data = { cats, series };
      const draw = () => drawChart(el, v, data, fm);
      draw();
      if (!el._ro) { el._ro = new ResizeObserver(() => draw()); el._ro.observe(el); }
    });
  }

  async function mount(root, key) {
    root.innerHTML = '<p class="pb-load">Cargando reporte de demostración…</p>';
    let model;
    try { model = await loadModel(key); } catch (e) { root.innerHTML = '<p class="pb-load">No se pudo cargar la demostración.</p>'; return; }
    const state = { page: 0, sel: {} };
    const reset = () => { state.sel = {}; const pg = model.spec.pages[state.page]; if (!pg) return;
      pg.slicers.forEach((sl) => { if (sl[2]) state.sel[sl[0]] = sl[2]; });
      if (pg.slicers.some((sl) => sl[0] === 'dCalendario[NombreMes]' && sl[2])) state.sel['dCalendario[Anio]'] = 2026; };
    const go = () => renderPage(root, model, state);
    reset(); go();
    root.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      if (b.dataset.p != null) { state.page = +b.dataset.p; reset(); go(); return; }
      if (b.dataset.ref) { const r = b.dataset.ref, val = isNaN(+b.dataset.v) || r === 'dMonto[Unidad]' ? b.dataset.v : +b.dataset.v; state.sel[r] = String(state.sel[r]) === String(val) ? null : val; go(); }
    };
    root.onchange = (e) => { const s = e.target.closest('select'); if (!s) return; const r = s.dataset.ref; state.sel[r] = s.value === '' ? null : isNaN(+s.value) || r !== 'dCalendario[Anio]' ? s.value : +s.value; go(); };
  }
  window.Visor = { mount };
})();
