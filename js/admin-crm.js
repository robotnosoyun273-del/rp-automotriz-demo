/**
 * CRM del lote — Calendario (global y por vendedor) y Prospectos.
 */
(() => {
    const P = window.Panel;
    const { svc, esc, ico } = P;

    // ==========================================
    // CALENDARIO
    // ==========================================
    const cal = (P.state.cal = { view: 'dia', date: svc.getTodayDateStr(), status: 'activas', q: '', past: false });
    const PX_HOUR = 64;
    const VIEWS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['agenda', 'Lista']];
    const monday = (dateStr) => svc.addDaysToDateStr(dateStr, -((svc.getDayOfWeek(dateStr) + 6) % 7));
    const mins = (t) => svc.timeToMinutes(t) ?? 0;

    const aptFilter = (a) => {
        if (cal.status === 'activas' ? a.status === 'cancelled' : cal.status !== 'todas' && a.status !== cal.status) return false;
        return P.inScope(a.sellerId);
    };
    const follow = (date) =>
        P.data.crm.leads.filter((l) => l.nextAction?.date === date && !svc.CLOSED_STAGES.includes(l.stage) && P.inScope(l.sellerId));

    const periodDates = () => {
        if (cal.view === 'dia') return [cal.date];
        if (cal.view === 'semana') return Array.from({ length: 7 }, (_, i) => svc.addDaysToDateStr(monday(cal.date), i));
        const first = `${cal.date.slice(0, 7)}-01`;
        const { year, month } = svc.parsePlainDate(first);
        const start = monday(first);
        const lead = P.dayDiff(start, first);
        const cells = Math.ceil((lead + svc.getDaysInMonth(year, month)) / 7) * 7;
        return Array.from({ length: cells }, (_, i) => svc.addDaysToDateStr(start, i));
    };

    const periodLabel = () => {
        const { year, month } = svc.parsePlainDate(cal.date);
        if (cal.view === 'dia') return P.longDate(cal.date);
        if (cal.view === 'mes') return `${svc.MONTHS_ES_LONG[month - 1]} ${year}`;
        const [a, b] = [periodDates()[0], periodDates()[6]].map(svc.parsePlainDate);
        const m = (p) => svc.MONTHS_ES_LONG[p.month - 1].toLowerCase();
        return a.month === b.month ? `${a.day} al ${b.day} de ${m(a)}` : `${a.day} de ${m(a)} al ${b.day} de ${m(b)}`;
    };

    /** Reparte en carriles las citas que se enciman. */
    const packLanes = (events) => {
        const out = [];
        let cluster = [];
        let clusterEnd = -1;
        const flush = () => {
            const lanes = Math.max(1, ...cluster.map((e) => e.lane + 1));
            cluster.forEach((e) => out.push({ ...e, lanes }));
            cluster = [];
        };
        [...events].sort((a, b) => a.start - b.start || a.apt.clientName.localeCompare(b.apt.clientName)).forEach((e) => {
            if (e.start >= clusterEnd) flush();
            const busy = cluster.filter((c) => c.end > e.start).map((c) => c.lane);
            let lane = 0;
            while (busy.includes(lane)) lane++;
            cluster.push({ ...e, lane });
            clusterEnd = Math.max(clusterEnd, e.end);
        });
        flush();
        return out;
    };

    const eventHTML = (e, range, showSeller) => {
        const { apt } = e;
        const seller = P.seller(apt.sellerId);
        const color = seller ? P.sellerColor(seller) : '#77777d';
        const top = ((e.start - range.start) / 60) * PX_HOUR;
        const height = ((e.end - e.start) / 60) * PX_HOUR - 3;
        const [label, icon] = P.STATUS[apt.status] || P.STATUS.pending;
        return `<button type="button" class="ev st-${esc(apt.status)}${height < 44 ? ' is-short' : ''}" draggable="true" data-act="apt-open" data-id="${esc(apt.id)}"
            style="top:${top}px;height:${height}px;left:calc(${(e.lane / e.lanes) * 100}% + 2px);width:calc(${100 / e.lanes}% - 4px);--c:${color}"
            title="${esc(`${P.time(apt.time)}, ${apt.clientName}. ${apt.vehicleTitle}. ${label}. ${seller?.name || 'Sin vendedor'}`)}">
            <span class="ev-top">${ico(icon)}${esc(P.time(apt.time))}${showSeller ? `<em>${esc(seller ? P.initials(seller.name) : '?')}</em>` : ''}</span>
            <strong>${esc(apt.clientName)}</strong><small>${esc(apt.vehicleTitle)}</small></button>`;
    };

    const columnHTML = (date, seller, range, apts, showSeller) => {
        const dur = P.slotMins();
        const biz = P.businessDay(date);
        const px = (m) => ((m - range.start) / 60) * PX_HOUR;
        const offs = [];
        const works = biz.open && (!seller || (seller.active !== false && seller.days?.[svc.getDayOfWeek(date)] !== false));
        if (!works) offs.push([range.start, range.end]);
        else {
            const from = Math.max(biz.start, seller?.start ? mins(seller.start) : 0);
            const to = Math.min(biz.end, seller?.end ? mins(seller.end) : 1440);
            if (from > range.start) offs.push([range.start, from]);
            if (to < range.end) offs.push([to, range.end]);
        }
        const blocks = P.data.crm.blocks.filter((b) => b.date === date && (!b.sellerId || (seller ? b.sellerId === seller.id : P.state.scope && b.sellerId === P.state.scope)));
        const events = packLanes(apts.map((apt) => ({ apt, start: mins(apt.time), end: mins(apt.time) + dur })));
        const now = P.nowMins();
        return `<div class="cal-col" data-act="cal-slot" data-date="${date}" data-seller="${esc(seller?.id || '')}">
            ${offs.map(([a, b]) => `<i class="cal-off" style="top:${px(a)}px;height:${px(b) - px(a)}px"></i>`).join('')}
            ${blocks.map((b) => {
                const a = b.allDay ? range.start : Math.max(range.start, mins(b.start));
                const z = b.allDay ? range.end : Math.min(range.end, mins(b.end));
                return z > a ? `<button type="button" class="cal-block" data-act="block-open" data-id="${esc(b.id)}" style="top:${px(a)}px;height:${px(z) - px(a) - 2}px">${ico('block')}${esc(b.reason || 'Bloqueado')}</button>` : '';
            }).join('')}
            ${events.map((e) => eventHTML(e, range, showSeller)).join('')}
            ${date === P.today() && now > range.start && now < range.end ? `<i class="cal-now" style="top:${px(now)}px"></i>` : ''}
        </div>`;
    };

    const gridHTML = () => {
        const dates = periodDates();
        const byDay = cal.view === 'dia';
        const all = P.data.apts.filter((a) => dates.includes(a.date) && aptFilter(a));
        const dur = P.slotMins();
        const open = dates.map(P.businessDay).filter((b) => b.open);
        const starts = [...open.map((b) => b.start), ...all.map((a) => mins(a.time))];
        const ends = [...open.map((b) => b.end), ...all.map((a) => mins(a.time) + dur)];
        const range = {
            start: Math.floor((starts.length ? Math.min(...starts) : 540) / 60) * 60,
            end: Math.ceil((ends.length ? Math.max(...ends) : 1080) / 60) * 60
        };
        const hours = [];
        for (let h = range.start; h < range.end; h += 60) hours.push(h);

        let cols;
        if (byDay) {
            const date = cal.date;
            const sellers = P.data.crm.sellers.filter((s) => P.inScope(s.id) && (s.active !== false || all.some((a) => a.sellerId === s.id)));
            const orphans = all.filter((a) => !P.seller(a.sellerId));
            cols = sellers.map((s) => ({ date, seller: s, apts: all.filter((a) => a.sellerId === s.id), head: `<button type="button" class="cal-who" data-act="scope" data-id="${esc(s.id)}" title="Ver solo el calendario de ${esc(s.name)}">${P.avatar(s)}<span><strong>${esc(s.name)}</strong><small>${P.plural(all.filter((a) => a.sellerId === s.id).length, 'cita', 'citas')}</small></span></button>` }));
            if (orphans.length || !sellers.length) {
                cols.push({ date, seller: null, apts: orphans, head: `<div class="cal-who">${P.avatar(null)}<span><strong>${sellers.length ? 'Sin asignar' : 'Citas del lote'}</strong><small>${sellers.length ? 'Arrástralas a un vendedor' : P.plural(orphans.length, 'cita', 'citas')}</small></span></div>` });
            }
        } else {
            const one = P.seller(P.state.scope);
            cols = dates.map((date) => {
                const { day } = svc.parsePlainDate(date);
                return { date, seller: one, apts: all.filter((a) => a.date === date), head: `<button type="button" class="cal-day${date === P.today() ? ' is-today' : ''}" data-act="cal-goto" data-date="${date}" title="Ver este día"><small>${svc.DAYS_ES_SHORT[svc.getDayOfWeek(date)].toLowerCase()}</small><strong>${day}</strong></button>` };
            });
        }
        const showSeller = !byDay && !P.seller(P.state.scope);
        const followRow = byDay
            ? follow(cal.date).length ? `<div class="cal-follow">${followChips(cal.date)}</div>` : ''
            : dates.some((d) => follow(d).length) ? `<div class="cal-grid cal-follow-row" style="--n:7"><span class="cal-gutter"><small>Seguir</small></span>${dates.map((d) => `<div>${followChips(d, true)}</div>`).join('')}</div>` : '';
        const label = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1} ${m < 720 ? 'a.m.' : 'p.m.'}`;
        return `${byDay ? followRow : ''}
        <div class="cal-scroll" data-scroll="cal"><div class="cal-inner ${byDay ? 'by-seller' : 'by-week'}" style="--n:${cols.length}">
            <div class="cal-grid cal-heads"><span class="cal-gutter"></span>${cols.map((c) => c.head).join('')}</div>
            ${byDay ? '' : followRow}
            <div class="cal-grid cal-body" style="height:${((range.end - range.start) / 60) * PX_HOUR}px;--hour:${PX_HOUR}px" data-start="${range.start}" data-end="${range.end}">
                <div class="cal-gutter">${hours.map((h) => `<small>${label(h)}</small>`).join('')}</div>
                ${cols.map((c) => columnHTML(c.date, c.seller, range, c.apts, showSeller)).join('')}
            </div></div></div>`;
    };
    const followChips = (date, short = false) =>
        follow(date).map((l) => `<button type="button" class="follow${date < P.today() ? ' is-late' : ''}" data-act="lead-open" data-id="${esc(l.id)}" title="${esc(`${l.nextAction.text}: ${l.name}`)}">${ico('call')}<span>${short ? esc(l.name) : `${esc(l.nextAction.text)}: <strong>${esc(l.name)}</strong>`}</span></button>`).join('');

    const monthHTML = () => {
        const month = cal.date.slice(0, 7);
        return `<div class="month"><div class="month-heads">${P.WEEK.map(([d]) => `<span>${svc.DAYS_ES_SHORT[d].toLowerCase()}</span>`).join('')}</div>
            <div class="month-grid">${periodDates().map((date) => {
                const apts = P.data.apts.filter((a) => a.date === date && aptFilter(a)).sort((a, b) => a.time.localeCompare(b.time));
                const f = follow(date).length;
                const biz = P.businessDay(date);
                return `<div class="month-cell${date.startsWith(month) ? '' : ' is-out'}${biz.open ? '' : ' is-closed'}${date === P.today() ? ' is-today' : ''}">
                    <button type="button" class="month-num" data-act="cal-goto" data-date="${date}" aria-label="${esc(P.longDate(date))}, ${P.plural(apts.length, 'cita', 'citas')}">${svc.parsePlainDate(date).day}</button>
                    ${apts.slice(0, 3).map((a) => `<button type="button" class="month-ev st-${esc(a.status)}" data-act="apt-open" data-id="${esc(a.id)}" style="--c:${P.seller(a.sellerId) ? P.sellerColor(P.seller(a.sellerId)) : '#77777d'}" title="${esc(`${a.clientName}, ${a.vehicleTitle}`)}"><i></i>${esc(P.time(a.time).replace(':00', ''))} <span>${esc(a.clientName)}</span></button>`).join('')}
                    ${apts.length > 3 ? `<button type="button" class="link" data-act="cal-goto" data-date="${date}">${apts.length - 3} más</button>` : ''}
                    ${f ? `<small class="month-follow">${ico('call')}${f}</small>` : ''}
                    ${apts.length ? `<b class="month-count">${apts.length}</b>` : ''}</div>`;
            }).join('')}</div></div>`;
    };

    const listHTML = () => {
        const words = P.norm(cal.q).split(/\s+/).filter(Boolean);
        const list = P.data.apts.filter((a) => aptFilter(a) && (cal.past || a.date >= P.today()) && words.every((w) => P.norm(`${a.clientName} ${a.clientPhone} ${a.vehicleTitle} ${a.appointmentType}`).includes(w)))
            .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`) * (cal.past ? -1 : 1));
        if (!list.length) return P.empty('event_busy', 'No hay citas aquí', cal.q ? 'Ninguna cita coincide con tu búsqueda.' : 'Cuando agendes una o alguien reserve en tu página, aparecerá en esta lista.');
        const days = [...new Set(list.map((a) => a.date))];
        return days.map((d) => `<section class="agenda-day"><h3>${esc(P.longDate(d))}</h3><ul>
            ${list.filter((a) => a.date === d).map((a) => `<li>
                <time>${esc(P.time(a.time))}</time>${P.avatar(P.seller(a.sellerId))}
                <button type="button" class="agenda-main" data-act="apt-open" data-id="${esc(a.id)}"><strong>${esc(a.clientName)}</strong><small>${esc(a.vehicleTitle)}, ${esc(a.appointmentType)}</small></button>
                <select class="mini-select" data-change="apt-status" data-id="${esc(a.id)}" aria-label="Estatus de la cita de ${esc(a.clientName)}">${P.options(Object.entries(P.STATUS).map(([k, [l]]) => [k, l]), a.status)}</select>
                ${a.date >= P.today() ? P.waLink(svc.buildClientWhatsAppUrl(a, a.status === 'pending' ? 'confirm' : 'reminder', P.data.config), a.status === 'pending' ? 'Confirmar' : 'Recordar', `data-act="apt-wa" data-id="${esc(a.id)}"`) : ''}</li>`).join('')}</ul></section>`).join('');
    };

    P.pages.calendario = {
        onScope() {
            // El calendario de una persona se lee mejor por semana; el global del día, por columnas
            if (P.seller(P.state.scope) && cal.view === 'dia') cal.view = 'semana';
        },
        render() {
            const dates = cal.view === 'agenda' ? null : periodDates().filter((d) => cal.view !== 'mes' || d.startsWith(cal.date.slice(0, 7)));
            const saved = P.state.scope;
            P.state.scope = '';
            const counted = P.data.apts.filter((a) => aptFilter(a) && (dates ? dates.includes(a.date) : a.date >= P.today()));
            P.state.scope = saved;
            const who = P.seller(saved);
            const blocked = (P.data.config.schedule?.blockedDates || []).includes(cal.date);
            return `
            ${P.head(who ? `Calendario de ${who.name}` : saved === 'none' ? 'Citas sin asignar' : 'Calendario del lote', '', `
                <button type="button" class="btn" data-act="cal-ics" title="Archivo para Google Calendar, Outlook o tu celular">${ico('download')}<span class="wide">Pasar a mi calendario</span></button>
                <button type="button" class="btn" data-act="block-new">${ico('block')}<span class="wide">Bloquear horario</span></button>
                <button type="button" class="btn btn-main" data-act="apt-new">${ico('add')}Nueva cita</button>`)}
            ${P.scopeBar(P.countBySeller(counted))}
            <div class="toolbar">
                ${cal.view === 'agenda' ? `<label class="search">${ico('search')}<span class="sr">Buscar citas</span><input type="search" id="cal-q" data-input="cal-q" value="${esc(cal.q)}" placeholder="Cliente, teléfono o auto"></label>
                    <label class="check"><input type="checkbox" data-change="cal-past" ${cal.past ? 'checked' : ''}><span>Incluir pasadas</span></label>`
                : `<div class="pager"><button type="button" class="btn btn-sm" data-act="cal-today">Hoy</button>
                    <button type="button" class="icon-btn" data-act="cal-move" data-n="-1" aria-label="Anterior">${ico('chevron_left')}</button>
                    <button type="button" class="icon-btn" data-act="cal-move" data-n="1" aria-label="Siguiente">${ico('chevron_right')}</button><strong>${esc(periodLabel())}</strong></div>`}
                ${cal.view === 'dia' ? `<button type="button" class="link" data-act="cal-blockday">${blocked ? 'Abrir este día' : 'Cerrar este día'}</button>` : ''}
                <select data-change="cal-status" aria-label="Filtrar citas por estatus">${P.options([['activas', 'Sin canceladas'], ['todas', 'Todas'], ...Object.entries(P.STATUS).map(([k, [l]]) => [k, l])], cal.status)}</select>
                <div class="seg" role="group" aria-label="Vista del calendario">${VIEWS.map(([id, l]) => `<button type="button" data-act="cal-view" data-id="${id}" aria-pressed="${cal.view === id}">${l}</button>`).join('')}</div>
            </div>
            ${blocked && cal.view === 'dia' ? `<p class="notice">${ico('event_busy')}Este día está cerrado: nadie puede agendar desde tu página.</p>` : ''}
            <section class="panel panel-flush cal" id="cal-view">${cal.view === 'agenda' ? listHTML() : cal.view === 'mes' ? monthHTML() : gridHTML()}</section>
            ${['dia', 'semana'].includes(cal.view) ? '<p class="hint cal-tip">Toca un espacio libre para agendar. Arrastra una cita para cambiarla de hora, de día o de vendedor.</p>' : ''}`;
        },
        after(view) {
            const body = view.querySelector('.cal-body');
            if (!body) return;
            // Arrastrar para mover o reasignar
            let ghost = null;
            const clear = () => (ghost?.remove(), (ghost = null));
            const timeAt = (col, clientY, grab = 0) => {
                const start = Number(body.dataset.start);
                const raw = start + ((clientY - grab - col.getBoundingClientRect().top) / PX_HOUR) * 60;
                const step = Math.min(30, P.slotMins());
                return Math.max(start, Math.min(Number(body.dataset.end) - step, Math.round(raw / step) * step));
            };
            let drag = null;
            body.addEventListener('dragstart', (e) => {
                const ev = e.target.closest('.ev');
                if (!ev) return;
                drag = { id: ev.dataset.id, grab: e.clientY - ev.getBoundingClientRect().top };
                e.dataTransfer.setData('text/plain', drag.id);
                e.dataTransfer.effectAllowed = 'move';
            });
            body.addEventListener('dragover', (e) => {
                const col = e.target.closest('.cal-col');
                if (!drag || !col) return;
                e.preventDefault();
                const m = timeAt(col, e.clientY, drag.grab);
                if (!ghost || ghost.parentElement !== col) {
                    clear();
                    ghost = Object.assign(document.createElement('i'), { className: 'cal-ghost' });
                    col.append(ghost);
                }
                ghost.style.top = `${((m - Number(body.dataset.start)) / 60) * PX_HOUR}px`;
                ghost.style.height = `${(P.slotMins() / 60) * PX_HOUR - 3}px`;
                ghost.textContent = P.time(svc.minutesToTime(m));
            });
            body.addEventListener('dragend', () => (clear(), (drag = null)));
            body.addEventListener('drop', (e) => {
                const col = e.target.closest('.cal-col');
                if (!drag || !col) return;
                e.preventDefault();
                const apt = P.byId(P.data.apts, drag.id);
                const patch = { date: col.dataset.date, time: svc.minutesToTime(timeAt(col, e.clientY, drag.grab)) };
                if (cal.view === 'dia') patch.sellerId = col.dataset.seller;
                drag = null;
                clear();
                if (Object.entries(patch).every(([k, v]) => (apt[k] || '') === v)) return;
                const who = P.seller(patch.sellerId ?? apt.sellerId);
                moveApt(apt.id, patch, `${apt.clientName}: ${P.dayName(patch.date)}, ${P.time(patch.time)}${who ? ` con ${who.name}` : ''}`);
            });
        }
    };

    const moveApt = (id, patch, message) =>
        P.commit(message, () => {
            const warn = svc.checkAppointment({ ...P.byId(P.data.apts, id), ...patch }, id).warnings[0];
            const apt = svc.updateAppointment(id, patch);
            if (patch.sellerId && apt.leadId) {
                const lead = P.byId(P.data.crm.leads, apt.leadId);
                if (lead && !P.seller(lead.sellerId)) svc.saveLead({ id: lead.id, sellerId: patch.sellerId });
            }
            if (warn) setTimeout(() => P.toast(`Se movió, pero ojo: ${warn}`, { error: true }), 0);
        });

    P.inputs['cal-q'] = (el) => ((cal.q = el.value), P.renderPart('cal-view', listHTML()));
    P.changes['cal-past'] = (el) => ((cal.past = el.checked), P.renderPart('cal-view', listHTML()));
    P.changes['cal-status'] = (el) => ((cal.status = el.value), P.render());
    P.actions['cal-view'] = (el) => ((cal.view = el.dataset.id), P.render());
    P.actions['cal-today'] = () => ((cal.date = P.today()), P.render());
    P.actions['cal-goto'] = (el) => (Object.assign(cal, { date: el.dataset.date, view: 'dia' }), P.render());
    P.actions['cal-move'] = (el) => {
        const n = Number(el.dataset.n);
        if (cal.view === 'mes') cal.date = `${P.shiftMonth(cal.date.slice(0, 7), n)}-01`;
        else cal.date = svc.addDaysToDateStr(cal.date, n * (cal.view === 'semana' ? 7 : 1));
        P.render();
    };
    P.actions['cal-slot'] = (el, e) => {
        const body = el.closest('.cal-body');
        const step = Math.min(30, P.slotMins());
        const raw = Number(body.dataset.start) + ((e.clientY - el.getBoundingClientRect().top) / PX_HOUR) * 60;
        P.openAppointment({ date: el.dataset.date, sellerId: el.dataset.seller, time: svc.minutesToTime(Math.floor(raw / step) * step) });
    };
    P.actions['cal-blockday'] = () => {
        const isBlocked = (P.data.config.schedule?.blockedDates || []).includes(cal.date);
        P.commit(isBlocked ? 'El día volvió a abrirse' : 'Día cerrado: ya no se puede agendar desde tu página', () => svc.toggleBlockedDate(cal.date));
    };
    P.actions['cal-ics'] = () => {
        const who = P.seller(P.state.scope);
        const list = P.visibleApts().filter((a) => a.date >= P.today() && P.inScope(a.sellerId));
        if (!list.length) return P.toast('No hay citas próximas para pasar a tu calendario.', { error: true });
        const name = who ? `Citas de ${who.name}` : `Citas de ${P.data.config.info?.name || 'mi lote'}`;
        P.download(`${P.norm(name).replace(/[^a-z0-9]+/g, '-')}.ics`, svc.buildIcs(list, name), 'text/calendar;charset=utf-8');
        P.toast(`Se descargaron ${P.plural(list.length, 'cita', 'citas')}. Abre el archivo para agregarlas a tu calendario.`);
    };

    // ---------- Citas ----------
    const TYPES = ['Prueba de Manejo', 'Visita e Inspección Física', 'Prueba + Avalúo Toma a Cuenta', 'Trámite de Crédito Automotriz', 'Entrega de unidad', 'Llamada de seguimiento'];
    P.actions['apt-new'] = () => P.openAppointment({ date: cal.date >= P.today() ? cal.date : P.today(), sellerId: P.seller(P.state.scope) ? P.state.scope : '' });
    P.actions['apt-open'] = (el) => P.openAppointment({ id: el.dataset.id });
    const setStatus = (id, status) => {
        const a = P.byId(P.data.apts, id);
        P.commit(`${a.clientName}: ${P.STATUS[status][0].toLowerCase()}`, () => svc.updateAppointment(id, { status }));
    };
    P.actions['apt-status'] = (el) => setStatus(el.dataset.id, el.dataset.status);
    P.changes['apt-status'] = (el) => setStatus(el.dataset.id, el.value);
    P.actions['apt-wa'] = (el) => {
        // El enlace abre WhatsApp; aquí solo se registra que se le escribió
        const a = P.byId(P.data.apts, el.dataset.id);
        if (a?.status === 'pending') setTimeout(() => setStatus(a.id, 'confirmed'), 0);
    };

    P.openAppointment = (opts = {}) => {
        const apt = opts.id ? P.byId(P.data.apts, opts.id) : null;
        const lead = P.byId(P.data.crm.leads, apt?.leadId || opts.leadId);
        const v = apt || {
            date: opts.date || P.today(), time: opts.time || '', sellerId: opts.sellerId || lead?.sellerId || '', status: 'confirmed', appointmentType: TYPES[0],
            clientName: lead?.name || '', clientPhone: lead?.phone || '', vehicleId: opts.vehicleId || lead?.vehicleId || '', vehicleTitle: lead?.vehicleTitle || ''
        };
        const branches = P.data.config.contact?.branches || [];
        const types = TYPES.includes(v.appointmentType) ? TYPES : [v.appointmentType, ...TYPES];
        const timeOptions = (date, sellerId, value) => {
            const biz = P.businessDay(date);
            const step = Math.min(30, P.slotMins());
            const list = [];
            for (let m = biz.start; m + P.slotMins() <= biz.end; m += step) list.push(svc.minutesToTime(m));
            if (value && !list.includes(value)) list.push(value);
            return list.sort().map((t) => {
                const busy = sellerId && P.data.apts.some((a) => a.id !== apt?.id && a.sellerId === sellerId && a.date === date && svc.isActiveApt(a) && Math.abs(mins(a.time) - mins(t)) < P.slotMins());
                return [t, `${P.time(t)}${busy ? ' (ocupado)' : ''}`];
            });
        };
        const firstFree = (date, sellerId) => {
            const info = svc.getDaySlots(date, { sellerId, ignoreLeadTime: date !== P.today() });
            return info.slots.find((s) => s.available)?.time || info.slots[0]?.time || '10:00';
        };
        if (!v.time) v.time = firstFree(v.date, v.sellerId);

        P.openDialog({
            title: apt ? `Cita de ${apt.clientName}` : 'Nueva cita',
            submit: apt ? 'Guardar cambios' : 'Agendar cita',
            extra: apt ? `<button type="button" class="btn btn-danger" id="apt-del">Eliminar</button>${lead ? '<button type="button" class="link" id="apt-lead">Ver expediente</button>' : ''}` : '',
            body: `
                ${apt ? `<div class="row wa-row">${P.waLink(svc.buildClientWhatsAppUrl(apt, 'confirm', P.data.config), 'Mandar confirmación', `data-act="apt-wa" data-id="${esc(apt.id)}"`)}${P.waLink(svc.buildClientWhatsAppUrl(apt, 'reminder', P.data.config), 'Mandar recordatorio')}<a class="btn btn-sm" href="${esc(svc.normalizeTelHref(apt.clientPhone))}">${ico('call')}Llamar</a></div>
                    <div class="status-pick" role="radiogroup" aria-label="Estatus">${Object.entries(P.STATUS).map(([k, [l, i]]) => `<label class="st-${k}"><input type="radio" name="status" value="${k}" ${apt.status === k ? 'checked' : ''}><span>${ico(i)}${l}</span></label>`).join('')}</div>` : ''}
                <div class="grid g2">
                    ${P.input('clientName', 'Cliente', v.clientName, 'required list="dl-clients" autocomplete="off"')}${P.input('clientPhone', 'WhatsApp', v.clientPhone, 'type="tel" required')}
                    ${P.select('vehicleId', 'Auto', P.carOptions(v.vehicleId, v.vehicleTitle), v.vehicleId)}${P.select('appointmentType', 'Motivo', types, v.appointmentType)}
                    ${P.select('sellerId', 'Vendedor', P.sellerOptions(v.sellerId), v.sellerId)}
                    ${branches.length > 1 ? P.select('branchId', 'Sucursal', branches.map((b) => [b.id, b.shortName || b.name]), v.branchId) : ''}
                    ${P.input('date', 'Fecha', v.date, 'type="date" required')}${P.select('time', 'Hora', timeOptions(v.date, v.sellerId, v.time), v.time)}</div>
                <p class="notice" id="apt-warn" hidden></p>
                ${P.area('notes', 'Notas', v.notes)}
                <datalist id="dl-clients">${P.data.crm.leads.map((l) => `<option value="${esc(l.name)}">`).join('')}</datalist>`,
            onOpen(form, dlg) {
                const f = form.elements;
                const check = () => {
                    const { errors, warnings } = svc.checkAppointment({ date: f.date.value, time: f.time.value, sellerId: f.sellerId.value, vehicleId: f.vehicleId.value, status: form.querySelector('[name=status]:checked')?.value || 'confirmed' }, apt?.id);
                    const el = form.querySelector('#apt-warn');
                    const text = errors[0] || warnings[0] || '';
                    el.hidden = !text;
                    el.innerHTML = text ? `${ico('warning')}${esc(text)}` : '';
                };
                const redoTimes = () => {
                    f.time.innerHTML = P.options(timeOptions(f.date.value || v.date, f.sellerId.value, f.time.value), f.time.value);
                    check();
                };
                ['date', 'sellerId'].forEach((n) => f[n].addEventListener('change', redoTimes));
                form.addEventListener('change', check);
                f.clientName.addEventListener('change', () => {
                    const l = P.data.crm.leads.find((x) => P.norm(x.name) === P.norm(f.clientName.value));
                    if (!l || apt) return;
                    if (!f.clientPhone.value) f.clientPhone.value = l.phone;
                    if (!f.sellerId.value && P.seller(l.sellerId)) f.sellerId.value = l.sellerId;
                    if (!f.vehicleId.value && [...f.vehicleId.options].some((o) => o.value === l.vehicleId)) f.vehicleId.value = l.vehicleId;
                    redoTimes();
                });
                check();
                form.querySelector('#apt-del')?.addEventListener('click', () => (dlg.close(), P.commit('Cita eliminada', () => svc.deleteAppointment(apt.id))));
                form.querySelector('#apt-lead')?.addEventListener('click', () => (dlg.close(), P.openLead(lead.id)));
            },
            onSubmit(form) {
                const d = P.values(form);
                const car = P.byId(P.data.config.inventory, d.vehicleId);
                const branch = branches.find((b) => b.id === (d.branchId || v.branchId)) || branches[0];
                const payload = {
                    clientName: d.clientName, clientPhone: d.clientPhone, appointmentType: d.appointmentType, sellerId: d.sellerId, date: d.date, time: d.time, notes: d.notes,
                    vehicleId: d.vehicleId, vehicleTitle: car ? P.carTitle(car) : d.vehicleId ? v.vehicleTitle : 'Ver unidades en piso', vehiclePrice: car ? P.money(car.price) : '',
                    branchId: branch?.id || '', branchName: branch?.shortName || branch?.name || '', status: form.querySelector('[name=status]:checked')?.value || 'confirmed'
                };
                const { errors } = svc.checkAppointment(payload, apt?.id);
                if (errors.length) throw new Error(errors[0]);
                const done = P.commit(apt ? 'Cita actualizada' : `Cita agendada: ${P.dayName(d.date)}, ${P.time(d.time)}`, () => {
                    if (apt) svc.updateAppointment(apt.id, payload);
                    else svc.createAppointment({ ...payload, leadId: P.norm(lead?.name) === P.norm(d.clientName) ? lead?.id : '', source: 'manual', allowOverride: true });
                });
                return Boolean(done);
            }
        });
    };

    // ---------- Bloqueos ----------
    P.actions['block-new'] = () => openBlock();
    P.actions['block-open'] = (el) => openBlock(P.byId(P.data.crm.blocks, el.dataset.id));
    const openBlock = (b = null) => {
        P.openDialog({
            title: b ? 'Horario bloqueado' : 'Bloquear horario',
            submit: b ? 'Guardar cambios' : 'Bloquear',
            size: 'dlg-mid',
            extra: b ? '<button type="button" class="btn btn-danger" id="block-del">Quitar bloqueo</button>' : '',
            body: `<p class="hint">Mientras dure el bloqueo no se pueden agendar citas desde tu página con esa persona.</p><div class="grid g2">
                ${P.select('sellerId', 'Quién', [['', 'Todo el lote'], ...P.data.crm.sellers.map((s) => [s.id, s.name])], b?.sellerId ?? (P.seller(P.state.scope) ? P.state.scope : ''))}
                ${P.input('date', 'Fecha', b?.date || cal.date, 'type="date" required')}
                ${P.input('start', 'Desde', b?.start || '14:00', 'type="time"')}${P.input('end', 'Hasta', b?.end || '15:00', 'type="time"')}</div>
                <label class="check"><input type="checkbox" name="allDay" ${b?.allDay ? 'checked' : ''}><span>Todo el día</span></label>
                ${P.input('reason', 'Motivo', b?.reason, 'placeholder="Comida, vacaciones, trámite"', { optional: true })}`,
            onOpen(form, dlg) {
                const sync = () => ['start', 'end'].forEach((n) => (form.elements[n].disabled = form.elements.allDay.checked));
                form.elements.allDay.addEventListener('change', sync);
                sync();
                form.querySelector('#block-del')?.addEventListener('click', () => (dlg.close(), P.commit('Horario libre otra vez', () => svc.deleteBlock(b.id))));
            },
            onSubmit(form) {
                const d = P.values(form);
                if (!d.allDay && (!d.start || !d.end || d.end <= d.start)) throw new Error('La hora final debe ser después de la inicial.');
                return Boolean(P.commit('Horario bloqueado', () => svc.saveBlock({ ...(b ? { id: b.id } : {}), sellerId: d.sellerId, date: d.date, start: d.start, end: d.end, allDay: d.allDay, reason: d.reason })));
            }
        });
    };

    // ==========================================
    // PROSPECTOS
    // ==========================================
    const pros = (P.state.pros = { view: 'tablero', q: '', stage: 'activos' });
    const SOURCES = ['Página web', 'WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'Mercado Libre', 'Mostrador', 'Llamada', 'Recomendado', 'Otro'];
    const TEMPLATES = [['contacto', 'Primer mensaje'], ['ficha', 'Mandar datos del auto'], ['seguimiento', 'Dar seguimiento'], ['cita', 'Invitar a una cita']];
    const stageLabel = (id) => svc.LEAD_STAGES.find((s) => s.id === id)?.label || id;

    P.leadWa = (lead, tpl) => svc.buildLeadWhatsAppUrl(lead, tpl, P.byId(P.data.config.inventory, lead.vehicleId), P.seller(lead.sellerId)?.demo ? '' : P.seller(lead.sellerId)?.name || '', P.data.config);
    P.actions['lead-wa'] = (el) => {
        const lead = P.byId(P.data.crm.leads, el.dataset.id);
        const label = TEMPLATES.find(([k]) => k === el.dataset.tpl)?.[1] || 'Mensaje';
        setTimeout(() => {
            P.commit(lead.stage === 'nuevo' ? `${lead.name} pasó a Contactado` : 'Mensaje anotado en el expediente', () => {
                svc.addLeadNote(lead.id, { type: 'whatsapp', text: `Se abrió WhatsApp: ${label}` });
                if (lead.stage === 'nuevo') svc.setLeadStage(lead.id, 'contactado');
            });
            redrawLead(lead.id);
        }, 0);
    };
    P.changes['lead-assign'] = (el) => {
        const lead = P.byId(P.data.crm.leads, el.dataset.id);
        const who = P.seller(el.value);
        if (!who && !lead.sellerId) return;
        P.commit(who ? `${lead.name} ahora es de ${who.name}` : `${lead.name} quedó sin asignar`, () => assignLead(lead.id, el.value));
        redrawLead(lead.id);
    };
    /** Al asignar un prospecto, sus citas futuras sin vendedor se van con la misma persona si está libre. */
    const assignLead = (id, sellerId) => {
        svc.saveLead({ id, sellerId });
        if (!sellerId) return;
        svc.getAppointments().filter((a) => a.leadId === id && !P.seller(a.sellerId) && a.date >= P.today() && svc.isActiveApt(a)).forEach((a) => {
            if (!svc.checkAppointment({ ...a, sellerId }, a.id).errors.length) svc.updateAppointment(a.id, { sellerId });
        });
    };
    P.actions['lead-done'] = (el) => {
        const lead = P.byId(P.data.crm.leads, el.dataset.id);
        P.commit('Seguimiento hecho', () => {
            svc.addLeadNote(lead.id, { type: 'hecho', text: `Hecho: ${lead.nextAction.text}` });
            svc.saveLead({ id: lead.id, nextAction: null });
        });
        redrawLead(lead.id);
    };

    P.moveLead = (id, stage) => {
        const lead = P.byId(P.data.crm.leads, id);
        if (!lead || lead.stage === stage) return;
        if (stage === 'vendido') return P.openSale({ leadId: id });
        if (stage === 'perdido') {
            return void P.openDialog({
                title: `¿Por qué se perdió ${lead.name}?`, size: 'dlg-mid', submit: 'Marcar como perdido',
                body: `${P.select('reason', 'Motivo', ['Compró en otro lote', 'No le alcanzó el presupuesto', 'No le aprobaron el crédito', 'Dejó de contestar', 'El auto ya se vendió', 'Otro'], '')}${P.input('detail', 'Detalle', '', '', { optional: true })}`,
                onSubmit(form) {
                    const d = P.values(form);
                    P.commit(`${lead.name} pasó a Perdido`, () => {
                        svc.setLeadStage(id, 'perdido', { lostReason: d.detail ? `${d.reason} (${d.detail})` : d.reason });
                        if (lead.stage === 'apartado' && lead.vehicleId) P.setCarStatus(lead.vehicleId, 'available');
                    });
                    redrawLead(id);
                }
            });
        }
        const car = P.byId(P.data.config.inventory, lead.vehicleId);
        const reserve = stage === 'apartado' && car?.status === 'available';
        const release = lead.stage === 'apartado' && car?.status === 'reserved';
        P.commit(`${lead.name} pasó a ${stageLabel(stage)}${reserve ? `; ${P.carTitle(car)} quedó apartado` : release ? `; ${P.carTitle(car)} volvió a estar disponible` : ''}`, () => {
            svc.setLeadStage(id, stage);
            if (reserve) P.setCarStatus(car.id, 'reserved');
            if (release) P.setCarStatus(car.id, 'available');
        });
        redrawLead(id);
    };

    const leadMatches = (l) => {
        const words = P.norm(pros.q).split(/\s+/).filter(Boolean);
        return P.inScope(l.sellerId) && words.every((w) => P.norm(`${l.name} ${l.phone} ${l.vehicleTitle} ${l.source} ${l.tradeIn?.makeModel || ''}`).includes(w));
    };
    const nextApt = (l) => P.visibleApts().filter((a) => a.leadId === l.id && a.date >= P.today()).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0];
    const leadHint = (l) => {
        if (l.nextAction) {
            const late = l.nextAction.date < P.today();
            return `<p class="lead-next${late ? ' is-late' : ''}">${ico('notifications')}${esc(l.nextAction.text)}, ${esc(P.dayName(l.nextAction.date))}</p>`;
        }
        const a = nextApt(l);
        return a ? `<p class="lead-next">${ico('event')}${esc(P.dayName(a.date))}, ${esc(P.time(a.time))}</p>` : '';
    };
    const wants = (l) => (l.interest === 'venta' ? `Vende: ${l.tradeIn?.makeModel ? `${l.tradeIn.makeModel} ${l.tradeIn.year || ''}` : 'su auto'}` : l.vehicleTitle || 'Sin auto definido');

    const boardHTML = () => {
        const month = P.monthKey(P.today());
        const leads = P.data.crm.leads.filter(leadMatches);
        return `<div class="board" data-scroll="board">${svc.LEAD_STAGES.filter((s) => s.id !== 'perdido').map((s) => {
            const list = leads.filter((l) => l.stage === s.id && (s.id !== 'vendido' || P.monthKey(l.updatedAt) === month));
            return `<section class="board-col" data-stage="${s.id}"><h2>${s.label}<b>${list.length}</b></h2><div class="board-list">
                ${list.map((l) => `<button type="button" class="lead" draggable="true" data-act="lead-open" data-id="${esc(l.id)}">
                    <span class="lead-top"><strong>${esc(l.name)}</strong>${P.avatar(P.seller(l.sellerId), 'sm')}</span>
                    <span class="lead-car">${esc(wants(l))}</span>${leadHint(l)}<small>${esc(l.source)}, ${P.ago(l.createdAt)}</small></button>`).join('')}
                ${list.length ? '' : `<p class="board-empty">${{ apartado: 'Arrastra aquí a quien dejó anticipo; el auto se marca apartado.', vendido: 'Arrastra aquí para registrar la venta.' }[s.id] || 'Nadie en esta etapa.'}</p>`}</div></section>`;
        }).join('')}</div>`;
    };
    const tableHTML = () => {
        const list = P.data.crm.leads.filter((l) => leadMatches(l) && (pros.stage === 'todos' || (pros.stage === 'activos' ? !svc.CLOSED_STAGES.includes(l.stage) : l.stage === pros.stage)));
        if (!list.length) return P.empty('group', 'Nadie por aquí', pros.q ? 'Ningún prospecto coincide con tu búsqueda.' : 'Agrega a quien te pregunte por un auto y dale seguimiento desde aquí.');
        return `<div class="scroll-x" data-scroll="leads"><table><thead><tr><th>Cliente</th><th>Interés</th><th>Etapa</th><th>Vendedor</th><th>Siguiente paso</th><th>Llegó por</th></tr></thead><tbody>
            ${list.map((l) => `<tr><td><button type="button" class="link strong" data-act="lead-open" data-id="${esc(l.id)}">${esc(l.name)}</button><small>${esc(l.phone)}</small></td><td>${esc(wants(l))}</td>
                <td><select class="mini-select" data-change="lead-stage" data-id="${esc(l.id)}" aria-label="Etapa de ${esc(l.name)}">${P.options(svc.LEAD_STAGES.map((s) => [s.id, s.label]), l.stage)}</select></td>
                <td><select class="mini-select" data-change="lead-assign" data-id="${esc(l.id)}" aria-label="Vendedor de ${esc(l.name)}">${P.options(P.sellerOptions(l.sellerId), l.sellerId)}</select></td>
                <td>${leadHint(l) || '<span class="muted">Sin definir</span>'}</td><td>${esc(l.source)}<small>${P.ago(l.createdAt)}</small></td></tr>`).join('')}</tbody></table></div>`;
    };
    const prosBody = () => (pros.view === 'tablero' ? boardHTML() : `<section class="panel panel-flush">${tableHTML()}</section>`);

    P.pages.prospectos = {
        render() {
            const lost = P.data.crm.leads.filter((l) => l.stage === 'perdido' && P.inScope(l.sellerId)).length;
            return `
            ${P.head('Prospectos', 'Todos los que preguntaron por un auto, desde el primer mensaje hasta la venta.', `<button type="button" class="btn" data-act="leads-csv">${ico('download')}Excel</button><button type="button" class="btn btn-main" data-act="lead-new">${ico('person_add')}Nuevo prospecto</button>`)}
            ${P.scopeBar(P.countBySeller(P.data.crm.leads.filter((l) => !svc.CLOSED_STAGES.includes(l.stage))))}
            <div class="toolbar"><label class="search">${ico('search')}<span class="sr">Buscar prospectos</span><input type="search" id="pros-q" data-input="pros-q" value="${esc(pros.q)}" placeholder="Nombre, teléfono o auto"></label>
                ${pros.view === 'lista' ? `<select data-change="pros-stage" aria-label="Filtrar por etapa">${P.options([['activos', 'Activos'], ['todos', 'Todos'], ...svc.LEAD_STAGES.map((s) => [s.id, s.label])], pros.stage)}</select>` : lost ? `<button type="button" class="link" data-act="pros-lost">Ver perdidos (${lost})</button>` : ''}
                <div class="seg" role="group" aria-label="Vista de prospectos">${[['tablero', 'Tablero'], ['lista', 'Lista']].map(([id, l]) => `<button type="button" data-act="pros-view" data-id="${id}" aria-pressed="${pros.view === id}">${l}</button>`).join('')}</div></div>
            <div id="pros-body">${prosBody()}</div>`;
        },
        after(view) {
            const box = view.querySelector('#pros-body');
            let id = '';
            const col = (e) => e.target.closest('.board-col');
            const mark = (el) => box.querySelectorAll('.board-col').forEach((c) => c.classList.toggle('is-over', c === el));
            box.addEventListener('dragstart', (e) => {
                id = e.target.closest?.('.lead')?.dataset.id || '';
                if (id) e.dataTransfer.setData('text/plain', id);
            });
            box.addEventListener('dragover', (e) => id && col(e) && (e.preventDefault(), mark(col(e))));
            box.addEventListener('dragend', () => (mark(null), (id = '')));
            box.addEventListener('drop', (e) => {
                const target = col(e);
                if (!id || !target) return;
                e.preventDefault();
                mark(null);
                P.moveLead(id, target.dataset.stage);
                id = '';
            });
        },
        onRoute(param) {
            if (param && P.byId(P.data.crm.leads, param)) P.openLead(param);
        }
    };
    P.inputs['pros-q'] = (el) => ((pros.q = el.value), P.renderPart('pros-body', prosBody()));
    P.changes['pros-stage'] = (el) => ((pros.stage = el.value), P.render());
    P.actions['pros-view'] = (el) => ((pros.view = el.dataset.id), P.render());
    P.actions['pros-lost'] = () => (Object.assign(pros, { view: 'lista', stage: 'perdido' }), P.render());
    P.changes['lead-stage'] = (el) => {
        const { id } = el.dataset;
        const next = el.value;
        el.value = P.byId(P.data.crm.leads, id).stage; // si se cancela el diálogo, se queda como estaba
        P.moveLead(id, next);
    };
    P.actions['lead-new'] = () => P.openLeadForm();
    P.actions['lead-open'] = (el) => P.openLead(el.dataset.id);
    P.actions['leads-csv'] = () => {
        const list = P.data.crm.leads.filter((l) => P.inScope(l.sellerId));
        P.csv('prospectos.csv', ['Cliente', 'Teléfono', 'Correo', 'Etapa', 'Interés', 'Vendedor', 'Llegó por', 'Forma de pago', 'Presupuesto', 'Siguiente paso', 'Fecha', 'Creado'],
            list.map((l) => [l.name, l.phone, l.email, stageLabel(l.stage), wants(l), P.seller(l.sellerId)?.name || '', l.source, l.payment, l.budget || '', l.nextAction?.text || '', l.nextAction?.date || '', l.createdAt.slice(0, 10)]));
        P.toast(`Se descargaron ${P.plural(list.length, 'prospecto', 'prospectos')}`);
    };

    P.openLeadForm = (lead = null) => {
        const t = lead?.tradeIn || {};
        P.openDialog({
            title: lead ? `Datos de ${lead.name}` : 'Nuevo prospecto',
            submit: lead ? 'Guardar cambios' : 'Agregar prospecto',
            body: `<div class="grid g2">
                ${P.input('name', 'Nombre', lead?.name, 'required autocomplete="off"')}${P.input('phone', 'WhatsApp', lead?.phone, 'type="tel"')}
                ${P.select('interest', 'Quiere', [['compra', 'Comprar un auto'], ['venta', 'Vender o dejar su auto']], lead?.interest)}${P.select('vehicleId', 'Auto que le interesa', P.carOptions(lead?.vehicleId, lead?.vehicleTitle), lead?.vehicleId)}
                ${P.select('sellerId', 'Vendedor', P.sellerOptions(lead?.sellerId ?? (P.seller(P.state.scope) ? P.state.scope : '')), lead?.sellerId ?? P.state.scope)}${P.select('source', 'Llegó por', SOURCES.includes(lead?.source || 'WhatsApp') ? SOURCES : [lead.source, ...SOURCES], lead?.source || 'WhatsApp')}
                ${P.select('payment', 'Cómo piensa pagar', [['', 'No sabe todavía'], 'Contado', 'Crédito', 'Auto a cuenta'], lead?.payment)}${P.input('budget', 'Presupuesto', lead?.budget || '', 'type="number" min="0" step="any"', { optional: true })}
                ${P.input('email', 'Correo', lead?.email, 'type="email"', { optional: true })}</div>
                <fieldset id="trade"><legend>Su auto</legend><div class="grid g3">${P.input('tMake', 'Marca y modelo', t.makeModel)}${P.input('tYear', 'Año', t.year)}${P.input('tKm', 'Kilometraje', t.mileage)}</div>${P.input('tCond', 'Estado y papeles', t.condition)}</fieldset>
                ${lead ? '' : P.area('note', 'Qué te dijo', '')}`,
            onOpen(form) {
                const sync = () => (form.querySelector('#trade').hidden = !(form.elements.interest.value === 'venta' || form.elements.payment.value === 'Auto a cuenta' || t.makeModel));
                form.addEventListener('change', sync);
                sync();
            },
            onSubmit(form) {
                const d = P.values(form);
                const twin = !lead && svc.phoneKey(d.phone).length >= 8 && P.data.crm.leads.find((l) => svc.phoneKey(l.phone) === svc.phoneKey(d.phone));
                if (twin) throw new Error(`Ese teléfono ya es de ${twin.name}. Búscalo en Prospectos.`);
                const car = P.byId(P.data.config.inventory, d.vehicleId);
                const payload = {
                    ...(lead ? { id: lead.id } : {}), name: d.name, phone: d.phone, email: d.email, interest: d.interest, sellerId: d.sellerId, source: d.source, payment: d.payment, budget: Number(d.budget) || 0,
                    vehicleId: d.vehicleId, vehicleTitle: car ? P.carTitle(car) : d.vehicleId ? lead?.vehicleTitle || '' : '',
                    tradeIn: d.tMake ? { ...t, makeModel: d.tMake, year: d.tYear, mileage: d.tKm, condition: d.tCond } : null
                };
                const saved = P.commit(lead ? 'Datos guardados' : `${d.name} se agregó a tus prospectos`, () => {
                    const l = svc.saveLead(payload);
                    if (d.note) svc.addLeadNote(l.id, { text: d.note });
                    return l;
                });
                if (saved && lead) redrawLead(lead.id);
                return Boolean(saved);
            }
        });
    };

    // ---------- Expediente ----------
    const NOTE_ICONS = { nota: 'sticky_note_2', llamada: 'call', whatsapp: 'chat', etapa: 'flag', sistema: 'web', hecho: 'task_alt' };
    const leadBody = (l) => {
        const car = P.byId(P.data.config.inventory, l.vehicleId);
        const apts = P.data.apts.filter((a) => a.leadId === l.id).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
        const t = l.tradeIn;
        const facts = [['Llegó por', l.source], ['Forma de pago', l.payment], ['Presupuesto', l.budget ? P.money(l.budget) : ''], ['Correo', l.email], ['Se perdió por', l.lostReason]].filter(([, v]) => v);
        return `
            <header class="drawer-head"><div><h2 id="lead-title" tabindex="-1" autofocus>${esc(l.name)}${l.demo ? ' <span class="tag">Ejemplo</span>' : ''}</h2><p>${esc(l.phone || 'Sin teléfono')}, ${P.ago(l.createdAt)}</p></div>
                <button type="button" class="icon-btn" data-k="edit" aria-label="Editar datos">${ico('edit')}</button><button type="button" class="icon-btn" data-k="close" aria-label="Cerrar">${ico('close')}</button></header>
            <div class="drawer-body">
                <div class="grid g2">
                    ${P.field('ld-stage', 'Etapa', `<select id="f-ld-stage" data-change="lead-stage" data-id="${esc(l.id)}">${P.options(svc.LEAD_STAGES.map((s) => [s.id, s.label]), l.stage)}</select>`)}
                    ${P.field('ld-seller', 'Vendedor', `<select id="f-ld-seller" data-change="lead-assign" data-id="${esc(l.id)}">${P.options(P.sellerOptions(l.sellerId), l.sellerId)}</select>`)}</div>
                ${l.phone ? `<div class="row wa-row">${TEMPLATES.filter(([k]) => k !== 'ficha' || car).map(([k, label]) => P.waLink(P.leadWa(l, k), label, `data-act="lead-wa" data-id="${esc(l.id)}" data-tpl="${k}"`)).join('')}<a class="btn btn-sm" href="${esc(svc.normalizeTelHref(l.phone))}">${ico('call')}Llamar</a></div>` : ''}
                <section class="next-step"><h3>Siguiente paso</h3>${l.nextAction
                    ? `<p class="${l.nextAction.date < P.today() ? 'is-late' : ''}"><strong>${esc(l.nextAction.text)}</strong>, ${esc(P.dayName(l.nextAction.date))}</p><button type="button" class="btn btn-sm" data-act="lead-done" data-id="${esc(l.id)}">Hecho</button>`
                    : `<form data-k="next" class="inline-form"><input name="text" required placeholder="Ej. Llamar para saber si le aprobaron el crédito" aria-label="Qué sigue"><input type="date" name="date" required value="${svc.addDaysToDateStr(P.today(), 1)}" min="${P.today()}" aria-label="Cuándo"><button class="btn btn-sm">Programar</button></form>`}</section>
                ${car ? `<button type="button" class="lead-auto" data-act="car-open" data-id="${esc(car.id)}"><img src="${esc(car.image)}" alt=""><span><strong>${esc(P.carTitle(car))}</strong><small>${P.money(car.price)}, ${esc(svc.formatMileageKm(car.mileage))}${car.status === 'available' ? '' : car.status === 'reserved' ? ', apartado' : ', vendido'}</small></span></button>` : l.vehicleTitle ? `<p>Le interesa: <strong>${esc(l.vehicleTitle)}</strong></p>` : ''}
                ${t?.makeModel ? `<section><h3>Su auto</h3><p><strong>${esc(t.makeModel)} ${esc(t.year || '')}</strong>${t.mileage ? `, ${esc(svc.formatMileageKm(t.mileage))}` : ''}<br>${esc([t.condition, t.intent].filter(Boolean).join('. '))}</p>
                    <form data-k="offer" class="inline-form"><input type="number" name="offer" min="0" step="any" value="${esc(t.offer || '')}" placeholder="Tu oferta" aria-label="Oferta por su auto"><button class="btn btn-sm">Guardar oferta</button></form></section>` : ''}
                ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
                <section><header class="mini-head"><h3>Citas</h3><button type="button" class="btn btn-sm" data-k="apt">${ico('add')}Agendar</button></header>
                    ${apts.length ? `<ul class="mini-list">${apts.map((a) => `<li><button type="button" data-act="apt-open" data-id="${esc(a.id)}"><strong>${esc(P.dayName(a.date))}, ${esc(P.time(a.time))}</strong><small>${esc(a.appointmentType)}</small></button>${P.statusTag(a.status)}</li>`).join('')}</ul>` : '<p class="muted">Todavía no tiene citas.</p>'}</section>
                <section><h3>Historial</h3>
                    <form data-k="note" class="note-form"><textarea name="text" rows="2" required placeholder="Anota qué hablaron" aria-label="Nueva nota"></textarea><div class="row"><select name="type" aria-label="Tipo de nota">${P.options([['nota', 'Nota'], ['llamada', 'Llamada'], ['whatsapp', 'WhatsApp']], 'nota')}</select><button class="btn btn-sm btn-main">Guardar nota</button></div></form>
                    ${l.notes.length ? `<ul class="timeline">${l.notes.map((n) => `<li>${ico(NOTE_ICONS[n.type] || 'sticky_note_2')}<div><p>${esc(n.text)}</p><small>${P.ago(n.at)}</small></div></li>`).join('')}</ul>` : ''}</section>
            </div>
            <footer class="drawer-foot"><button type="button" class="btn btn-danger" data-k="del">Eliminar</button>${svc.CLOSED_STAGES.includes(l.stage) ? '' : `<button type="button" class="btn" data-k="lost">Se perdió</button><button type="button" class="btn btn-main" data-k="sale">${ico('sell')}Registrar venta</button>`}</footer>`;
    };
    const drawer = () => document.getElementById('lead-drawer');
    const redrawLead = (id) => {
        const dlg = drawer();
        if (!dlg?.open || dlg.dataset.id !== id) return;
        const lead = P.byId(P.data.crm.leads, id);
        if (!lead) return dlg.close();
        const top = dlg.querySelector('.drawer-body')?.scrollTop || 0;
        const draft = dlg.querySelector('.note-form textarea')?.value || '';
        dlg.innerHTML = leadBody(lead);
        dlg.querySelector('.drawer-body').scrollTop = top;
        dlg.querySelector('.note-form textarea').value = draft; // no se pierde una nota a medio escribir
    };
    P.openLead = (id) => {
        const lead = P.byId(P.data.crm.leads, id);
        if (!lead) return;
        let dlg = drawer();
        if (!dlg) {
            dlg = Object.assign(document.createElement('dialog'), { id: 'lead-drawer', className: 'drawer' });
            dlg.setAttribute('aria-labelledby', 'lead-title');
            document.body.append(dlg);
            dlg.addEventListener('click', (e) => {
                if (e.target === dlg) return dlg.close();
                const k = e.target.closest('button[data-k]')?.dataset.k;
                const current = P.byId(P.data.crm.leads, dlg.dataset.id);
                if (!k || !current) return;
                if (k === 'close') dlg.close();
                if (k === 'edit') P.openLeadForm(current);
                if (k === 'apt') P.openAppointment({ leadId: current.id });
                if (k === 'lost') P.moveLead(current.id, 'perdido');
                if (k === 'sale') P.openSale({ leadId: current.id });
                if (k === 'del') (dlg.close(), P.commit(`${current.name} se eliminó`, () => svc.deleteLead(current.id)));
            });
            dlg.addEventListener('submit', (e) => {
                const kind = e.target.dataset.k;
                if (!kind) return;
                e.preventDefault();
                const d = P.values(e.target);
                const { id: leadId } = dlg.dataset;
                if (kind === 'note') e.target.reset();
                if (kind === 'note') P.commit('Nota guardada', () => svc.addLeadNote(leadId, { type: d.type, text: d.text }));
                if (kind === 'next') P.commit(`Seguimiento programado para ${P.dayName(d.date)}`, () => svc.saveLead({ id: leadId, nextAction: { text: d.text, date: d.date } }));
                if (kind === 'offer') P.commit('Oferta guardada', () => {
                    const l = P.byId(P.data.crm.leads, leadId);
                    svc.saveLead({ id: leadId, tradeIn: { ...l.tradeIn, offer: Number(d.offer) || 0 } });
                    if (d.offer) svc.addLeadNote(leadId, { text: `Oferta por su auto: ${P.money(d.offer)}` });
                });
                redrawLead(leadId);
            });
        }
        dlg.dataset.id = id;
        dlg.innerHTML = leadBody(lead);
        if (!dlg.open) dlg.showModal();
    };

    // El expediente abierto se actualiza con cualquier cambio, incluso «Deshacer»
    const baseRefresh = P.refresh;
    P.refresh = () => {
        baseRefresh();
        const dlg = drawer();
        if (dlg?.open) redrawLead(dlg.dataset.id);
    };
})();
