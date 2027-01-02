// ==UserScript==
// @name         NBA bajas → Telegram (parte oficial de lesiones y quintetos)
// @namespace    adrian.nba.bajas.telegram
// @version      1.0.0
// @description  Vigila el parte oficial de lesiones de la NBA (sale cada 15 min), los quintetos de nba.com y las bajas de ESPN, y avisa al instante por Telegram de cada cambio: quién queda fuera, duda, vuelve, y los quintetos confirmados.
// @author       Adrian
// @match        https://betherosports.com/*
// @match        https://www.betherosports.com/*
// @run-at       document-idle
// @noframes
// @require      https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js
// @require      https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      ak-static.cms.nba.com
// @connect      stats.nba.com
// @connect      site.api.espn.com
// @connect      api.telegram.org
// @connect      raw.githubusercontent.com
// @updateURL    https://raw.githubusercontent.com/amiralles01/bankroll/main/userscripts/nba-bajas-telegram.user.js
// @downloadURL  https://raw.githubusercontent.com/amiralles01/bankroll/main/userscripts/nba-bajas-telegram.user.js
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '1.0.0';
  const TAG = 'nba-bajas';

  /* ═══ Qué hace ═══════════════════════════════════════════════════════════════════════════════════════════════════
     1) PARTE OFICIAL DE LA NBA (ak-static.cms.nba.com/referee/injury/Injury-Report_AAAA-MM-DD_HH_MMAM.pdf). La NBA
        publica uno nuevo cada 15 min, las 24 h. En cuanto sale (se mira cada 20 s) se lee el PDF, se compara con el
        anterior y se avisa de cada jugador que entra en el parte, cambia de estado (Out, Doubtful, Questionable,
        Probable, Available) o sale del parte. Cuando un equipo entrega su parte («NOT YET SUBMITTED» → lista) se
        avisa con su lista entera.
     2) QUINTETOS DE NBA.COM (stats.nba.com/js/data/leaders/00_daily_lineups_AAAAMMDD.json, lo que usa
        nba.com/players/todays-lineups): aviso cuando cambia el quinteto previsto y cuando el equipo lo confirma
        (titulares + inactivos).
     3) ESPN (bajas de prensa, a veces antes que el parte oficial): aviso si cambia el estado de un jugador de un
        equipo que juega hoy.
     Solo se avisa de partidos que aún no han empezado. Los jugadores «G League» (two-way, cedidos) no se avisan.
     La primera vez que arranca solo se guarda lo que hay (no manda 200 mensajes de golpe).
     Si hay varias pestañas abiertas, solo una (la «líder») hace el trabajo: no llegan avisos repetidos. */

  const CONFIG = {
    // Cada cuánto se mira cada fuente (segundos).
    cadaPdfSeg: 20,
    cadaQuintetosSeg: 20,
    cadaEspnSeg: 30,
    // Avisos que se mandan (true/false).
    avisarParte: true,
    avisarQuintetos: true,
    avisarEspn: true,
    // Solo estrellas: true = solo se avisa de los jugadores de la lista de abajo (y de los quintetos de sus equipos).
    soloEstrellas: false,
    // Estrellas: salen primero y con ⭐ (misma lista que el script de surebets). Sin tildes da igual.
    estrellas: [
      'LeBron James', 'Stephen Curry', 'Kevin Durant', 'Giannis Antetokounmpo', 'Nikola Jokic', 'Luka Doncic',
      'Shai Gilgeous-Alexander', 'Victor Wembanyama', 'Joel Embiid', 'Jayson Tatum', 'Anthony Edwards', 'Anthony Davis',
      'Devin Booker', 'Ja Morant', 'Jalen Brunson', 'Donovan Mitchell', 'Kyrie Irving', 'James Harden',
      'Damian Lillard', 'Kawhi Leonard', 'Jimmy Butler', 'Trae Young', 'Jaylen Brown', 'Cooper Flagg', 'LaMelo Ball',
      'Tyrese Haliburton', 'Tyrese Maxey', 'Paolo Banchero', 'Franz Wagner', 'Zion Williamson', 'Karl-Anthony Towns',
      "De'Aaron Fox", 'Domantas Sabonis', 'Bam Adebayo', 'Jalen Williams', 'Chet Holmgren', 'Pascal Siakam',
      'Jaren Jackson', 'Zach LaVine', 'DeMar DeRozan', 'Paul George', 'Jamal Murray', 'Alperen Sengun',
      'Scottie Barnes', 'Cade Cunningham', 'Evan Mobley', 'Darius Garland', 'Jalen Green', 'Austin Reaves',
      'Kristaps Porzingis', 'Desmond Bane', 'Jalen Johnson', 'Amen Thompson', 'Derrick White', 'Jrue Holiday',
    ],
  };

  const URLS = {
    pdf: (nombre) => 'https://ak-static.cms.nba.com/referee/injury/' + nombre,
    quintetos: (ymd) => 'https://stats.nba.com/js/data/leaders/00_daily_lineups_' + ymd + '.json',
    espn: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries',
    tg: (token, metodo) => 'https://api.telegram.org/bot' + token + '/' + metodo,
    raw: 'https://raw.githubusercontent.com/amiralles01/bankroll/main/userscripts/nba-bajas-telegram.user.js',
  };

  /* ═══ Utilidades ════════════════════════════════════════════════════════════════════════════════════════════════ */
  const G = (k, d) => { try { const v = GM_getValue(k); return v === undefined || v === null ? d : v; } catch (e) { return d; } };
  const S = (k, v) => { try { GM_setValue(k, v); } catch (e) { /* nada */ } };
  const log = (...a) => console.log('[' + TAG + ']', ...a);
  const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const ESTRELLAS = new Set(CONFIG.estrellas.map(sinTildes));
  const esEstrella = (nombre) => ESTRELLAS.has(sinTildes(nombre)) || ESTRELLAS.has(sinTildes(String(nombre).replace(/\s+(jr|sr|ii|iii|iv)\.?$/i, '')));
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const pad = (n) => String(n).padStart(2, '0');

  // «Allen, Jarrett» → «Jarrett Allen» · «Porter Jr., Craig» → «Craig Porter Jr.»
  const nombreNormal = (s) => {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    const i = t.indexOf(',');
    return i < 0 ? t : (t.slice(i + 1).trim() + ' ' + t.slice(0, i).trim()).trim();
  };

  // Partes de una fecha en la hora de Nueva York (ET) o de Madrid.
  const partes = (d, zona) => {
    const o = {};
    new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach((p) => { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
  };
  // Hora ET → Date (UTC) real, sea horario de invierno o de verano.
  const desdeET = (y, m, d, h, mi) => {
    let t = Date.UTC(y, m - 1, d, h, mi);
    for (let i = 0; i < 2; i++) {
      const p = partes(new Date(t), 'America/New_York');
      const diff = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Date.UTC(y, m - 1, d, h, mi);
      t -= diff;
    }
    return new Date(t);
  };
  const horaEspana = (fecha) => { const p = partes(fecha, 'Europe/Madrid'); return pad(p.h) + ':' + pad(p.mi); };
  const diaEspana = (fecha) => { const p = partes(fecha, 'Europe/Madrid'); return pad(p.d) + '/' + pad(p.m); };

  // Nombre del PDF del parte para una hora ET (cuarto de hora): Injury-Report_2027-01-02_02_30PM.pdf
  const nombrePdf = (p) => {
    const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
    return 'Injury-Report_' + p.y + '-' + pad(p.m) + '-' + pad(p.d) + '_' + pad(h12) + '_' + pad(p.mi) + (p.h < 12 ? 'AM' : 'PM') + '.pdf';
  };
  // Los últimos n cuartos de hora en ET, del más nuevo al más viejo.
  const cuartosRecientes = (ahora, n) => {
    const out = [];
    const base = Math.floor(ahora.getTime() / 900000) * 900000;
    for (let i = 0; i < n; i++) {
      const t = new Date(base - i * 900000);
      const p = partes(t, 'America/New_York');
      out.push({ nombre: nombrePdf(p), t: t.getTime() });
    }
    return out;
  };

  /* ═══ Lectura del PDF del parte ═════════════════════════════════════════════════════════════════════════════════
     Cada página es una tabla: Game Date | Game Time | Matchup | Team | Player Name | Current Status | Reason.
     Fecha, hora, partido y equipo solo aparecen en la primera fila de cada bloque (hay que «arrastrarlos» hacia abajo,
     también de una página a la siguiente). El motivo puede ocupar 2 líneas (por encima y por debajo de la del jugador). */
  const ESTADOS = ['Out', 'Doubtful', 'Questionable', 'Probable', 'Available'];
  const COLS_DEF = { date: 20, time: 115, matchup: 195, team: 260, player: 420, status: 580, reason: 660 };

  function leerTablaParte(paginas) {
    // paginas: [[{x, y, s}]] (y crece hacia arriba, como en PDF)
    let cols = Object.assign({}, COLS_DEF);
    let sello = '';
    const filas = [];
    const arr = { date: '', time: '', matchup: '', team: '' };
    for (const items of paginas) {
      const its = items.filter((it) => String(it.s).trim());
      // Título «Injury Report: 01/02/27 02:30 PM»
      const tituloY = (its.find((it) => it.s === 'Report:') || {}).y;
      if (tituloY != null && !sello) sello = its.filter((it) => Math.abs(it.y - tituloY) < 2).sort((a, b) => a.x - b.x).map((it) => it.s).join(' ').replace(/^.*Report:\s*/, '').trim();
      // Cabecera (si está en esta página): ajusta las columnas
      const cab = its.find((it) => it.s === 'Matchup');
      let cabY = null;
      if (cab) {
        cabY = cab.y;
        const en = (txt) => (its.find((it) => it.s === txt && Math.abs(it.y - cabY) < 2) || {}).x;
        const c = { date: en('Game'), matchup: en('Matchup'), team: en('Team'), player: en('Player'), status: en('Current'), reason: en('Reason') };
        const times = its.filter((it) => it.s === 'Game' && Math.abs(it.y - cabY) < 2).map((it) => it.x).sort((a, b) => a - b);
        if (c.matchup && c.team && c.player && c.status && c.reason && times.length >= 2) {
          cols = { date: times[0] - 5, time: times[1] - 5, matchup: c.matchup - 5, team: c.team - 5, player: c.player - 5, status: c.status - 5, reason: c.reason - 5 };
        }
      }
      const col = (x) => (x >= cols.reason ? 'reason' : x >= cols.status ? 'status' : x >= cols.player ? 'player' : x >= cols.team ? 'team' : x >= cols.matchup ? 'matchup' : x >= cols.time ? 'time' : 'date');
      // Líneas del cuerpo (sin título, cabecera ni «Page X of Y»)
      const cuerpo = its.filter((it) => !(tituloY != null && Math.abs(it.y - tituloY) < 2) && !(cabY != null && Math.abs(it.y - cabY) < 2));
      const pageY = (cuerpo.find((it) => it.s === 'Page') || {}).y;
      const lineas = new Map();
      for (const it of cuerpo) {
        if (pageY != null && Math.abs(it.y - pageY) < 2) continue;
        const k = Math.round(it.y * 2) / 2;
        let clave = null;
        for (const yy of lineas.keys()) if (Math.abs(yy - k) < 1.5) { clave = yy; break; }
        if (clave == null) { clave = k; lineas.set(clave, []); }
        lineas.get(clave).push(it);
      }
      const ys = [...lineas.keys()].sort((a, b) => b - a); // de arriba abajo
      const celdas = (y) => {
        const o = {};
        lineas.get(y).sort((a, b) => a.x - b.x).forEach((it) => { const c = col(it.x); o[c] = (o[c] ? o[c] + ' ' : '') + String(it.s).trim(); });
        return o;
      };
      // Líneas ancla = las que tienen jugador, o un equipo con «NOT YET SUBMITTED»
      const anclas = [];
      const sueltas = [];
      for (const y of ys) {
        const c = celdas(y);
        if (c.player || (c.reason && /NOT YET SUBMITTED/i.test(c.reason))) anclas.push({ y, c, motivo: [] });
        else sueltas.push({ y, c });
      }
      // Los trozos de motivo (y otros restos) van con el ancla más cercana en vertical
      for (const s of sueltas) {
        let mejor = null;
        for (const a of anclas) if (!mejor || Math.abs(a.y - s.y) < Math.abs(mejor.y - s.y)) mejor = a;
        if (!mejor || Math.abs(mejor.y - s.y) > 16) continue;
        if (s.c.reason) mejor.motivo.push({ y: s.y, t: s.c.reason });
        for (const k of ['date', 'time', 'matchup', 'team']) if (s.c[k] && !mejor.c[k]) mejor.c[k] = s.c[k];
      }
      for (const a of anclas) {
        for (const k of ['date', 'time', 'matchup', 'team']) if (a.c[k]) {
          arr[k] = a.c[k];
          if (k === 'date') { arr.time = a.c.time || ''; arr.matchup = a.c.matchup || ''; arr.team = a.c.team || ''; }
          if (k === 'time') { arr.matchup = a.c.matchup || arr.matchup; arr.team = a.c.team || ''; }
          if (k === 'matchup') arr.team = a.c.team || '';
        }
        const trozos = a.motivo.concat(a.c.reason ? [{ y: a.y, t: a.c.reason }] : []).sort((p, q) => q.y - p.y).map((m) => m.t);
        const motivo = trozos.join(' ').replace(/\s+/g, ' ').trim();
        if (!a.c.player) { filas.push({ date: arr.date, time: arr.time, matchup: arr.matchup, team: arr.team, player: '', status: 'NOT YET SUBMITTED', reason: '' }); continue; }
        filas.push({ date: arr.date, time: arr.time, matchup: arr.matchup, team: arr.team, player: nombreNormal(a.c.player), status: (a.c.status || '').trim(), reason: motivo });
      }
    }
    return { sello, filas };
  }

  // Fecha real de inicio de un partido del parte (fecha «01/02/2027», hora «07:00 (ET)», siempre de tarde-noche).
  function inicioPartido(date, time) {
    const md = /(\d{2})\/(\d{2})\/(\d{4})/.exec(date || '');
    const mt = /(\d{1,2}):(\d{2})/.exec(time || '');
    if (!md || !mt) return null;
    let h = +mt[1];
    if (/AM/i.test(time)) { if (h === 12) h = 0; } else if (h < 12) h += 12; // el parte no pone AM/PM: los partidos son 12:00–23:59
    return desdeET(+md[3], +md[1], +md[2], h, +mt[2]);
  }

  // Mapa clave → fila. Clave = partido|jugador (o partido|equipo para «no entregado»).
  function mapaParte(filas) {
    const m = {};
    for (const f of filas) {
      const k = f.date + '|' + f.matchup + '|' + (f.player || '#' + f.team);
      m[k] = f;
    }
    return m;
  }

  const esGLeague = (f) => /G League/i.test(f.reason || '');

  // Cambios entre dos partes: [{tipo:'nuevo'|'cambio'|'fuera'|'entregado', fila, antes}]
  function cambiosParte(antes, ahora) {
    const A = mapaParte(antes), B = mapaParte(ahora);
    const out = [];
    const partidosA = new Set(antes.map((f) => f.date + '|' + f.matchup));
    const noEntregadoA = new Set(antes.filter((f) => !f.player).map((f) => f.date + '|' + f.matchup + '|' + f.team));
    const noEntregadoB = new Set(ahora.filter((f) => !f.player).map((f) => f.date + '|' + f.matchup + '|' + f.team));
    for (const k of Object.keys(B)) {
      const f = B[k];
      if (!f.player) continue;
      const equipo = f.date + '|' + f.matchup + '|' + f.team;
      const a = A[k];
      if (!a) {
        if (esGLeague(f)) continue;
        out.push({ tipo: noEntregadoA.has(equipo) ? 'entregado' : (partidosA.has(f.date + '|' + f.matchup) ? 'nuevo' : 'nuevoPartido'), fila: f });
      } else if (a.status !== f.status) {
        if (esGLeague(f) && esGLeague(a)) continue;
        out.push({ tipo: 'cambio', fila: f, antes: a });
      }
    }
    for (const k of Object.keys(A)) {
      const a = A[k];
      if (!a.player || B[k] || esGLeague(a)) continue;
      const partido = a.date + '|' + a.matchup;
      // Solo si el partido sigue en el parte nuevo y el equipo no ha pasado a «no entregado»
      if (!ahora.some((f) => f.date + '|' + f.matchup === partido)) continue;
      if (noEntregadoB.has(partido + '|' + a.team)) continue;
      out.push({ tipo: 'fuera', fila: a });
    }
    return out;
  }

  const EMOJI = { Out: '❌', Doubtful: '🔻', Questionable: '❓', Probable: '🟡', Available: '✅' };
  const ES = { Out: 'BAJA', Doubtful: 'DUDOSO', Questionable: 'DUDA', Probable: 'PROBABLE', Available: 'DISPONIBLE' };
  const estadoTxt = (s) => (EMOJI[s] || '•') + ' ' + (ES[s] || s);
  const motivoCorto = (r) => String(r || '').replace(/^Injury\/Illness\s*-\s*/i, '').trim();

  // Textos de Telegram (HTML) para los cambios de un parte, un mensaje por partido.
  function mensajesParte(cambios, sello, ahora) {
    const porPartido = new Map();
    for (const c of cambios) {
      const f = c.fila;
      const ini = inicioPartido(f.date, f.time);
      if (ini && ini.getTime() <= ahora.getTime()) continue; // ya empezado
      if (CONFIG.soloEstrellas && !esEstrella(f.player)) continue;
      const k = f.date + '|' + f.matchup;
      if (!porPartido.has(k)) porPartido.set(k, { f, ini, lineas: [], estrella: false, entregados: new Set() });
      const p = porPartido.get(k);
      const est = esEstrella(f.player);
      if (est) p.estrella = true;
      const quien = (est ? '⭐ ' : '') + '<b>' + esc(f.player) + '</b> (' + esc(f.team) + ')';
      const mot = motivoCorto(f.reason) ? ' · <i>' + esc(motivoCorto(f.reason)) + '</i>' : '';
      let l = '';
      if (c.tipo === 'cambio') l = estadoTxt(f.status) + ' · ' + quien + ' · ' + esc(ES[c.antes.status] || c.antes.status) + ' → <b>' + esc(ES[f.status] || f.status) + '</b>' + mot;
      else if (c.tipo === 'fuera') l = '✅ SALE DEL PARTE · ' + quien + ' · estaba ' + esc(ES[f.status] || f.status) + ' (juega salvo aviso)';
      else { l = estadoTxt(f.status) + ' · ' + quien + (c.tipo === 'nuevo' ? ' · 🆕 nuevo en el parte' : '') + mot; if (c.tipo === 'entregado') p.entregados.add(f.team); }
      p.lineas.push({ est, orden: ESTADOS.indexOf(f.status), l });
    }
    const out = [];
    for (const p of porPartido.values()) {
      p.lineas.sort((a, b) => (b.est - a.est) || (a.orden - b.orden));
      const hora = p.ini ? diaEspana(p.ini) + ' ' + horaEspana(p.ini) + ' (España)' : esc(p.f.time);
      const titulo = '🚑 <b>' + esc(p.f.matchup.replace('@', ' @ ')) + '</b> · ' + hora;
      const extra = p.entregados.size ? '\n📋 Parte entregado: ' + esc([...p.entregados].join(', ')) : '';
      out.push({ texto: titulo + extra + '\n' + p.lineas.map((x) => x.l).join('\n') + '\n<i>Parte oficial NBA ' + esc(sello) + ' ET</i>', estrella: p.estrella });
    }
    return out;
  }

  /* ═══ Quintetos (nba.com) ═══════════════════════════════════════════════════════════════════════════════════════ */
  // Devuelve {gameId: {estado, hora, equipos: {ABR: {conf, titulares:[...], inactivos:[...]}}}}
  function resumenQuintetos(json) {
    const out = {};
    for (const g of (json && json.games) || []) {
      const e = { estado: g.gameStatus, texto: String(g.gameStatusText || '').trim(), equipos: {}, orden: [] };
      for (const lado of ['awayTeam', 'homeTeam']) {
        const t = g[lado];
        if (!t) continue;
        const jug = t.players || [];
        const titulares = jug.filter((p) => p.position && p.rosterStatus !== 'Inactive').map((p) => ({ n: p.playerName, pos: p.position }));
        const inactivos = jug.filter((p) => p.rosterStatus === 'Inactive').map((p) => p.playerName);
        const conf = jug.length > 0 && jug.every((p) => p.lineupStatus === 'Confirmed');
        e.equipos[t.teamAbbreviation] = { conf, titulares, inactivos };
        e.orden.push(t.teamAbbreviation);
      }
      out[g.gameId] = e;
    }
    return out;
  }

  // «7:00 pm ET» del día AAAAMMDD → «01:00 (España)»
  function horaQuinteto(texto, ymd) {
    const m = /(\d{1,2}):(\d{2})\s*(am|pm)\s*ET/i.exec(texto || '');
    if (!m || !/^\d{8}$/.test(ymd || '')) return esc(texto);
    let h = +m[1] % 12; if (/pm/i.test(m[3])) h += 12;
    const d = desdeET(+ymd.slice(0, 4), +ymd.slice(4, 6), +ymd.slice(6, 8), h, +m[2]);
    return horaEspana(d) + ' (España)';
  }

  function mensajesQuintetos(antes, ahora, ymd) {
    const out = [];
    for (const id of Object.keys(ahora)) {
      const g = ahora[id];
      if (g.estado !== 1) continue; // 1 = aún no ha empezado
      const a = antes[id];
      if (!a) continue;
      const partido = g.orden.join(' @ ');
      const hora = horaQuinteto(g.texto, ymd);
      for (const abr of g.orden) {
        const t = g.equipos[abr], ta = (a.equipos || {})[abr];
        if (!ta || !t.titulares.length) continue;
        const nombres = t.titulares.map((x) => x.n);
        const antesN = ta.titulares.map((x) => x.n);
        const quinteto = t.titulares.map((x) => (esEstrella(x.n) ? '⭐ ' : '') + esc(x.n) + ' <i>' + esc(x.pos) + '</i>').join('\n');
        const hay = (lista) => !CONFIG.soloEstrellas || lista.some(esEstrella) || t.inactivos.some(esEstrella);
        if (t.conf && !ta.conf) {
          if (!hay(nombres.concat(antesN))) continue;
          const cambios = antesN.length ? nombres.filter((n) => !antesN.includes(n)) : [];
          const inac = t.inactivos.length ? '\n🚫 Inactivos: ' + t.inactivos.map((n) => (esEstrella(n) ? '⭐ ' : '') + esc(n)).join(', ') : '';
          const nov = cambios.length ? '\n🔁 Cambia respecto al previsto: entra ' + cambios.map(esc).join(', ') + ' · sale ' + antesN.filter((n) => !nombres.includes(n)).map(esc).join(', ') : '';
          out.push({ texto: '📋 <b>Quinteto CONFIRMADO ' + esc(abr) + '</b> · ' + esc(partido) + ' · ' + hora + '\n' + quinteto + nov + inac, estrella: nombres.concat(t.inactivos).some(esEstrella) });
        } else if (!t.conf && antesN.length && nombres.join('|') !== antesN.join('|')) {
          const entran = nombres.filter((n) => !antesN.includes(n));
          const salen = antesN.filter((n) => !nombres.includes(n));
          if (!entran.length && !salen.length) continue; // solo cambian de posición
          if (!hay(entran.concat(salen))) continue;
          out.push({ texto: '🔁 <b>Cambio en el quinteto PREVISTO de ' + esc(abr) + '</b> · ' + esc(partido) + ' · ' + hora + '\n➕ Entra: ' + (entran.map(esc).join(', ') || '—') + '\n➖ Sale: ' + (salen.map(esc).join(', ') || '—') + '\n' + quinteto, estrella: entran.concat(salen).some(esEstrella) });
        }
      }
    }
    return out;
  }

  /* ═══ ESPN ══════════════════════════════════════════════════════════════════════════════════════════════════════ */
  function resumenEspn(json) {
    const out = {};
    for (const t of (json && json.injuries) || []) {
      for (const i of t.injuries || []) {
        const n = i.athlete && i.athlete.displayName;
        if (!n) continue;
        out[n] = { equipo: t.displayName, estado: i.status, nota: i.shortComment || '', fecha: i.date || '' };
      }
    }
    return out;
  }
  // equiposHoy: Set de nombres de equipo (en minúsculas, sin tildes) que juegan y aún no han empezado
  function mensajesEspn(antes, ahora, equiposHoy) {
    const out = [];
    for (const n of Object.keys(ahora)) {
      const b = ahora[n], a = antes[n];
      if (a && a.estado === b.estado) continue;
      if (!a && b.estado !== 'Out' && b.estado !== 'Doubtful' && b.estado !== 'Questionable' && b.estado !== 'Day-To-Day') continue;
      if (equiposHoy && !equiposHoy.has(sinTildes(b.equipo))) continue;
      if (CONFIG.soloEstrellas && !esEstrella(n)) continue;
      const est = esEstrella(n);
      const ESPN_ES = { Out: '❌ BAJA', Doubtful: '🔻 DUDOSO', Questionable: '❓ DUDA', Probable: '🟡 PROBABLE', 'Day-To-Day': '❓ DÍA A DÍA', Active: '✅ DISPONIBLE' };
      const tr = (x) => ESPN_ES[x] || x;
      const de = a ? esc(tr(a.estado)) + ' → ' : '';
      out.push({ texto: '📰 <b>ESPN</b> · ' + (est ? '⭐ ' : '') + '<b>' + esc(n) + '</b> (' + esc(b.equipo) + ') · ' + de + '<b>' + esc(tr(b.estado)) + '</b>' + (b.nota ? '\n<i>' + esc(b.nota) + '</i>' : '') + '\n<i>Prensa (ESPN), aún no es el parte oficial</i>', estrella: est });
    }
    return out;
  }

  // Para probar fuera de Tampermonkey
  const NUCLEO = { leerTablaParte, cambiosParte, mensajesParte, resumenQuintetos, mensajesQuintetos, resumenEspn, mensajesEspn, inicioPartido, nombrePdf, cuartosRecientes, desdeET, partes, nombreNormal, esEstrella };
  if (globalThis.__NBA_BAJAS_SOLO_NUCLEO) { globalThis.__NBA_BAJAS_NUCLEO = NUCLEO; return; }

  /* ═══ Auto-actualización (sin recargar la pestaña) ══════════════════════════════════════════════════════════════
     Cada 2 min mira en GitHub si hay versión nueva. Si la hay, la guarda en Tampermonkey y la pone en marcha aquí
     mismo (la vieja se para sola). No recarga la página, así que no molesta al script de surebets. */
  const verNum = (txt) => { const m = /\/\/ @version\s+([\d.]+)/.exec(String(txt || '').slice(0, 4000)); return m ? m[1] : ''; };
  const masNueva = (a, b) => { const x = String(a || '').split('.').map(Number), y = String(b || '').split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
  const RUN = 'r' + Date.now() + Math.random().toString(36).slice(2, 7);
  if (!globalThis.__nbaBajasArrancado) {
    globalThis.__nbaBajasArrancado = true;
    const guardado = G('auto_codigo_v1', '');
    const vg = verNum(guardado);
    if (guardado && masNueva(vg, VERSION) && G('auto_fallo_v1', '') !== vg) {
      try { eval(guardado); return; } catch (e) { console.warn('[' + TAG + '] la versión descargada ' + vg + ' falla; sigo con ' + VERSION, e); S('auto_fallo_v1', vg); } // eslint-disable-line no-eval
    }
  }
  globalThis.__nbaBajasRun = RUN;
  const vivo = () => globalThis.__nbaBajasRun === RUN;

  /* ═══ Peticiones ════════════════════════════════════════════════════════════════════════════════════════════════ */
  const pedir = (url, opts = {}) => new Promise((res) => {
    try {
      GM_xmlhttpRequest({
        method: opts.method || 'GET', url, data: opts.data, headers: opts.headers || {}, timeout: opts.timeout || 25000,
        responseType: opts.binario ? 'arraybuffer' : undefined,
        onload: (r) => res({ status: r.status, texto: opts.binario ? '' : String(r.responseText || ''), datos: opts.binario ? r.response : null }),
        onerror: () => res({ status: 0 }), ontimeout: () => res({ status: 0 }),
      });
    } catch (e) { res({ status: 0 }); }
  });
  const pedirJson = async (url) => { const r = await pedir(url); if (r.status !== 200) return null; try { return JSON.parse(r.texto); } catch (e) { return null; } };

  async function leerPdf(buffer) {
    const lib = globalThis.pdfjsLib || globalThis['pdfjs-dist/build/pdf'];
    if (!lib) throw new Error('pdf.js no cargado');
    const doc = await lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
    const paginas = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const tc = await pg.getTextContent();
      paginas.push(tc.items.map((it) => ({ x: it.transform[4], y: it.transform[5], s: it.str })));
    }
    try { doc.destroy(); } catch (e) { /* nada */ }
    return leerTablaParte(paginas);
  }

  /* ═══ Telegram ══════════════════════════════════════════════════════════════════════════════════════════════════ */
  const tg = () => G('tg_v1', { token: '', chatId: '' });
  const cola = [];
  let enviando = false;
  function enviar(texto, conSonido = true) {
    cola.push({ texto, conSonido });
    vaciarCola();
  }
  async function vaciarCola() {
    if (enviando) return;
    enviando = true;
    try {
      while (cola.length && vivo()) {
        const { token, chatId } = tg();
        if (!token || !chatId) { pintarPanel(); break; }
        const m = cola[0];
        const r = await pedir(URLS.tg(token, 'sendMessage'), { method: 'POST', headers: { 'Content-Type': 'application/json' },
          data: JSON.stringify({ chat_id: chatId, text: m.texto, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: !m.conSonido }) });
        if (r.status === 200) { cola.shift(); S('ultimo_envio_v1', Date.now()); continue; }
        if (r.status === 429) { let s = 5; try { s = JSON.parse(r.texto).parameters.retry_after || 5; } catch (e) { /* nada */ } await new Promise((ok) => setTimeout(ok, s * 1000 + 300)); continue; }
        if (r.status === 400) { log('Telegram rechaza el mensaje', r.texto, m.texto); cola.shift(); continue; }
        await new Promise((ok) => setTimeout(ok, 10000));
      }
    } finally { enviando = false; }
  }

  // Busca el canal: el bot tiene que ser administrador y hay que escribir «.» en el canal.
  async function buscarCanal() {
    const { token } = tg();
    if (!token) return false;
    const j = await pedirJson(URLS.tg(token, 'getUpdates') + '?allowed_updates=' + encodeURIComponent('["channel_post","message","my_chat_member"]'));
    if (!j || !j.ok) return false;
    let chat = null;
    for (const u of j.result || []) {
      const c = (u.channel_post || u.message || u.my_chat_member || {}).chat;
      if (c && c.id) chat = c; // el último
    }
    if (!chat) return false;
    S('tg_v1', Object.assign(tg(), { chatId: String(chat.id), titulo: chat.title || chat.first_name || '' }));
    enviar('✅ <b>Conectado</b>. Aquí llegarán al momento los cambios del parte oficial de lesiones de la NBA, los quintetos confirmados y las bajas que publica ESPN.', true);
    return true;
  }

  /* ═══ Pestaña líder ═════════════════════════════════════════════════════════════════════════════════════════════ */
  const ID_PESTANA = RUN;
  function soyLider() {
    const l = G('lider_v1', null);
    const ahora = Date.now();
    if (!l || l.id === ID_PESTANA || ahora - l.ts > 45000) { S('lider_v1', { id: ID_PESTANA, ts: ahora }); return true; }
    return false;
  }

  /* ═══ Bucles ════════════════════════════════════════════════════════════════════════════════════════════════════ */
  const estado = { ultimoPdf: '', ultimoSello: '', errores: 0, ultimaLectura: 0, lider: false };

  async function vigilarParte() {
    if (!CONFIG.avisarParte) return;
    const hecho = G('parte_hecho_v1', []); // nombres de PDF ya leídos (o que no existen tras 20 min)
    const cuartos = cuartosRecientes(new Date(), 3);
    for (const c of cuartos) {
      if (hecho.includes(c.nombre)) break; // el más nuevo ya leído: nada que hacer
      const r = await pedir(URLS.pdf(c.nombre), { binario: true });
      if (r.status !== 200 || !r.datos) continue; // aún no publicado: probar el anterior
      let parte;
      try { parte = await leerPdf(r.datos); } catch (e) { log('No puedo leer ' + c.nombre, e); estado.errores++; return; }
      if (!parte.filas.length) { log('PDF sin filas', c.nombre); return; }
      const previo = G('parte_filas_v1', null);
      if (previo && previo.filas && (G('parte_t_v1', 0) <= c.t)) {
        const cambios = cambiosParte(previo.filas, parte.filas);
        const msgs = mensajesParte(cambios, parte.sello, new Date());
        msgs.forEach((m) => enviar(m.texto, true));
        log(c.nombre + ': ' + cambios.length + ' cambios, ' + msgs.length + ' mensajes');
      } else log(c.nombre + ': primera lectura, guardado sin avisar');
      if (G('parte_t_v1', 0) <= c.t) { S('parte_filas_v1', { filas: parte.filas, sello: parte.sello }); S('parte_t_v1', c.t); }
      S('parte_hecho_v1', [c.nombre].concat(hecho).slice(0, 12));
      estado.ultimoPdf = c.nombre; estado.ultimoSello = parte.sello; estado.ultimaLectura = Date.now();
      pintarPanel();
      return;
    }
  }

  // Días de partidos en ET: hoy y mañana (los partidos de la noche española son «hoy» en EE. UU.)
  const ymdET = (desplDias) => { const p = partes(new Date(Date.now() + desplDias * 86400000), 'America/New_York'); return '' + p.y + pad(p.m) + pad(p.d); };
  let equiposHoy = null;
  async function vigilarQuintetos() {
    const ymd = ymdET(0);
    const j = await pedirJson(URLS.quintetos(ymd));
    if (!j) return;
    const res = resumenQuintetos(j);
    // Equipos que aún no han empezado hoy (para filtrar ESPN): nombre completo no viene, usamos abreviatura + nombres
    equiposHoy = new Set();
    for (const g of j.games || []) if (g.gameStatus === 1) for (const lado of ['awayTeam', 'homeTeam']) if (g[lado]) equiposHoy.add(g[lado].teamAbbreviation);
    if (!CONFIG.avisarQuintetos) return;
    const clave = 'quintetos_v1';
    const previo = G(clave, null);
    if (previo && previo.ymd === ymd) mensajesQuintetos(previo.res, res, ymd).forEach((m) => enviar(m.texto, true));
    S(clave, { ymd, res });
  }

  // Abreviaturas NBA → nombre de equipo de ESPN
  const ABR = { ATL: 'atlanta hawks', BOS: 'boston celtics', BKN: 'brooklyn nets', CHA: 'charlotte hornets', CHI: 'chicago bulls', CLE: 'cleveland cavaliers', DAL: 'dallas mavericks', DEN: 'denver nuggets', DET: 'detroit pistons', GSW: 'golden state warriors', HOU: 'houston rockets', IND: 'indiana pacers', LAC: 'la clippers', LAL: 'los angeles lakers', MEM: 'memphis grizzlies', MIA: 'miami heat', MIL: 'milwaukee bucks', MIN: 'minnesota timberwolves', NOP: 'new orleans pelicans', NYK: 'new york knicks', OKC: 'oklahoma city thunder', ORL: 'orlando magic', PHI: 'philadelphia 76ers', PHX: 'phoenix suns', POR: 'portland trail blazers', SAC: 'sacramento kings', SAS: 'san antonio spurs', TOR: 'toronto raptors', UTA: 'utah jazz', WAS: 'washington wizards' };
  async function vigilarEspn() {
    if (!CONFIG.avisarEspn) return;
    const j = await pedirJson(URLS.espn);
    if (!j) return;
    const res = resumenEspn(j);
    const previo = G('espn_v1', null);
    if (previo && equiposHoy) {
      const nombres = new Set([...equiposHoy].map((a) => ABR[a]).filter(Boolean));
      nombres.add('los angeles clippers');
      mensajesEspn(previo, res, nombres).forEach((m) => enviar(m.texto, true));
    }
    S('espn_v1', res);
  }

  function bucle(fn, cadaSeg) {
    let ocupado = false;
    const paso = async () => {
      if (!vivo()) return;
      if (!ocupado && soyLider()) {
        ocupado = true;
        try { if (tg().chatId) await fn(); } catch (e) { log('error', e); estado.errores++; } finally { ocupado = false; }
      }
      setTimeout(paso, cadaSeg * 1000);
    };
    setTimeout(paso, 2000 + Math.random() * 3000);
  }

  /* ═══ Panel (botón pequeño abajo a la izquierda) ═══════════════════════════════════════════════════════════════ */
  let panel = null;
  function pintarPanel() {
    if (!vivo() || !document.body) return;
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'nba-bajas-panel';
      panel.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483646;background:#111;color:#fff;font:12px/1.35 system-ui,sans-serif;padding:6px 10px;border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,.35);cursor:pointer;max-width:260px;opacity:.9';
      panel.addEventListener('click', configurar);
      document.body.appendChild(panel);
    }
    const t = tg();
    let txt;
    if (!t.token) txt = '🚑 NBA bajas: toca aquí para poner el token del bot';
    else if (!t.chatId) txt = '🚑 NBA bajas: escribe «.» en el canal (el bot debe ser admin) y toca aquí';
    else txt = '🚑 NBA bajas ' + VERSION + (soyLiderSinTomar() ? '' : ' (otra pestaña manda)') + (estado.ultimoSello ? ' · parte ' + estado.ultimoSello : ' · esperando parte');
    panel.textContent = txt;
  }
  const soyLiderSinTomar = () => { const l = G('lider_v1', null); return !l || l.id === ID_PESTANA; };

  async function configurar() {
    const t = tg();
    if (!t.token) {
      const tok = (prompt('Pega el token del bot de Telegram (te lo da BotFather, es del tipo 123456:ABC...)') || '').trim();
      if (!/^\d+:[\w-]{20,}$/.test(tok)) { if (tok) alert('Ese token no tiene buena pinta. Cópialo entero de BotFather.'); return; }
      S('tg_v1', { token: tok, chatId: '' });
      pintarPanel();
      alert('Token guardado. Ahora: añade el bot como administrador del canal, escribe «.» en el canal y vuelve a tocar el botón.');
      return;
    }
    if (!t.chatId) {
      const ok = await buscarCanal();
      if (!ok) alert('No veo ningún mensaje nuevo para el bot. Comprueba que es administrador del canal, escribe «.» en el canal y vuelve a tocar.');
      pintarPanel();
      return;
    }
    const q = prompt('🚑 NBA bajas ' + VERSION + '\nCanal: ' + (t.titulo || t.chatId) + '\nÚltimo parte leído: ' + (estado.ultimoSello || '—') + '\n\nEscribe «prueba» para mandar un mensaje de prueba, «canal» para cambiar de canal o «token» para cambiar el bot.', '');
    if (!q) return;
    if (/prueba/i.test(q)) enviar('🧪 Prueba: el aviso de bajas NBA funciona. Último parte leído: ' + esc(estado.ultimoSello || '—'), true);
    else if (/canal/i.test(q)) { S('tg_v1', Object.assign(t, { chatId: '' })); pintarPanel(); }
    else if (/token/i.test(q)) { S('tg_v1', { token: '', chatId: '' }); pintarPanel(); }
  }

  /* ═══ Arranque ══════════════════════════════════════════════════════════════════════════════════════════════════ */
  // Semilla opcional con el token (solo en la copia -INSTALAR, nunca en GitHub)
  const SEMILLA = null;
  if (SEMILLA && SEMILLA.token && !tg().token) S('tg_v1', { token: SEMILLA.token, chatId: SEMILLA.chatId || '' });

  bucle(vigilarParte, CONFIG.cadaPdfSeg);
  bucle(vigilarQuintetos, CONFIG.cadaQuintetosSeg);
  bucle(vigilarEspn, CONFIG.cadaEspnSeg);
  setInterval(() => { if (vivo()) pintarPanel(); }, 15000);
  setTimeout(pintarPanel, 1500);
  // Si al enlazar el canal no hay chatId, se intenta solo cada minuto
  setInterval(async () => { if (vivo() && tg().token && !tg().chatId && soyLider()) { await buscarCanal(); pintarPanel(); } }, 60000);

  async function autoComprobar() {
    if (!vivo()) return;
    const cab = await pedir(URLS.raw + '?t=' + Date.now(), { headers: { Range: 'bytes=0-3999', 'Cache-Control': 'no-cache' } });
    const vr = verNum(cab.texto);
    if (!vr || !masNueva(vr, VERSION) || G('auto_fallo_v1', '') === vr) return;
    const r = await pedir(URLS.raw + '?t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } });
    const codigo = r.texto || '';
    if (verNum(codigo) !== vr || codigo.indexOf('// ==/UserScript==') < 0 || !/\}\)\(\);\s*$/.test(codigo)) return;
    try { new Function(codigo); } catch (e) { S('auto_fallo_v1', vr); return; } // eslint-disable-line no-new-func
    S('auto_codigo_v1', codigo);
    log('versión nueva ' + vr + ' → la pongo en marcha');
    if (panel) { panel.remove(); panel = null; }
    globalThis.__nbaBajasRun = 'parado';
    if (soyLiderSinTomar()) S('lider_v1', null);
    enviar('🔄 Script de bajas NBA actualizado solo: ' + VERSION + ' → ' + vr, false);
    setTimeout(() => { try { eval(codigo); } catch (e) { S('auto_fallo_v1', vr); } }, 3000); // eslint-disable-line no-eval
  }
  setTimeout(autoComprobar, 30000);
  setInterval(autoComprobar, 120000);
  log('arrancado ' + VERSION);
})();
