/**
 * CRM del lote — Mi página: contacto, enlaces libres, horario de citas, sucursales, crédito, acceso y respaldo.
 */
(() => {
    const P = window.Panel;
    const { svc, esc, ico } = P;

    const SECTIONS = [
        ['contacto', 'Contacto', 'call'],
        ['enlaces', 'Enlaces y redes', 'link'],
        ['horario', 'Horario de citas', 'schedule'],
        ['sucursales', 'Sucursales', 'storefront'],
        ['credito', 'Crédito', 'percent'],
        ['acceso', 'Acceso y respaldo', 'shield_lock']
    ];
    const current = () => (SECTIONS.some(([id]) => id === P.state.param) ? P.state.param : 'contacto');
    const form = (id, body) => `<form class="panel settings" id="set-${id}" data-set="${id}" novalidate>${body}<p class="form-error" role="alert"></p>
        <footer class="save-bar"><span>Tienes cambios sin guardar</span><button type="submit" class="btn btn-main">Guardar cambios</button></footer></form>`;

    // ---------- Enlaces ----------
    let links = [];
    const SUGGEST = [
        ['Facebook', 'https://www.facebook.com/'], ['Instagram', 'https://www.instagram.com/'], ['TikTok', 'https://www.tiktok.com/@'], ['YouTube', 'https://www.youtube.com/@'],
        ['Mercado Libre', 'https://www.mercadolibre.com.mx/perfil/'], ['Google Maps', 'https://maps.app.goo.gl/'], ['Grupo de WhatsApp', 'https://chat.whatsapp.com/'], ['Otro enlace', '']
    ];
    const linkRows = () => links.length
        ? links.map((l, i) => `<li data-i="${i}" class="${l.visible === false ? 'is-off' : ''}">
            <div class="link-order"><button type="button" class="icon-btn" data-link="up" aria-label="Subir ${esc(l.label || 'enlace')}" ${i ? '' : 'disabled'}>${ico('keyboard_arrow_up')}</button><button type="button" class="icon-btn" data-link="down" aria-label="Bajar ${esc(l.label || 'enlace')}" ${i < links.length - 1 ? '' : 'disabled'}>${ico('keyboard_arrow_down')}</button></div>
            <input name="label-${i}" value="${esc(l.label)}" placeholder="Nombre" aria-label="Nombre del enlace ${i + 1}">
            <input name="url-${i}" value="${esc(l.url)}" placeholder="Pega aquí la dirección" aria-label="Dirección del enlace ${i + 1}" inputmode="url" autocapitalize="none" spellcheck="false">
            <button type="button" class="icon-btn" data-link="eye" aria-pressed="${l.visible !== false}" aria-label="${l.visible === false ? 'Mostrar' : 'Ocultar'} ${esc(l.label || 'enlace')} en la página" title="${l.visible === false ? 'Oculto' : 'Visible en tu página'}">${ico(l.visible === false ? 'visibility_off' : 'visibility')}</button>
            <button type="button" class="icon-btn" data-link="del" aria-label="Quitar ${esc(l.label || 'enlace')}" title="Quitar">${ico('delete')}</button></li>`).join('')
        : '<li class="muted">Todavía no hay enlaces. Agrega el primero abajo.</li>';
    const linkPreview = () => {
        const good = links.filter((l) => l.visible !== false && svc.normalizeLinkUrl(l.url));
        return good.length ? good.map((l) => `<span>${esc(l.label || svc.detectLinkLabel(l.url))}</span>`).join('') : '<em>Sin enlaces visibles</em>';
    };

    const VIEWS = {
        contacto() {
            const { info = {}, contact = {} } = P.data.config;
            return form('contacto', `
                <h2>Teléfonos y WhatsApp</h2>
                <div class="grid g2">
                    ${P.input('whatsapp', 'WhatsApp que recibe cotizaciones y citas', info.whatsapp, 'type="tel" required', { hint: `<a class="link" id="wa-test" href="${esc(svc.buildWaUrl(info.whatsapp, info.whatsappMessage))}" target="_blank" rel="noopener">Probar este WhatsApp</a>` })}
                    ${P.input('phone', 'Teléfono principal', info.phone, 'type="tel" required')}
                    ${P.input('secondaryPhone', 'Segundo teléfono', info.secondaryPhone, 'type="tel"', { optional: true })}${P.input('email', 'Correo', info.email, 'type="email"', { optional: true })}</div>
                ${P.area('whatsappMessage', 'Mensaje con el que te escriben desde la página', info.whatsappMessage)}
                <h2>Horario que se muestra</h2>
                <div class="grid g3">${P.input('weekdays', 'Lunes a viernes', info.hours?.weekdays)}${P.input('saturday', 'Sábado', info.hours?.saturday)}${P.input('sunday', 'Domingo', info.hours?.sunday)}</div>
                <h2>Dirección</h2>
                ${P.input('address', 'Dirección completa', info.address)}
                <div class="grid g2">${P.input('shortAddress', 'Dirección corta', info.shortAddress)}${P.input('referenceLocation', 'Referencia para llegar', info.referenceLocation)}
                    ${P.input('maps', 'Enlace de Google Maps', info.socials?.maps === '#' ? '' : info.socials?.maps, 'inputmode="url"')}${P.input('mapIframeSrc', 'Mapa insertado', contact.mapIframeSrc, '', { hint: 'En Google Maps: Compartir, Insertar un mapa, copiar el código.' })}</div>`);
        },
        enlaces() {
            links = svc.getLinks(P.data.config).map((l) => ({ ...l }));
            return form('enlaces', `
                <h2>Enlaces de tu página</h2><p class="hint">Agrega los que quieras: redes, catálogos, grupos o cualquier sitio. Aparecen al pie de tu página en este orden.</p>
                <ul class="links" id="links">${linkRows()}</ul>
                <div class="row suggest">${SUGGEST.map(([l], i) => `<button type="button" class="btn btn-sm" data-suggest="${i}">${ico('add')}${l}</button>`).join('')}</div>
                <h2>Así se ven</h2><div class="link-preview" id="link-preview">${linkPreview()}</div>`);
        },
        horario() {
            const s = P.data.config.schedule || {};
            return form('horario', `
                <h2>Días y horas para agendar</h2><p class="hint">Es lo que tus clientes pueden elegir en la página. Los días de cada vendedor se cambian en Equipo.</p>
                <div class="scroll-x"><table class="hours"><thead><tr><th>Día</th><th>Abre</th><th>Cierra</th><th>Comida desde</th><th>Comida hasta</th></tr></thead><tbody>${P.WEEK.map(([d]) => {
                    const r = s.days?.[d] || {};
                    const t = (k, l) => `<td><input type="time" name="${k}-${d}" value="${esc(r[k])}" aria-label="${l}, ${svc.DAYS_ES_LONG[d]}"></td>`;
                    return `<tr><td><label class="check"><input type="checkbox" name="enabled-${d}" ${r.enabled ? 'checked' : ''}><span>${svc.DAYS_ES_LONG[d]}</span></label></td>${t('start', 'Abre')}${t('end', 'Cierra')}${t('breakStart', 'Comida desde')}${t('breakEnd', 'Comida hasta')}</tr>`;
                }).join('')}</tbody></table></div>
                <div class="grid g2">${P.select('slotDurationMinutes', 'Duración de cada cita', [[30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], [90, '1 hora y media'], [120, '2 horas']], s.slotDurationMinutes)}
                    ${P.select('leadTimeMinutes', 'Anticipación mínima', [[0, 'Sin mínimo'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [240, '4 horas'], [1440, 'Un día']], s.leadTimeMinutes)}</div>
                <h2>Días cerrados</h2><ul class="chips" id="closed-days">${closedChips(s.blockedDates || [])}</ul>
                <div class="row"><input type="date" id="closed-new" aria-label="Día que vas a cerrar" min="${P.today()}"><button type="button" class="btn" id="closed-add">Cerrar ese día</button></div>
                <input type="hidden" name="blockedDates" value="${esc((s.blockedDates || []).join(','))}">`);
        },
        sucursales() {
            const list = P.data.config.contact?.branches || [];
            return `<section class="panel settings"><header class="panel-head"><h2>Sucursales</h2><button type="button" class="btn btn-main" data-act="branch-open" data-i="-1">${ico('add')}Agregar sucursal</button></header>
                ${list.length ? `<ul class="mini-list">${list.map((b, i) => `<li><button type="button" data-act="branch-open" data-i="${i}"><strong>${esc(b.name || b.shortName)}</strong><small>${esc(b.address)}</small><small>${esc([b.phone, b.hours].filter(Boolean).join(', '))}</small></button><button type="button" class="icon-btn" data-act="branch-del" data-i="${i}" aria-label="Eliminar ${esc(b.shortName || b.name)}">${ico('delete')}</button></li>`).join('')}</ul>` : P.empty('storefront', 'Una sola ubicación', 'Tu página usa la dirección principal. Agrega sucursales si tienes más de un piso de venta.')}</section>`;
        },
        credito() {
            const f = P.data.config.financing || {};
            return form('credito', `
                <h2>Cómo se calculan las mensualidades</h2><p class="hint">Se usa en las tarjetas de autos, las fichas y el simulador.</p>
                <div class="grid g4">${P.input('minDownPaymentPercent', 'Enganche mínimo (%)', f.minDownPaymentPercent, 'type="number" min="0" max="90" required')}${P.input('maxDownPaymentPercent', 'Enganche máximo (%)', f.maxDownPaymentPercent, 'type="number" min="5" max="95" required')}
                    ${P.input('defaultDownPaymentPercent', 'Enganche de inicio (%)', f.defaultDownPaymentPercent, 'type="number" min="0" max="95" required')}${P.input('annualInterestRate', 'Tasa anual (%)', f.annualInterestRate, 'type="number" min="0.01" max="120" step="0.01" required')}</div>
                <fieldset><legend>Plazos que se ofrecen</legend><div class="day-checks">${[12, 18, 24, 36, 48, 60, 72].map((m) => `<label><input type="checkbox" name="term-${m}" ${(f.availableTerms || []).map(Number).includes(m) ? 'checked' : ''}><span>${m} meses</span></label>`).join('')}</div></fieldset>
                <div class="grid g2">${P.select('defaultTermMonths', 'Plazo de inicio', [12, 18, 24, 36, 48, 60, 72].map((m) => [m, `${m} meses`]), f.defaultTermMonths)}${P.input('partnerBanks', 'Bancos y financieras', f.partnerBanks)}</div>
                <p class="quote" id="quote"></p>
                ${P.area('requirements', 'Requisitos, uno por renglón', (f.requirements || []).join('\n'), 'rows="4"')}${P.area('legalDisclaimer', 'Aviso legal del simulador', f.legalDisclaimer)}`);
        },
        acceso() {
            const sec = P.data.config.security || {};
            return `${form('acceso', `<h2>PIN de entrada</h2>
                <label class="switch-row"><input type="checkbox" role="switch" name="pinEnabled" ${sec.pinEnabled ? 'checked' : ''}><span><strong>Pedir PIN al abrir el panel</strong><small>Evita que alguien lo abra por accidente en este equipo.</small></span></label>
                <div class="grid g2">${P.input('pin', 'PIN', sec.pin, 'inputmode="numeric" autocomplete="off" minlength="4" maxlength="16" required')}</div>`)}
                <section class="panel settings"><h2>Respaldo</h2><p>La información se guarda en este navegador. Descarga un respaldo antes de cambiar de equipo o borrar el historial.</p>
                <div class="row"><button type="button" class="btn btn-main" data-act="backup">${ico('download')}Descargar respaldo</button><label class="btn">${ico('upload')}Cargar respaldo<input type="file" class="sr" accept="application/json,.json" data-change="restore"></label></div></section>
                <section class="panel settings"><h2>Publicar cambios de la página</h2><p>Descarga el archivo con tu inventario y datos públicos para subirlo a tu sitio. No incluye clientes, ventas ni costos.</p>
                <div class="row"><button type="button" class="btn" data-act="export-config">${ico('download')}Descargar config-v2.js</button><button type="button" class="btn btn-danger" data-act="reset-config">Volver a la página original</button></div></section>`;
        }
    };
    const closedChips = (dates) => dates.length
        ? [...dates].sort().map((d) => `<li>${esc(P.longDate(d, true))}<button type="button" data-open-day="${esc(d)}" aria-label="Volver a abrir ${esc(P.longDate(d, true))}">${ico('close')}</button></li>`).join('')
        : '<li class="muted">Ninguno</li>';

    P.pages.pagina = {
        render() {
            const id = current();
            return `${P.head('Mi página', 'Los datos que ven tus clientes.', `<a class="btn" href="index.html" target="_blank" rel="noopener">${ico('open_in_new')}Ver mi página</a>`)}
                <div class="settings-layout"><nav class="settings-nav" aria-label="Secciones de Mi página" data-scroll="setnav">${SECTIONS.map(([s, l, i]) => `<a href="#pagina/${s}"${s === id ? ' aria-current="page"' : ''}>${ico(i)}${l}</a>`).join('')}</nav>
                <div class="settings-main">${VIEWS[id]()}</div></div>`;
        },
        after(view) {
            const f = view.querySelector('form[data-set]');
            if (!f) return;
            const touch = () => ((P.dirtyForm = true), f.classList.add('is-dirty'));
            f.addEventListener('input', (e) => e.target.id !== 'closed-new' && touch());
            f.addEventListener('submit', (e) => (e.preventDefault(), save(f)));
            WIRE[f.dataset.set]?.(f, touch);
        }
    };

    const WIRE = {
        contacto(f) {
            f.addEventListener('input', () => (f.querySelector('#wa-test').href = svc.buildWaUrl(f.elements.whatsapp.value, f.elements.whatsappMessage.value)));
        },
        enlaces(f, touch) {
            const ul = f.querySelector('#links');
            const redraw = (focus) => {
                ul.innerHTML = linkRows();
                f.querySelector('#link-preview').innerHTML = linkPreview();
                if (focus !== undefined) f.elements[`url-${focus}`]?.focus();
            };
            ul.addEventListener('input', (e) => {
                const [key, i] = e.target.name.split('-');
                const link = links[i];
                link[key] = e.target.value;
                if (key === 'url' && (!link.label || link.auto)) {
                    link.label = svc.detectLinkLabel(link.url);
                    link.auto = true;
                    f.elements[`label-${i}`].value = link.label;
                }
                if (key === 'label') link.auto = false;
                f.querySelector('#link-preview').innerHTML = linkPreview();
            });
            ul.addEventListener('click', (e) => {
                const b = e.target.closest('[data-link]');
                if (!b) return;
                const i = Number(b.closest('li').dataset.i);
                const swap = (j) => ([links[i], links[j]] = [links[j], links[i]]);
                ({ up: () => swap(i - 1), down: () => swap(i + 1), eye: () => (links[i].visible = links[i].visible === false), del: () => links.splice(i, 1) })[b.dataset.link]();
                redraw();
                touch();
            });
            f.addEventListener('click', (e) => {
                const s = e.target.closest('[data-suggest]')?.dataset.suggest;
                if (s === undefined) return;
                const [label, url] = SUGGEST[s];
                links.push({ id: `enl-${Date.now().toString(36)}`, label: url ? label : '', url, visible: true, auto: !url });
                redraw(links.length - 1);
                const input = f.elements[`url-${links.length - 1}`];
                input.setSelectionRange(input.value.length, input.value.length);
                touch();
            });
        },
        horario(f, touch) {
            const hidden = f.elements.blockedDates;
            const get = () => hidden.value.split(',').filter(Boolean);
            const set = (list) => ((hidden.value = list.join(',')), (f.querySelector('#closed-days').innerHTML = closedChips(list)), touch());
            f.querySelector('#closed-add').addEventListener('click', () => {
                const { value } = f.querySelector('#closed-new');
                if (value) set([...new Set([...get(), value])]);
            });
            f.querySelector('#closed-days').addEventListener('click', (e) => {
                const day = e.target.closest('[data-open-day]')?.dataset.openDay;
                if (day) set(get().filter((d) => d !== day));
            });
        },
        credito(f) {
            const preview = () => {
                const d = P.values(f);
                const q = svc.calculateFinancingQuote(300000, Number(d.defaultDownPaymentPercent), Number(d.defaultTermMonths), { annualInterestRate: Number(d.annualInterestRate) });
                f.querySelector('#quote').innerHTML = `Un auto de $300,000 con ${esc(d.defaultDownPaymentPercent)}% de enganche queda en <strong>${P.money(q.monthlyPayment)} al mes</strong> a ${esc(d.defaultTermMonths)} meses.`;
            };
            f.addEventListener('input', preview);
            preview();
        }
    };

    const APPLY = {
        contacto(cfg, d) {
            const { weekdays, saturday, sunday, maps, mapIframeSrc, ...info } = d;
            if (svc.normalizeWaNumber(info.whatsapp).length < 12) throw new Error('El WhatsApp necesita 10 dígitos.');
            if (maps && !svc.normalizeLinkUrl(maps)) throw new Error('El enlace de Google Maps no es una dirección válida.');
            const map = svc.extractIframeSrc(mapIframeSrc);
            if (map && !svc.normalizeLinkUrl(map)) throw new Error('El mapa insertado no es una dirección válida.');
            Object.assign(cfg.info, info, { hours: { weekdays, saturday, sunday }, socials: { ...cfg.info.socials, maps: svc.normalizeLinkUrl(maps) || '#' } });
            cfg.contact = { ...cfg.contact, mapIframeSrc: map };
        },
        enlaces(cfg) {
            const used = links.filter((l) => l.url.trim() || l.label.trim());
            const bad = used.find((l) => !svc.normalizeLinkUrl(l.url));
            if (bad) throw new Error(`Revisa la dirección de «${bad.label || 'enlace sin nombre'}»: ${bad.url.trim() ? 'no es un enlace válido.' : 'está vacía.'}`);
            cfg.info.links = used.map((l) => ({ id: l.id, label: l.label.trim() || svc.detectLinkLabel(l.url), url: svc.normalizeLinkUrl(l.url), visible: l.visible !== false }));
        },
        horario(cfg, d) {
            const days = {};
            P.WEEK.forEach(([k]) => {
                const r = { enabled: d[`enabled-${k}`], start: d[`start-${k}`], end: d[`end-${k}`], breakStart: d[`breakStart-${k}`], breakEnd: d[`breakEnd-${k}`] };
                if (r.enabled && (!r.start || !r.end || r.end <= r.start)) throw new Error(`${svc.DAYS_ES_LONG[k]}: la hora de cierre debe ser después de la de apertura.`);
                if (Boolean(r.breakStart) !== Boolean(r.breakEnd) || (r.breakStart && r.breakEnd <= r.breakStart)) throw new Error(`${svc.DAYS_ES_LONG[k]}: revisa el horario de comida.`);
                days[k] = r;
            });
            Object.assign(cfg.schedule, { days, slotDurationMinutes: Number(d.slotDurationMinutes), leadTimeMinutes: Number(d.leadTimeMinutes), blockedDates: d.blockedDates.split(',').filter(Boolean) });
        },
        credito(cfg, d) {
            const n = (k) => Number(d[k]);
            const terms = [12, 18, 24, 36, 48, 60, 72].filter((m) => d[`term-${m}`]);
            if (!terms.length) throw new Error('Elige al menos un plazo.');
            if (n('maxDownPaymentPercent') <= n('minDownPaymentPercent')) throw new Error('El enganche máximo debe ser mayor que el mínimo.');
            if (n('defaultDownPaymentPercent') < n('minDownPaymentPercent') || n('defaultDownPaymentPercent') > n('maxDownPaymentPercent')) throw new Error('El enganche de inicio debe quedar entre el mínimo y el máximo.');
            if (!terms.includes(n('defaultTermMonths'))) throw new Error('El plazo de inicio debe estar entre los que ofreces.');
            cfg.financing = {
                ...cfg.financing, minDownPaymentPercent: n('minDownPaymentPercent'), maxDownPaymentPercent: n('maxDownPaymentPercent'), defaultDownPaymentPercent: n('defaultDownPaymentPercent'), annualInterestRate: n('annualInterestRate'),
                availableTerms: terms, defaultTermMonths: n('defaultTermMonths'), partnerBanks: d.partnerBanks, legalDisclaimer: d.legalDisclaimer, requirements: d.requirements.split('\n').map((x) => x.trim()).filter(Boolean)
            };
        },
        acceso(cfg, d) {
            if (d.pinEnabled && d.pin.length < 4) throw new Error('El PIN necesita al menos 4 dígitos.');
            cfg.security = { pinEnabled: d.pinEnabled, pin: d.pin };
            if (d.pinEnabled) P.setUnlocked(true);
        }
    };
    const save = (f) => {
        const err = f.querySelector('.form-error');
        err.textContent = '';
        const invalid = [...f.elements].find((el) => el.willValidate && !el.checkValidity());
        if (invalid) {
            err.textContent = `Revisa el dato de: ${invalid.labels?.[0]?.textContent.trim() || 'este campo'}.`;
            return invalid.focus();
        }
        try {
            const cfg = svc.getConfig();
            APPLY[f.dataset.set](cfg, P.values(f));
            P.dirtyForm = false;
            P.commit('Cambios guardados; ya se ven en tu página', () => P.saveConfig(cfg));
            P.applyLock();
        } catch (e) {
            err.textContent = e.message;
        }
    };

    // ---------- Sucursales ----------
    P.actions['branch-open'] = (el) => {
        const i = Number(el.dataset.i);
        const b = P.data.config.contact?.branches?.[i] || {};
        P.openDialog({
            title: i >= 0 ? b.name || b.shortName : 'Agregar sucursal', submit: i >= 0 ? 'Guardar cambios' : 'Agregar sucursal',
            body: `<div class="grid g2">${P.input('shortName', 'Nombre corto', b.shortName, 'required')}${P.input('name', 'Nombre completo', b.name, 'required')}${P.input('whatsapp', 'WhatsApp', b.whatsapp || P.data.config.info?.whatsapp, 'type="tel" required')}${P.input('phone', 'Teléfono', b.phone, 'type="tel"', { optional: true })}</div>
                ${P.input('address', 'Dirección', b.address, 'required')}${P.input('hours', 'Horario', b.hours, 'placeholder="Lun a Vie 9:00 a 18:00"', { optional: true })}${P.input('mapIframeSrc', 'Mapa insertado', b.mapIframeSrc, '', { optional: true, hint: 'En Google Maps: Compartir, Insertar un mapa, copiar el código.' })}`,
            onSubmit(f) {
                const d = P.values(f);
                const map = svc.extractIframeSrc(d.mapIframeSrc);
                if (map && !svc.normalizeLinkUrl(map)) throw new Error('El mapa insertado no es una dirección válida.');
                return Boolean(P.commit('Sucursal guardada', () => {
                    const cfg = svc.getConfig();
                    cfg.contact.branches ||= [];
                    const record = { ...b, id: b.id || `suc-${Date.now().toString(36)}`, ...d, whatsapp: svc.normalizeWaNumber(d.whatsapp), mapIframeSrc: map };
                    if (i >= 0) cfg.contact.branches[i] = record;
                    else cfg.contact.branches.push(record);
                    P.saveConfig(cfg);
                }));
            }
        });
    };
    P.actions['branch-del'] = (el) =>
        P.commit('Sucursal eliminada', () => {
            const cfg = svc.getConfig();
            cfg.contact.branches.splice(Number(el.dataset.i), 1);
            P.saveConfig(cfg);
        });

    // ---------- Respaldo ----------
    P.actions.backup = () => {
        P.download(`respaldo-${P.today()}.json`, svc.exportBackup(), 'application/json');
        P.toast('Respaldo descargado. Guárdalo en un lugar seguro: incluye datos de tus clientes.');
    };
    P.changes.restore = async (el) => {
        const file = el.files[0];
        el.value = '';
        if (!file) return;
        const text = await file.text();
        P.confirm('¿Cargar este respaldo?', 'Reemplaza todo lo que hay ahora en el panel por lo que tiene el archivo.', 'Cargar respaldo', () => P.commit('Respaldo cargado', () => svc.importBackup(text)));
    };
    P.actions['export-config'] = () => {
        P.download('config-v2.js', svc.exportAsJsFile(P.data.config), 'application/javascript;charset=utf-8');
        P.toast('Archivo descargado: reemplaza js/config-v2.js en tu sitio');
    };
    P.actions['reset-config'] = () =>
        P.confirm('¿Volver a la página original?', 'Se pierden los cambios de inventario, contacto, enlaces y horario hechos aquí. Tus clientes, citas y ventas se quedan.', 'Volver a la original', () =>
            P.commit('La página volvió a su versión original', () => void svc.resetConfig()));

    document.addEventListener('DOMContentLoaded', P.start);
})();
