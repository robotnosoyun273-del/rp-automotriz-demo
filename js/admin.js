/**
 * CRM del lote — núcleo del panel (window.Panel)
 * Marca, navegación, diálogos, avisos con «Deshacer», Inicio, Inventario, Ventas y Equipo.
 * Los otros módulos viven en admin-crm.js (Calendario y Prospectos) y admin-ajustes.js (Mi página).
 * La marca (logo, colores, tipografías) se lee de config-v2.js y no se edita aquí.
 */
window.Panel = (() => {
    const svc = window.DealerDataService;
    const P = { svc, pages: {}, actions: {}, changes: {}, inputs: {}, data: {}, state: { scope: '', page: 'inicio' } };

    // ==========================================
    // UTILIDADES
    // ==========================================
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const esc = (P.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]));
    const ico = (P.ico = (name) => `<span class="material-symbols-outlined" aria-hidden="true">${name}</span>`);
    const money = (P.money = (n) => svc.formatCurrencyMXN(n));
    P.moneyShort = (n) => {
        const v = Number(n) || 0;
        if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')} M`;
        return v >= 1e4 ? `$${Math.round(v / 1e3)} mil` : money(v);
    };
    P.plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    P.norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    P.byId = (list, id) => list.find((x) => x.id === id) || null;
    P.today = () => svc.getTodayDateStr();
    P.carTitle = (v) => `${v.make} ${v.model} ${v.year}`;
    const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);

    /** «Sábado 26 de diciembre»: en español los meses van en minúscula. */
    P.longDate = (dateStr, year = false) => {
        const text = svc.formatHumanDateEs(dateStr).replace(/ de ([A-Z])/, (_, c) => ` de ${c.toLowerCase()}`);
        return year ? text : text.replace(/ de \d{4}$/, '');
    };
    P.shortDate = (dateStr) => svc.formatHumanDateEs(dateStr, true).toLowerCase();
    P.time = (t) => svc.formatTime12h(t).replace(/^0/, '').replace('AM', 'a.m.').replace('PM', 'p.m.');
    P.dayName = (dateStr) => {
        const diff = P.dayDiff(P.today(), dateStr);
        if (diff === 0) return 'hoy';
        if (diff === 1) return 'mañana';
        if (diff === -1) return 'ayer';
        return P.shortDate(dateStr);
    };
    P.dayDiff = (from, to) => {
        const a = svc.parsePlainDate(from);
        const b = svc.parsePlainDate(to);
        return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
    };
    P.ago = (iso) => {
        const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
        if (mins < 2) return 'hace un momento';
        if (mins < 60) return `hace ${mins} min`;
        if (mins < 1440) return `hace ${Math.round(mins / 60)} h`;
        const d = Math.round(mins / 1440);
        return d === 1 ? 'hace 1 día' : `hace ${d} días`;
    };
    P.download = (filename, text, type) => {
        const url = URL.createObjectURL(new Blob([text], { type }));
        const a = Object.assign(document.createElement('a'), { href: url, download: filename });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    P.csv = (filename, headers, rows) => {
        // Un valor que empieza con = + - @ se ejecutaría como fórmula en Excel
        const cell = (v) => {
            const t = String(v ?? '');
            const safe = typeof v !== 'number' && /^[=+\-@\t]/.test(t) ? `'${t}` : t;
            return `"${safe.replace(/"/g, '""')}"`;
        };
        P.download(filename, '\ufeff' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    };

    // ==========================================
    // MARCA DEL LOTE (config-v2.js)
    // ==========================================
    const parseHex = (hex) => {
        const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return null;
        const full = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
        return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    };
    const luminance = (rgb) => {
        const [r, g, b] = rgb.map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => {
        const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
        return (x + 0.05) / (y + 0.05);
    };
    const WHITE = [255, 255, 255];
    const INK = [24, 24, 26];
    const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const inkOn = (P.inkOn = (hex) => {
        const rgb = parseHex(hex) || INK;
        return contrast(rgb, WHITE) >= 3.6 || contrast(rgb, WHITE) >= contrast(rgb, INK) ? '#ffffff' : '#18181a';
    });
    /** Oscurece el color de marca hasta que se lea como texto sobre blanco. */
    const readable = (hex) => {
        let rgb = parseHex(hex) || INK;
        for (let i = 0; i < 20 && contrast(rgb, WHITE) < 5; i++) rgb = rgb.map((v) => v * 0.9);
        return toHex(rgb);
    };

    const loadBrandFonts = (fonts) => {
        const loaded = [...document.querySelectorAll('link[href*="fonts.googleapis.com"]')].map((l) => decodeURIComponent(l.href).replace(/\+/g, ' '));
        [fonts.heading, fonts.body].forEach((stack) => {
            const family = String(stack || '').split(',')[0].replace(/['"]/g, '').trim();
            if (!family || /^(system-ui|sans-serif|serif|arial|helvetica)$/i.test(family)) return;
            if (loaded.some((href) => href.includes(`family=${family}:`) || href.includes(`family=${family}&`))) return;
            loaded.push(`family=${family}:`);
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@400;500;600;700;800&display=swap`;
            document.head.append(link);
        });
    };

    const logoHTML = () => {
        const info = P.data.config.info || {};
        const src = info.logoWhite || info.logo;
        if (src) return `<img src="${esc(src)}" alt="${esc(info.name)}">`;
        const svg = info.logoSvgLight || info.logoSvg; // lo escribe la agencia en config-v2.js
        if (svg && svg.trim().startsWith('<svg')) return svg;
        return `<strong class="logo-text">${esc(info.name || 'Mi lote')}</strong>`;
    };

    const applyBrand = () => {
        const base = svc.getDefaultConfig();
        const c = base.theme?.colors || {};
        const f = base.theme?.fonts || {};
        const root = document.documentElement.style;
        const brand = parseHex(c.primary) ? c.primary : '#18181a';
        const side = parseHex(c.dark) ? c.dark : '#18181a';
        root.setProperty('--brand', brand);
        root.setProperty('--brand-hover', parseHex(c.primaryHover) ? c.primaryHover : readable(brand));
        root.setProperty('--on-brand', inkOn(brand));
        root.setProperty('--brand-ink', readable(brand));
        root.setProperty('--side', side);
        root.setProperty('--on-side', inkOn(side));
        root.setProperty('--side-accent', contrast(parseHex(brand) || INK, parseHex(side) || INK) >= 1.6 ? brand : '#ffffff');
        if (f.heading) root.setProperty('--font-head', f.heading);
        if (f.body) root.setProperty('--font-body', f.body);
        loadBrandFonts(f);

        const info = base.info || {};
        document.title = `Panel de ${info.name || 'tu lote'}`;
        document.querySelectorAll('[data-logo]').forEach((el) => {
            el.innerHTML = logoHTML();
        });
        const icon = info.logoIcon || info.logo;
        if (icon && !document.querySelector('link[rel="icon"]')) {
            document.head.append(Object.assign(document.createElement('link'), { rel: 'icon', href: icon }));
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = side;
    };

    // ==========================================
    // DATOS, GUARDADO Y DESHACER
    // ==========================================
    P.reload = () => {
        P.data = { config: svc.getConfig(), crm: svc.getCrm(), apts: svc.getAppointments() };
        const { scope } = P.state;
        if (scope && scope !== 'none' && !P.byId(P.data.crm.sellers, scope)) P.state.scope = '';
    };
    P.refresh = () => {
        P.reload();
        P.render();
    };
    P.saveConfig = (config) => {
        if (!svc.saveConfig(config)) {
            throw new Error('No se guardó: el navegador se quedó sin espacio. Quita algunas fotos subidas e intenta de nuevo.');
        }
    };
    /** Ejecuta un cambio; si falla no deja nada a medias, y si funciona ofrece deshacerlo. */
    P.commit = (message, fn) => {
        const snap = svc.takeSnapshot();
        try {
            const result = fn();
            P.refresh();
            P.toast(message, {
                undo: () => {
                    svc.restoreSnapshot(snap);
                    P.refresh();
                    P.toast('Cambio deshecho');
                }
            });
            return result ?? true;
        } catch (err) {
            svc.restoreSnapshot(snap);
            P.refresh();
            P.toast(err.message || 'No se pudo guardar el cambio.', { error: true });
            return null;
        }
    };

    let toastTimer = null;
    P.toast = (message, opts = {}) => {
        const el = document.getElementById('toast');
        el.className = `toast${opts.error ? ' is-error' : ''}`;
        el.innerHTML = `${ico(opts.error ? 'error' : 'check_circle')}<span>${esc(message)}</span>`;
        if (opts.undo) {
            const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Deshacer' });
            btn.addEventListener('click', opts.undo);
            el.append(btn);
        }
        // Se vuelve a abrir para quedar encima de cualquier diálogo
        if (el.showPopover) {
            if (el.matches(':popover-open')) el.hidePopover();
            el.showPopover();
        } else el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => (el.hidePopover ? el.hidePopover() : (el.hidden = true)), opts.undo || opts.error ? 7000 : 3200);
    };

    // ==========================================
    // DIÁLOGOS
    // ==========================================
    const closeOnBackdrop = (dlg) => {
        let downOutside = false;
        const outside = (e) => {
            const r = dlg.getBoundingClientRect();
            return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
        };
        dlg.addEventListener('pointerdown', (e) => (downOutside = outside(e)));
        dlg.addEventListener('click', (e) => {
            if (downOutside && outside(e)) P.closeDialog(dlg);
        });
        dlg.addEventListener('cancel', (e) => {
            if (e.target !== dlg) return;
            e.preventDefault();
            P.closeDialog(dlg);
        });
    };

    /** Diálogo con formulario. onSubmit(form) puede lanzar un Error para mostrarlo sin cerrar. */
    P.openDialog = ({ title, body, submit = 'Guardar', onSubmit, extra = '', size = '', onOpen }) => {
        const dlg = document.createElement('dialog');
        dlg.className = `dlg ${size}`;
        dlg.setAttribute('aria-labelledby', 'dlg-title');
        dlg.innerHTML = `
            <form novalidate>
                <header class="dlg-head">
                    <h2 id="dlg-title" tabindex="-1" autofocus>${esc(title)}</h2>
                    <button type="button" class="icon-btn" data-act="dialog-close" aria-label="Cerrar">${ico('close')}</button>
                </header>
                <div class="dlg-body">${body}</div>
                <p class="form-error" role="alert"></p>
                <footer class="dlg-foot">
                    <div class="dlg-extra">${extra}</div>
                    <button type="button" class="btn" data-act="dialog-close">Cancelar</button>
                    <button type="submit" class="btn btn-main">${esc(submit)}</button>
                </footer>
            </form>`;
        document.body.append(dlg);
        const form = dlg.querySelector('form');
        dlg.isDirty = false;
        form.addEventListener('input', () => (dlg.isDirty = true));
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const errEl = dlg.querySelector('.form-error');
            errEl.textContent = '';
            const invalid = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
            if (invalid) {
                const label = invalid.labels?.[0]?.textContent.trim();
                errEl.textContent = invalid.validity.valueMissing ? `Falta llenar: ${label}.` : `Revisa el dato de: ${label}.`;
                invalid.focus();
                return;
            }
            try {
                if (onSubmit(form) !== false) dlg.close();
            } catch (err) {
                errEl.textContent = err.message || 'No se pudo guardar.';
            }
        });
        closeOnBackdrop(dlg);
        dlg.addEventListener('close', () => dlg.remove());
        dlg.showModal();
        onOpen?.(form, dlg);
        dlg.isDirty = false;
        return dlg;
    };
    P.closeDialog = (dlg) => {
        if (!dlg?.isDirty) return dlg?.close();
        P.confirm('¿Cerrar sin guardar?', 'Se perderá lo que escribiste.', 'Cerrar sin guardar', () => dlg.close());
    };
    P.confirm = (title, message, accept, onAccept) =>
        P.openDialog({ title, body: `<p>${esc(message)}</p>`, submit: accept, size: 'dlg-small', onSubmit: () => void onAccept() });

    P.actions['dialog-close'] = (el) => P.closeDialog(el.closest('dialog'));

    P.field = (name, label, control, opts = {}) => `
        <div class="field ${opts.cls || ''}">
            <label for="f-${name}">${esc(label)}${opts.optional ? ' <small>opcional</small>' : ''}</label>
            ${control}
            ${opts.hint ? `<p class="hint">${opts.hint}</p>` : ''}
        </div>`;
    P.input = (name, label, value = '', attrs = '', opts = {}) =>
        P.field(name, label, `<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}>`, opts);
    P.area = (name, label, value = '', attrs = 'rows="2"', opts = {}) =>
        P.field(name, label, `<textarea id="f-${name}" name="${name}" ${attrs}>${esc(value)}</textarea>`, opts);
    P.options = (list, value) =>
        list.map((o) => {
            const [v, l] = Array.isArray(o) ? o : [o, o];
            return `<option value="${esc(v)}"${String(v) === String(value ?? '') ? ' selected' : ''}>${esc(l)}</option>`;
        }).join('');
    P.select = (name, label, list, value, opts = {}) =>
        P.field(name, label, `<select id="f-${name}" name="${name}">${P.options(list, value)}</select>`, opts);
    P.values = (form) => {
        const out = {};
        [...form.elements].forEach((el) => {
            if (!el.name) return;
            out[el.name] = el.type === 'checkbox' ? el.checked : typeof el.value === 'string' ? el.value.trim() : el.value;
        });
        return out;
    };
    P.sellerOptions = (value, emptyLabel = 'Sin asignar') => {
        const list = P.data.crm.sellers.filter((s) => s.active !== false || s.id === value);
        return [['', emptyLabel], ...list.map((s) => [s.id, s.name])];
    };
    P.carOptions = (value, title) => {
        const list = P.data.config.inventory.filter((v) => v.status !== 'sold' || v.id === value);
        const opts = [['', 'Sin auto definido'], ...list.map((v) => [v.id, `${P.carTitle(v)}, ${money(v.price)}`])];
        if (value && !list.some((v) => v.id === value)) opts.push([value, title || 'Auto fuera del inventario']);
        return opts;
    };

    // ==========================================
    // VENDEDORES: COLOR, AVATAR Y FILTRO GLOBAL
    // ==========================================
    // Orden validado para daltonismo; del noveno en adelante se usa gris y manda la inicial.
    const SELLER_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
    P.SELLER_COLORS = SELLER_COLORS;
    P.sellerColor = (seller) => SELLER_COLORS[seller?.colorSlot] || '#77777d';
    P.initials = (name) => {
        const words = String(name || '?').trim().split(/\s+/);
        return ((words[0]?.[0] || '?') + (words[1]?.[0] || '')).toUpperCase();
    };
    P.avatar = (seller, cls = '') => {
        if (!seller) return `<span class="avatar is-empty ${cls}" title="Sin asignar">${ico('person_off')}</span>`;
        const color = P.sellerColor(seller);
        return `<span class="avatar ${cls}" style="background:${color};color:${inkOn(color)}" title="${esc(seller.name)}">${esc(P.initials(seller.name))}</span>`;
    };
    P.seller = (id) => P.byId(P.data.crm.sellers, id);
    P.inScope = (sellerId) => {
        const { scope } = P.state;
        if (!scope) return true;
        if (scope === 'none') return !P.seller(sellerId);
        return sellerId === scope;
    };
    /** Filtro «Todo el lote / cada vendedor», el mismo en Inicio, Calendario, Prospectos y Ventas. */
    P.scopeBar = (counts = null) => {
        const { sellers } = P.data.crm;
        if (!sellers.length) return '';
        const chip = (id, label, avatar, count) => `
            <button type="button" class="scope-chip" data-act="scope" data-id="${esc(id)}" aria-pressed="${P.state.scope === id}">
                ${avatar}<span>${esc(label)}</span>${counts ? `<b>${count || 0}</b>` : ''}
            </button>`;
        const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
        return `<div class="scope-bar" role="group" aria-label="Ver la información de">
            ${chip('', 'Todo el lote', ico('groups'), total)}
            ${sellers.filter((s) => s.active !== false).map((s) => chip(s.id, s.name, P.avatar(s, 'sm'), counts?.[s.id])).join('')}
            ${chip('none', 'Sin asignar', ico('person_off'), counts?.none)}
        </div>`;
    };
    P.countBySeller = (records) =>
        records.reduce((acc, r) => {
            const key = P.seller(r.sellerId) ? r.sellerId : 'none';
            acc[key] = (acc[key] || 0) + 1;
            return acc;
        }, {});
    P.actions.scope = (el) => {
        P.state.scope = el.dataset.id;
        P.pages[P.state.page].onScope?.();
        P.render();
    };

    P.STATUS = {
        pending: ['Por confirmar', 'schedule'],
        confirmed: ['Confirmada', 'check_circle'],
        completed: ['Asistió', 'done_all'],
        noshow: ['No llegó', 'person_cancel'],
        cancelled: ['Cancelada', 'cancel']
    };
    P.statusTag = (status) => {
        const [label, icon] = P.STATUS[status] || P.STATUS.pending;
        return `<span class="tag st-${esc(status)}">${ico(icon)}${label}</span>`;
    };
    P.waLink = (href, label, act = '', cls = 'btn btn-sm btn-wa') =>
        `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" ${act}>${ico('chat')}<span>${esc(label)}</span></a>`;
    P.empty = (icon, title, text, action = '') =>
        `<div class="empty">${ico(icon)}<strong>${esc(title)}</strong><p>${esc(text)}</p>${action}</div>`;

    // ==========================================
    // NAVEGACIÓN
    // ==========================================
    const NAV = [
        ['inicio', 'Inicio', 'space_dashboard'],
        ['calendario', 'Calendario', 'calendar_month'],
        ['prospectos', 'Prospectos', 'group'],
        ['inventario', 'Inventario', 'directions_car'],
        ['ventas', 'Ventas', 'sell'],
        ['equipo', 'Equipo', 'badge'],
        ['pagina', 'Mi página', 'web']
    ];
    const navBadge = (id) => {
        if (id === 'calendario') return P.data.apts.filter((a) => a.status === 'pending' && a.date >= P.today()).length;
        if (id === 'prospectos') return P.data.crm.leads.filter((l) => l.stage === 'nuevo').length;
        return 0;
    };
    const badgeTitle = { calendario: 'citas por confirmar', prospectos: 'prospectos nuevos' };
    const renderNav = () => {
        const item = ([id, label, icon]) => {
            const n = navBadge(id);
            return `<a href="#${id}" class="nav-item"${P.state.page === id ? ' aria-current="page"' : ''}>
                ${ico(icon)}<span>${label}</span>${n ? `<b title="${n} ${badgeTitle[id]}">${n}</b>` : ''}</a>`;
        };
        document.getElementById('side-nav').innerHTML = NAV.map(item).join('');
        const more = NAV.slice(4).some(([id]) => id === P.state.page);
        document.getElementById('tab-bar').innerHTML =
            NAV.slice(0, 4).map(item).join('') +
            `<button type="button" class="nav-item" data-act="more-menu"${more ? ' aria-current="page"' : ''}>${ico('menu')}<span>Más</span></button>`;
    };
    P.actions['more-menu'] = () => {
        const dlg = P.openDialog({
            title: 'Más opciones',
            size: 'dlg-small',
            body: `<nav class="more-nav">${NAV.slice(4).map(([id, l, i]) => `<a href="#${id}">${ico(i)}${l}</a>`).join('')}
                <a href="index.html" target="_blank" rel="noopener">${ico('open_in_new')}Ver mi página</a></nav>`,
            onSubmit: () => {}
        });
        dlg.querySelector('.dlg-foot').remove();
        dlg.addEventListener('click', (e) => e.target.closest('a') && dlg.close());
    };

    const readRoute = () => {
        const [page, param] = decodeURIComponent(window.location.hash.replace(/^#/, '')).split('/');
        return { page: P.pages[page] ? page : 'inicio', param: param || '' };
    };
    P.go = (page, param = '') => {
        const next = `#${page}${param ? `/${encodeURIComponent(param)}` : ''}`;
        if (window.location.hash === next) onRoute();
        else window.location.hash = next;
    };
    const onRoute = () => {
        const { page, param } = readRoute();
        const enter = () => {
            const changed = page !== P.state.page;
            // Al navegar (o usar «Atrás» en el celular) no queda nada abierto encima
            document.querySelectorAll('dialog[open]').forEach((d) => !d.isDirty && d.close());
            P.state.page = page;
            P.state.param = param;
            P.dirtyForm = false;
            P.render();
            if (changed) window.scrollTo(0, 0);
            P.pages[page].onRoute?.(param);
        };
        if (P.dirtyForm && (page !== P.state.page || param !== P.state.param)) {
            const back = `#${P.state.page}${P.state.param ? `/${P.state.param}` : ''}`;
            window.history.replaceState(null, '', back);
            P.confirm('Tienes cambios sin guardar', 'Si sales de esta sección se perderán.', 'Salir sin guardar', () => {
                P.dirtyForm = false;
                P.go(page, param);
            });
            return;
        }
        enter();
    };

    P.render = () => {
        const view = document.getElementById('view');
        const page = P.pages[P.state.page];
        const scrolls = [...view.querySelectorAll('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollLeft, el.scrollTop]);
        const focusId = view.contains(document.activeElement) ? document.activeElement.id : '';
        renderNav();
        view.innerHTML = demoBanner() + page.render();
        view.dataset.page = P.state.page;
        scrolls.forEach(([key, left, top]) => {
            const el = view.querySelector(`[data-scroll="${key}"]`);
            if (el) Object.assign(el, { scrollLeft: left, scrollTop: top });
        });
        if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
        page.after?.(view);
    };
    /** Redibuja solo una parte, para no perder el cursor al escribir en un buscador. */
    P.renderPart = (id, html) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = html;
    };
    P.head = (title, sub, actions = '') => `
        <header class="page-head">
            <div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
            <div class="page-actions">${actions}</div>
        </header>`;

    const demoBanner = () =>
        svc.hasDemoData()
            ? `<div class="demo-note">${ico('info')}
                <p>Los vendedores, clientes, citas y ventas son <strong>de ejemplo</strong>.<span class="wide"> Tu inventario y tus datos de contacto sí son los tuyos.</span></p>
                <button type="button" class="btn btn-sm" data-act="demo-clear">Quitar ejemplos</button></div>`
            : '';
    P.actions['demo-clear'] = () =>
        P.confirm('¿Quitar los datos de ejemplo?', 'Se borran vendedores, clientes, citas y ventas de ejemplo. Lo que tú hayas agregado se queda.', 'Quitar ejemplos', () =>
            P.commit('Listo, el panel quedó con tus datos', () => svc.clearDemoData()));

    // Menú «Nuevo»
    P.actions.nuevo = () => {
        const dlg = P.openDialog({
            title: '¿Qué quieres agregar?',
            size: 'dlg-small',
            body: `<div class="new-grid">
                <button type="button" data-new="lead">${ico('person_add')}<strong>Prospecto</strong><span>Alguien preguntó por un auto</span></button>
                <button type="button" data-new="apt">${ico('event')}<strong>Cita</strong><span>Prueba de manejo, visita o entrega</span></button>
                <button type="button" data-new="car">${ico('directions_car')}<strong>Auto</strong><span>Publicar una unidad en tu página</span></button>
                <button type="button" data-new="sale">${ico('sell')}<strong>Venta</strong><span>Registrar un auto vendido</span></button>
            </div>`,
            onSubmit: () => {}
        });
        dlg.querySelector('.dlg-foot').remove();
        dlg.addEventListener('click', (e) => {
            const kind = e.target.closest('[data-new]')?.dataset.new;
            if (!kind) return;
            dlg.close();
            ({ lead: () => P.openLeadForm(), apt: () => P.openAppointment(), car: () => P.openCar(), sale: () => P.openSale() })[kind]();
        });
    };

    // Buscador general
    const searchAll = (q) => {
        const words = P.norm(q).split(/\s+/).filter(Boolean);
        const hit = (...parts) => words.every((w) => P.norm(parts.join(' ')).includes(w));
        const rows = [];
        const stage = (id) => svc.LEAD_STAGES.find((s) => s.id === id)?.label || '';
        P.data.crm.leads.filter((l) => hit(l.name, l.phone, l.phone.replace(/\D/g, ''), l.vehicleTitle, l.tradeIn?.makeModel)).slice(0, 5)
            .forEach((l) => rows.push(['find-lead', l.id, 'person', l.name, `${stage(l.stage)}${l.vehicleTitle ? `, ${l.vehicleTitle}` : ''}`]));
        P.data.config.inventory.filter((v) => hit(v.make, v.model, v.version, v.year, v.colorExterior)).slice(0, 5)
            .forEach((v) => rows.push(['find-car', v.id, 'directions_car', P.carTitle(v), money(v.price)]));
        P.data.apts.filter((a) => a.date >= P.today() && hit(a.clientName, a.vehicleTitle, a.clientPhone)).slice(0, 4)
            .forEach((a) => rows.push(['find-apt', a.id, 'event', `Cita con ${a.clientName}`, `${P.dayName(a.date)}, ${P.time(a.time)}`]));
        return rows;
    };
    P.inputs['global-search'] = (el) => {
        const box = document.getElementById('search-results');
        const q = el.value.trim();
        box.hidden = !q;
        if (!q) return;
        const rows = searchAll(q);
        box.innerHTML = rows.length
            ? rows.map(([act, id, icon, title, sub]) => `<button type="button" data-act="${act}" data-id="${esc(id)}">${ico(icon)}<span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span></button>`).join('')
            : '<p>No hay clientes, autos ni citas con ese texto.</p>';
    };
    const closeSearch = () => {
        document.getElementById('global-search').value = '';
        document.getElementById('search-results').hidden = true;
    };
    P.actions['find-lead'] = (el) => (closeSearch(), P.openLead(el.dataset.id));
    P.actions['find-car'] = (el) => (closeSearch(), P.openCar(el.dataset.id));
    P.actions['find-apt'] = (el) => (closeSearch(), P.openAppointment({ id: el.dataset.id }));

    // ==========================================
    // PÁGINA: INICIO
    // ==========================================
    P.businessDay = (dateStr) => {
        const sched = P.data.config.schedule || {};
        const rule = sched.days?.[svc.getDayOfWeek(dateStr)];
        const open = Boolean(rule?.enabled) && !(sched.blockedDates || []).includes(dateStr);
        return { open, start: svc.timeToMinutes(rule?.start) ?? 540, end: svc.timeToMinutes(rule?.end) ?? 1080 };
    };
    P.slotMins = () => Math.max(15, Number(P.data.config.schedule?.slotDurationMinutes) || 60);
    P.nowMins = () => new Date().getHours() * 60 + new Date().getMinutes();
    P.visibleApts = () => P.data.apts.filter((a) => svc.isActiveApt(a));

    const lanesHTML = (date) => {
        const biz = P.businessDay(date);
        const dur = P.slotMins();
        const apts = P.visibleApts().filter((a) => a.date === date && P.inScope(a.sellerId));
        const mins = apts.map((a) => svc.timeToMinutes(a.time));
        const start = Math.floor(Math.min(biz.start, ...mins) / 60) * 60;
        const end = Math.ceil(Math.max(biz.end, ...mins.map((m) => m + dur)) / 60) * 60;
        const pct = (m) => ((m - start) / (end - start)) * 100;
        const hours = [];
        for (let h = start; h < end; h += 60) hours.push(h);
        const sellers = P.data.crm.sellers.filter((s) => s.active !== false && P.inScope(s.id));
        const orphan = apts.filter((a) => !P.seller(a.sellerId));
        const lanes = [...sellers.map((s) => [s, apts.filter((a) => a.sellerId === s.id)]), ...(orphan.length ? [[null, orphan]] : [])];
        if (!lanes.length) return P.empty('event_available', 'Sin citas', 'Aquí aparecen las citas del día por vendedor.');

        const now = P.nowMins();
        const nowLine = date === P.today() && now > start && now < end ? `<i class="lane-now" style="left:${pct(now)}%"></i>` : '';
        const label = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}${m < 720 ? ' a.m.' : ' p.m.'}`;
        return `
            <div class="lanes" style="--cols:${hours.length}">
                <div class="lane lane-hours"><span></span><div>${hours.map((h) => `<small>${label(h)}</small>`).join('')}</div></div>
                ${lanes.map(([s, list]) => `
                    <div class="lane">
                        <button type="button" class="lane-who" data-act="lane-open" data-id="${s ? esc(s.id) : 'none'}">
                            ${P.avatar(s)}<span><strong>${esc(s?.name || 'Sin asignar')}</strong><small>${s && s.days?.[svc.getDayOfWeek(date)] === false ? 'No trabaja' : P.plural(list.length, 'cita', 'citas')}</small></span>
                        </button>
                        <div class="lane-track">
                            ${P.data.crm.blocks.filter((b) => b.date === date && s && (!b.sellerId || b.sellerId === s.id)).map((b) => {
                                const from = b.allDay ? start : svc.timeToMinutes(b.start);
                                const to = b.allDay ? end : svc.timeToMinutes(b.end);
                                return `<span class="lane-block" style="left:${pct(Math.max(start, from))}%;width:${pct(Math.min(end, to)) - pct(Math.max(start, from))}%" title="${esc(b.reason || 'Bloqueado')}"></span>`;
                            }).join('')}
                            ${list.map((a) => {
                                const m = svc.timeToMinutes(a.time);
                                return `<button type="button" class="ev st-${esc(a.status)}" data-act="apt-open" data-id="${esc(a.id)}" style="left:${pct(m)}%;width:calc(${pct(m + dur) - pct(m)}% - 4px);--c:${s ? P.sellerColor(s) : '#77777d'}">
                                    <strong>${esc(a.clientName)}</strong><small>${esc(a.vehicleTitle)}</small></button>`;
                            }).join('')}
                            ${nowLine}
                        </div>
                    </div>`).join('')}
            </div>`;
    };
    P.actions['lane-open'] = (el) => {
        P.state.scope = el.dataset.id;
        P.state.cal.view = 'semana';
        P.go('calendario');
    };

    /** Lo que alguien tiene que resolver hoy, de lo más urgente a lo menos. */
    P.pendingItems = () => {
        const today = P.today();
        const now = P.nowMins();
        const { leads } = P.data.crm;
        const items = [];
        const open = leads.filter((l) => !svc.CLOSED_STAGES.includes(l.stage) && P.inScope(l.sellerId));

        P.visibleApts().filter((a) => P.inScope(a.sellerId) && ['pending', 'confirmed'].includes(a.status) && (a.date < today || (a.date === today && svc.timeToMinutes(a.time) + P.slotMins() < now)))
            .forEach((a) => items.push({
                rank: 1, icon: 'help', title: `¿Llegó ${a.clientName} a su cita?`, sub: `${P.dayName(a.date)}, ${P.time(a.time)}, ${a.vehicleTitle}`, act: 'apt-open', id: a.id,
                buttons: `<button type="button" class="btn btn-sm" data-act="apt-status" data-id="${esc(a.id)}" data-status="completed">Sí llegó</button><button type="button" class="btn btn-sm" data-act="apt-status" data-id="${esc(a.id)}" data-status="noshow">No llegó</button>`
            }));
        open.filter((l) => l.nextAction?.date && l.nextAction.date <= today).forEach((l) => items.push({
            rank: l.nextAction.date < today ? 2 : 4, icon: 'notifications_active', late: l.nextAction.date < today,
            title: l.nextAction.text, sub: `${l.name}, ${l.nextAction.date < today ? `era para ${P.dayName(l.nextAction.date)}` : 'para hoy'}`, act: 'lead-open', id: l.id,
            buttons: `<button type="button" class="btn btn-sm" data-act="lead-done" data-id="${esc(l.id)}">Hecho</button>`
        }));
        open.filter((l) => l.stage === 'nuevo' && !l.nextAction).forEach((l) => items.push({
            rank: 3, icon: l.interest === 'venta' ? 'currency_exchange' : 'person_add',
            title: `${l.name} espera respuesta`, sub: `${l.interest === 'venta' ? `Quiere vender: ${l.tradeIn?.makeModel || 'su auto'}` : l.vehicleTitle || 'Sin auto definido'}. Escribió ${P.ago(l.createdAt)}`, act: 'lead-open', id: l.id,
            buttons: `${P.seller(l.sellerId) ? '' : assignSelect(l)}${l.phone ? P.waLink(P.leadWa(l, 'contacto'), 'Escribir', `data-act="lead-wa" data-id="${esc(l.id)}" data-tpl="contacto"`) : ''}`
        }));
        P.visibleApts().filter((a) => P.inScope(a.sellerId) && a.status === 'pending' && a.date >= today && P.dayDiff(today, a.date) <= 2 && !(a.date === today && svc.timeToMinutes(a.time) + P.slotMins() < now))
            .forEach((a) => items.push({
                rank: 5, icon: 'event_upcoming', title: `Confirmar la cita de ${a.clientName}`, sub: `${P.dayName(a.date)}, ${P.time(a.time)}, ${P.seller(a.sellerId)?.name || 'sin vendedor'}`, act: 'apt-open', id: a.id,
                buttons: P.waLink(svc.buildClientWhatsAppUrl(a, 'confirm', P.data.config), 'Confirmar', `data-act="apt-wa" data-id="${esc(a.id)}"`)
            }));
        return items.sort((a, b) => a.rank - b.rank);
    };
    const assignSelect = (l) => `<select class="mini-select" data-change="lead-assign" data-id="${esc(l.id)}" aria-label="Asignar vendedor a ${esc(l.name)}">${P.options(P.sellerOptions('', 'Asignar a…'), '')}</select>`;

    P.monthKey = (dateStr) => String(dateStr).slice(0, 7);
    P.monthName = (key) => svc.MONTHS_ES_LONG[Number(key.slice(5, 7)) - 1].toLowerCase();
    P.shiftMonth = (key, n) => {
        const ym = svc.addMonthsToYearMonth(Number(key.slice(0, 4)), Number(key.slice(5, 7)), n);
        return `${ym.year}-${String(ym.month).padStart(2, '0')}`;
    };
    P.salesOf = (key) => P.data.crm.sales.filter((s) => P.monthKey(s.date) === key && P.inScope(s.sellerId));
    const sum = (P.sum = (list, fn) => list.reduce((a, x) => a + (Number(fn(x)) || 0), 0));

    const funnelHTML = () => {
        const stages = svc.LEAD_STAGES.filter((s) => !svc.CLOSED_STAGES.includes(s.id));
        const leads = P.data.crm.leads.filter((l) => P.inScope(l.sellerId));
        const counts = stages.map((s) => leads.filter((l) => l.stage === s.id).length);
        const max = Math.max(1, ...counts);
        return `<div class="bars">${stages.map((s, i) => `
            <a href="#prospectos" class="bar-row" title="${esc(s.label)}: ${P.plural(counts[i], 'prospecto', 'prospectos')}">
                <span>${esc(s.label)}</span><i><b style="width:${(counts[i] / max) * 100}%"></b></i><strong>${counts[i]}</strong></a>`).join('')}</div>`;
    };

    let showAllPending = false;
    P.actions['pending-all'] = () => ((showAllPending = !showAllPending), P.render());

    P.pages.inicio = {
        render() {
            const today = P.today();
            const cfg = P.data.config;
            // Si hoy no se abre o ya se cerró, se muestra el siguiente día hábil
            let day = P.businessDay(today).open && P.nowMins() < P.businessDay(today).end ? today : svc.addDaysToDateStr(today, 1);
            for (let i = 0; i < 14 && !P.businessDay(day).open; i++) day = svc.addDaysToDateStr(day, 1);
            const dayApts = P.visibleApts().filter((a) => a.date === day && P.inScope(a.sellerId));
            const items = P.pendingItems();
            const shown = showAllPending ? items : items.slice(0, 6);
            const month = P.monthKey(today);
            const sales = P.salesOf(month);
            const prev = P.salesOf(P.shiftMonth(month, -1));
            const inStock = cfg.inventory.filter((v) => v.status !== 'sold');
            const activeLeads = P.data.crm.leads.filter((l) => !svc.CLOSED_STAGES.includes(l.stage) && P.inScope(l.sellerId));
            const act = P.data.crm.activity.filter((a) => !P.state.scope || P.inScope(a.sellerId || P.byId(P.data.crm.leads, a.leadId)?.sellerId)).slice(0, 7);
            const title = P.longDate(today);
            const dayText = P.dayDiff(today, day) < 2 ? P.dayName(day) : `el ${lower(P.longDate(day))}`;
            const unconfirmed = dayApts.filter((a) => a.status === 'pending').length;

            return `
            ${P.head(title, `${items.length ? P.plural(items.length, 'pendiente', 'pendientes') : 'Sin pendientes'} y ${P.plural(dayApts.length, 'cita', 'citas')} para ${dayText}${unconfirmed ? `, ${unconfirmed} por confirmar` : ''}.`)}
            ${P.scopeBar()}
            <section class="panel lanes-panel">
                <header class="panel-head"><h2>Agenda ${/^el /.test(dayText) ? `d${dayText}` : `de ${dayText}`}</h2><a class="link" href="#calendario">Abrir calendario</a></header>
                <div class="scroll-x" data-scroll="lanes">${lanesHTML(day)}</div>
            </section>
            <div class="figures">
                <a href="#prospectos"><span>Prospectos activos</span><strong>${activeLeads.length}</strong><small>${P.plural(activeLeads.filter((l) => l.stage === 'nuevo').length, 'nuevo', 'nuevos')}</small></a>
                <a href="#ventas"><span>Ventas de ${P.monthName(month)}</span><strong>${sales.length}</strong><small>${prev.length} el mes pasado</small></a>
                <a href="#ventas"><span>Monto vendido</span><strong>${P.moneyShort(sum(sales, (s) => s.price))}</strong><small>${P.moneyShort(sum(prev, (s) => s.price))} el mes pasado</small></a>
                <a href="#inventario"><span>Autos en piso</span><strong>${inStock.length}</strong><small>${P.moneyShort(sum(inStock, (v) => v.price))} en inventario</small></a>
            </div>
            <div class="cols">
                <section class="panel">
                    <header class="panel-head"><h2>Por atender</h2>${items.length > 6 ? `<button type="button" class="link" data-act="pending-all">${showAllPending ? 'Ver menos' : `Ver los ${items.length}`}</button>` : ''}</header>
                    ${shown.length ? `<ul class="todo">${shown.map((it) => `
                        <li class="${it.late ? 'is-late' : ''}">${ico(it.icon)}
                            <button type="button" class="todo-main" data-act="${it.act}" data-id="${esc(it.id)}"><strong>${esc(it.title)}</strong><small>${esc(it.sub)}</small></button>
                            <div class="todo-btns">${it.buttons}</div></li>`).join('')}</ul>`
                        : P.empty('task_alt', 'Todo al día', 'No hay prospectos sin respuesta, seguimientos vencidos ni citas por confirmar.')}
                </section>
                <div class="stack">
                    <section class="panel"><header class="panel-head"><h2>Prospectos por etapa</h2></header>${funnelHTML()}</section>
                    <section class="panel"><header class="panel-head"><h2>Últimos movimientos</h2></header>
                        ${act.length ? `<ul class="feed">${act.map((a) => `<li><span>${esc(a.text)}</span><small>${P.ago(a.at)}</small></li>`).join('')}</ul>` : '<p class="muted">Aquí se anota lo que hace tu equipo.</p>'}
                    </section>
                </div>
            </div>`;
        },
        after(view) {
            // En celular la agenda del día abre en la hora actual
            const box = view.querySelector('[data-scroll="lanes"]');
            const now = box?.querySelector('.lane-now');
            if (now && !box.scrollLeft && box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, now.offsetLeft - 60);
        }
    };

    // ==========================================
    // PÁGINA: INVENTARIO
    // ==========================================
    const CAR_STATUS = [['available', 'Disponible'], ['reserved', 'Apartado'], ['sold', 'Vendido']];
    const inv = { q: '', status: 'all', sort: 'orden' };
    P.state.inv = inv;

    P.setCarStatus = (vehicleId, status) => {
        const cfg = svc.getConfig();
        const car = P.byId(cfg.inventory, vehicleId);
        if (!car || car.status === status) return false;
        car.status = status;
        P.saveConfig(cfg);
        return true;
    };

    const carRows = () => {
        const { config, crm, apts } = P.data;
        const words = P.norm(inv.q).split(/\s+/).filter(Boolean);
        const list = config.inventory.filter((v) => (inv.status === 'all' || v.status === inv.status) && words.every((w) => P.norm(`${v.make} ${v.model} ${v.version} ${v.year} ${v.bodyType} ${v.colorExterior}`).includes(w)));
        const interest = (id) => crm.leads.filter((l) => l.vehicleId === id && !svc.CLOSED_STAGES.includes(l.stage)).length;
        if (inv.sort === 'precio') list.sort((a, b) => b.price - a.price);
        if (inv.sort === 'interes') list.sort((a, b) => interest(b.id) - interest(a.id));
        if (inv.sort === 'anio') list.sort((a, b) => b.year - a.year);
        if (!list.length) {
            return config.inventory.length
                ? P.empty('search_off', 'Ningún auto coincide', 'Prueba con otra marca o quita el filtro de estatus.')
                : P.empty('directions_car', 'Todavía no hay autos', 'Agrega el primero y aparecerá en tu página.', '<button type="button" class="btn btn-main" data-act="car-new">Agregar auto</button>');
        }
        return `<ul class="cars">${list.map((v) => {
            const next = apts.filter((a) => a.vehicleId === v.id && svc.isActiveApt(a) && a.date >= P.today());
            const n = interest(v.id);
            const priv = crm.vehiclePrivate[v.id] || {};
            const days = v.addedAt ? P.dayDiff(v.addedAt, P.today()) : null;
            return `<li class="car is-${esc(v.status)}">
                <button type="button" class="car-photo" data-act="car-open" data-id="${esc(v.id)}" aria-label="Editar ${esc(P.carTitle(v))}"><img src="${esc(v.image)}" alt="" loading="lazy"></button>
                <div class="car-main"><button type="button" class="car-name" data-act="car-open" data-id="${esc(v.id)}">${esc(P.carTitle(v))}</button>
                    <p>${esc([v.version, svc.formatMileageKm(v.mileage), v.transmission].filter(Boolean).join(', '))}</p></div>
                <div class="car-price"><strong>${money(v.price)}</strong><p>${priv.cost ? `Margen ${money(v.price - priv.cost - (priv.expenses || 0))}` : days !== null ? `${P.plural(days, 'día', 'días')} en piso` : v.featured ? 'Destacado' : ''}</p></div>
                <div class="car-interest"><strong>${n}</strong> ${n === 1 ? 'interesado' : 'interesados'}<p>${next.length ? P.plural(next.length, 'cita próxima', 'citas próximas') : 'Sin citas'}</p></div>
                <select class="car-status s-${esc(v.status)}" data-change="car-status" data-id="${esc(v.id)}" aria-label="Estatus de ${esc(P.carTitle(v))}">${P.options(CAR_STATUS, v.status)}</select>
                <button type="button" class="icon-btn" data-act="car-menu" data-id="${esc(v.id)}" aria-label="Más acciones para ${esc(P.carTitle(v))}">${ico('more_vert')}</button>
            </li>`;
        }).join('')}</ul>`;
    };

    P.pages.inventario = {
        render() {
            const all = P.data.config.inventory;
            const n = (s) => all.filter((v) => s === 'all' || v.status === s).length;
            return `
            ${P.head('Inventario', 'Lo que cambies aquí se ve al momento en tu página.', `<button type="button" class="btn btn-main" data-act="car-new">${ico('add')}Agregar auto</button>`)}
            <div class="toolbar">
                <div class="seg" role="group" aria-label="Filtrar por estatus">${[['all', 'Todos'], ...CAR_STATUS].map(([id, l]) => `<button type="button" data-act="inv-status" data-id="${id}" aria-pressed="${inv.status === id}">${l === 'Todos' ? l : `${l}s`} <b>${n(id)}</b></button>`).join('')}</div>
                <label class="search">${ico('search')}<span class="sr">Buscar en el inventario</span><input type="search" id="inv-q" data-input="inv-q" value="${esc(inv.q)}" placeholder="Marca, modelo o año"></label>
                <select data-change="inv-sort" aria-label="Ordenar inventario">${P.options([['orden', 'Orden de la página'], ['interes', 'Más interesados'], ['precio', 'Mayor precio'], ['anio', 'Más reciente']], inv.sort)}</select>
            </div>
            <section class="panel panel-flush" id="car-list">${carRows()}</section>`;
        }
    };
    P.inputs['inv-q'] = (el) => ((inv.q = el.value), P.renderPart('car-list', carRows()));
    P.changes['inv-sort'] = (el) => ((inv.sort = el.value), P.renderPart('car-list', carRows()));
    P.actions['inv-status'] = (el) => ((inv.status = el.dataset.id), P.render());
    P.actions['car-new'] = () => P.openCar();
    P.actions['car-open'] = (el) => P.openCar(el.dataset.id);
    P.changes['car-status'] = (el) => {
        const { id } = el.dataset;
        const status = el.value;
        const car = P.byId(P.data.config.inventory, id);
        if (status === 'sold') {
            P.render(); // el select vuelve a su valor hasta que se registre la venta
            P.openSale({ vehicleId: id });
            return;
        }
        P.commit(`${P.carTitle(car)}: ${lower(CAR_STATUS.find(([s]) => s === status)[1])}`, () => P.setCarStatus(id, status));
    };
    P.actions['car-menu'] = (el) => {
        const car = P.byId(P.data.config.inventory, el.dataset.id);
        const dlg = P.openDialog({
            title: P.carTitle(car),
            size: 'dlg-small',
            body: `<div class="more-nav">
                <button type="button" data-k="edit">${ico('edit')}Editar</button>
                <a href="index.html?auto=${encodeURIComponent(car.id)}" target="_blank" rel="noopener">${ico('open_in_new')}Ver en mi página</a>
                <button type="button" data-k="apt">${ico('event')}Agendar cita con este auto</button>
                <button type="button" data-k="star">${ico('star')}${car.featured ? 'Quitar de destacados' : 'Destacar en la página'}</button>
                <button type="button" data-k="dup">${ico('content_copy')}Duplicar</button>
                <button type="button" data-k="del" class="is-danger">${ico('delete')}Eliminar</button></div>`,
            onSubmit: () => {}
        });
        dlg.querySelector('.dlg-foot').remove();
        dlg.addEventListener('click', (e) => {
            const k = e.target.closest('[data-k]')?.dataset.k;
            if (!k) return;
            dlg.close();
            const edit = (msg, fn) => P.commit(msg, () => {
                const cfg = svc.getConfig();
                fn(cfg.inventory, cfg.inventory.findIndex((v) => v.id === car.id));
                P.saveConfig(cfg);
            });
            if (k === 'edit') P.openCar(car.id);
            if (k === 'apt') P.openAppointment({ vehicleId: car.id });
            if (k === 'star') edit(car.featured ? 'Ya no está en destacados' : 'Auto destacado en tu página', (l, i) => (l[i].featured = !car.featured));
            if (k === 'dup') edit('Auto duplicado', (l, i) => l.splice(i + 1, 0, { ...structuredClone(l[i]), id: `${car.id}-${Date.now().toString(36).slice(-4)}`, version: `${car.version || ''} (copia)`.trim(), status: 'available', addedAt: P.today() }));
            if (k === 'del') edit(`${P.carTitle(car)} se eliminó`, (l, i) => l.splice(i, 1));
        });
    };

    const compressImage = (file, maxSide = 1200, quality = 0.74) =>
        new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(url);
                resolve(canvas.toDataURL('image/webp', quality));
            };
            img.onerror = () => (URL.revokeObjectURL(url), reject(new Error(`«${file.name}» no es una foto que se pueda abrir.`)));
            img.src = url;
        });

    P.openCar = (id = '') => {
        const existing = id ? P.byId(P.data.config.inventory, id) : null;
        const v = existing || { year: new Date().getFullYear(), status: 'available', bodyType: 'SUV', transmission: 'Automática', fuel: 'Gasolina', specs: {}, features: [], gallery: [] };
        const priv = P.data.crm.vehiclePrivate[id] || {};
        let photos = [...new Set([v.image, ...(v.gallery || [])].filter(Boolean))];
        const withCurrent = (list, value) => (value && !list.includes(value) ? [...list, value] : list);

        const photosHTML = () => photos.map((src, i) => `
            <li draggable="true" data-i="${i}"><img src="${esc(src)}" alt="Foto ${i + 1}">
                ${i === 0 ? '<span>Portada</span>' : `<button type="button" data-photo="main" data-i="${i}" aria-label="Usar la foto ${i + 1} como portada" title="Usar como portada">${ico('star')}</button>`}
                <button type="button" data-photo="del" data-i="${i}" aria-label="Quitar la foto ${i + 1}" title="Quitar">${ico('close')}</button></li>`).join('');

        P.openDialog({
            title: existing ? P.carTitle(v) : 'Agregar auto',
            size: 'dlg-wide',
            submit: existing ? 'Guardar cambios' : 'Publicar auto',
            extra: existing ? `<a class="link" href="index.html?auto=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">Ver en mi página</a>` : '',
            body: `
                <fieldset><legend>Fotos</legend>
                    <ul class="photos" id="car-photos">${photosHTML()}</ul>
                    <div class="row"><label class="btn">${ico('add_a_photo')}Subir fotos<input type="file" id="car-files" accept="image/*" multiple class="sr"></label>
                        <button type="button" class="btn" id="car-url">${ico('link')}Usar una dirección web</button><p class="hint">Arrastra para cambiar el orden. La primera es la portada.</p></div>
                </fieldset>
                <fieldset><legend>Datos del auto</legend><div class="grid g4">
                    ${P.input('make', 'Marca', v.make, 'required list="dl-makes"')}${P.input('model', 'Modelo', v.model, 'required')}
                    ${P.input('year', 'Año', v.year, 'type="number" min="1950" max="2035" required')}${P.input('version', 'Versión', v.version)}
                    ${P.input('price', 'Precio de contado', existing ? v.price : '', 'type="number" min="0" step="any" required')}${P.input('mileage', 'Kilometraje', existing ? v.mileage : '', 'type="number" min="0" step="any"')}
                    ${P.select('status', 'Estatus', CAR_STATUS, v.status)}${P.select('bodyType', 'Carrocería', withCurrent(['SUV', 'Sedán', 'Pickup', 'Hatchback', 'Deportivo', 'Clásico', 'Van'], v.bodyType), v.bodyType)}
                    ${P.select('transmission', 'Transmisión', withCurrent(['Automática', 'Manual', 'CVT', 'DSG'], v.transmission), v.transmission)}${P.select('fuel', 'Combustible', withCurrent(['Gasolina', 'Híbrido', 'Diésel', 'Eléctrico'], v.fuel), v.fuel)}
                    ${P.input('traction', 'Tracción', v.traction, 'placeholder="4x4, AWD, FWD"')}${P.input('engine', 'Motor', v.engine)}
                    ${P.input('colorExterior', 'Color exterior', v.colorExterior)}${P.input('colorInterior', 'Interior', v.colorInterior)}
                    ${P.input('badge', 'Etiqueta en la foto', v.badge, 'placeholder="Único dueño"')}
                    <label class="check"><input type="checkbox" name="featured" ${v.featured ? 'checked' : ''}><span>Mostrar entre los destacados</span></label></div>
                    <datalist id="dl-makes">${[...new Set(P.data.config.inventory.map((c) => c.make))].map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
                </fieldset>
                <fieldset><legend>Ficha técnica y equipo</legend><div class="grid g3">
                    ${P.input('factura', 'Factura', v.specs?.factura)}${P.input('duenos', 'Dueños', v.specs?.duenos)}${P.input('garantia', 'Garantía', v.specs?.garantia)}
                    ${P.input('potencia', 'Potencia', v.specs?.potencia)}${P.input('rines', 'Rines', v.specs?.rines)}</div>
                    ${P.area('features', 'Equipo, uno por renglón', (v.features || []).join('\n'), 'rows="4"')}
                </fieldset>
                <fieldset class="private"><legend>${ico('lock')}Datos internos, no se publican</legend><div class="grid g4">
                    ${P.input('cost', 'Costo de compra', priv.cost || '', 'type="number" min="0" step="any"')}${P.input('expenses', 'Gastos (taller, trámites)', priv.expenses || '', 'type="number" min="0" step="any"')}
                    ${P.select('ownership', 'Propiedad', ['Del lote', 'En consignación'], priv.ownership || 'Del lote')}${P.input('owner', 'Dueño si es consignación', priv.owner)}
                    ${P.input('vin', 'NIV / serie', priv.vin)}${P.input('plates', 'Placas', priv.plates)}</div>
                    ${P.area('privNotes', 'Notas internas', priv.notes)}
                </fieldset>`,
            onOpen(form, dlg) {
                const ul = form.querySelector('#car-photos');
                const redraw = () => ((ul.innerHTML = photosHTML()), (dlg.isDirty = true));
                const move = (from, to) => (photos.splice(to, 0, photos.splice(from, 1)[0]), redraw());
                ul.addEventListener('click', (e) => {
                    const b = e.target.closest('[data-photo]');
                    if (!b) return;
                    if (b.dataset.photo === 'main') move(Number(b.dataset.i), 0);
                    else (photos.splice(Number(b.dataset.i), 1), redraw());
                });
                let from = null;
                ul.addEventListener('dragstart', (e) => (from = Number(e.target.closest('li')?.dataset.i)));
                ul.addEventListener('dragover', (e) => e.preventDefault());
                ul.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const to = e.target.closest('li')?.dataset.i;
                    if (to !== undefined && Number.isInteger(from) && from !== Number(to)) move(from, Number(to));
                });
                form.querySelector('#car-files').addEventListener('change', async (e) => {
                    const files = [...e.target.files];
                    e.target.value = '';
                    for (const file of files) {
                        try {
                            photos.push(await compressImage(file));
                        } catch (err) {
                            P.toast(err.message, { error: true });
                        }
                    }
                    redraw();
                });
                form.querySelector('#car-url').addEventListener('click', () =>
                    P.openDialog({
                        title: 'Agregar foto desde internet', size: 'dlg-small', submit: 'Agregar foto', body: P.input('url', 'Dirección de la foto', '', 'type="url" required placeholder="https://"'),
                        onSubmit: (f) => (photos.push(f.elements.url.value.trim()), redraw(), true)
                    }));
            },
            onSubmit(form) {
                const d = P.values(form);
                if (!photos.length) throw new Error('Agrega al menos una foto.');
                const record = {
                    ...(existing || { id: `${P.norm(`${d.make}-${d.model}-${d.year}`).replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`, addedAt: P.today() }),
                    make: d.make, model: d.model, version: d.version, year: Number(d.year), price: Number(d.price), mileage: Number(d.mileage) || 0,
                    status: d.status, bodyType: d.bodyType, transmission: d.transmission, fuel: d.fuel, traction: d.traction, engine: d.engine,
                    colorExterior: d.colorExterior, colorInterior: d.colorInterior, badge: d.badge, featured: d.featured,
                    image: photos[0], gallery: photos,
                    specs: { factura: d.factura, duenos: d.duenos, garantia: d.garantia, potencia: d.potencia, rines: d.rines },
                    features: d.features.split('\n').map((x) => x.trim()).filter(Boolean)
                };
                const ok = P.commit(existing ? 'Cambios guardados' : `${P.carTitle(record)} ya está en tu página`, () => {
                    const cfg = svc.getConfig();
                    const i = cfg.inventory.findIndex((c) => c.id === record.id);
                    if (i >= 0) cfg.inventory[i] = record;
                    else cfg.inventory.unshift(record);
                    P.saveConfig(cfg);
                    svc.updateCrm((crm) => {
                        crm.vehiclePrivate[record.id] = { cost: Number(d.cost) || 0, expenses: Number(d.expenses) || 0, ownership: d.ownership, owner: d.owner, vin: d.vin, plates: d.plates, notes: d.privNotes };
                    });
                });
                return Boolean(ok);
            }
        });
    };

    // ==========================================
    // PÁGINA: VENTAS
    // ==========================================
    P.state.salesMonth = '';
    const saleProfit = (s) => (s.cost ? s.price - s.cost : null);

    P.pages.ventas = {
        render() {
            const key = (P.state.salesMonth ||= P.monthKey(P.today()));
            const list = P.salesOf(key).sort((a, b) => b.date.localeCompare(a.date));
            const months = Array.from({ length: 6 }, (_, i) => P.shiftMonth(key, i - 5));
            const counts = months.map((m) => P.salesOf(m).length);
            const max = Math.max(1, ...counts);
            const total = sum(list, (s) => s.price);
            const withCost = list.filter((s) => s.cost);
            const sellers = P.data.crm.sellers.filter((s) => P.inScope(s.id)).map((s) => [s, list.filter((x) => x.sellerId === s.id)]).sort((a, b) => b[1].length - a[1].length);
            const topSeller = Math.max(1, ...sellers.map(([, l]) => l.length));
            return `
            ${P.head('Ventas', 'Cada auto vendido, quién lo vendió y en cuánto.', `<button type="button" class="btn" data-act="sales-csv">${ico('download')}Excel</button><button type="button" class="btn btn-main" data-act="sale-new">${ico('add')}Registrar venta</button>`)}
            ${P.scopeBar()}
            <div class="toolbar"><div class="pager">
                <button type="button" class="icon-btn" data-act="sales-month" data-n="-1" aria-label="Mes anterior">${ico('chevron_left')}</button>
                <strong>${svc.MONTHS_ES_LONG[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}</strong>
                <button type="button" class="icon-btn" data-act="sales-month" data-n="1" aria-label="Mes siguiente" ${key >= P.monthKey(P.today()) ? 'disabled' : ''}>${ico('chevron_right')}</button></div></div>
            <div class="figures">
                <div><span>Autos vendidos</span><strong>${list.length}</strong><small>${counts[4]} el mes anterior</small></div>
                <div><span>Monto vendido</span><strong>${P.moneyShort(total)}</strong><small>${money(total)}</small></div>
                <div><span>Precio promedio</span><strong>${list.length ? P.moneyShort(total / list.length) : '$0'}</strong><small>por auto</small></div>
                <div><span>Utilidad</span><strong>${withCost.length ? P.moneyShort(sum(withCost, saleProfit)) : 'Sin datos'}</strong><small>${withCost.length ? `de ${P.plural(withCost.length, 'auto', 'autos')} con costo capturado` : 'Captura el costo de tus autos'}</small></div>
            </div>
            <div class="cols cols-even">
                <section class="panel"><header class="panel-head"><h2>Autos vendidos por mes</h2></header>
                    <div class="columns" role="img" aria-label="${esc(months.map((m, i) => `${P.monthName(m)}: ${counts[i]}`).join(', '))}">
                        ${months.map((m, i) => `<div class="${m === key ? 'is-now' : ''}" title="${esc(P.monthName(m))}: ${P.plural(counts[i], 'auto', 'autos')}, ${money(sum(P.salesOf(m), (s) => s.price))}"><strong>${counts[i]}</strong><i style="--v:${counts[i] / max}"></i><small>${svc.MONTHS_ES_SHORT[Number(m.slice(5)) - 1].toLowerCase()}</small></div>`).join('')}
                    </div></section>
                <section class="panel"><header class="panel-head"><h2>Por vendedor</h2></header>
                    ${sellers.length ? `<div class="bars">${sellers.map(([s, l]) => `<div class="bar-row" title="${esc(s.name)}: ${money(sum(l, (x) => x.price))}"><span>${P.avatar(s, 'sm')}${esc(s.name)}</span><i><b style="width:${(l.length / topSeller) * 100}%"></b></i><strong>${l.length}</strong></div>`).join('')}</div>` : '<p class="muted">Agrega vendedores en Equipo para comparar sus ventas.</p>'}
                </section>
            </div>
            <section class="panel panel-flush">${list.length ? `
                <div class="scroll-x" data-scroll="sales"><table><thead><tr><th>Fecha</th><th>Auto</th><th>Cliente</th><th>Vendedor</th><th>Pago</th><th class="num">Precio</th><th class="num">Utilidad</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>
                ${list.map((s) => `<tr><td>${esc(P.shortDate(s.date))}</td><td><strong>${esc(s.vehicleTitle)}</strong>${s.demo ? ' <span class="tag">Ejemplo</span>' : ''}</td><td>${s.leadId && P.byId(P.data.crm.leads, s.leadId) ? `<button type="button" class="link" data-act="lead-open" data-id="${esc(s.leadId)}">${esc(s.clientName)}</button>` : esc(s.clientName || 'Sin nombre')}</td><td>${esc(P.seller(s.sellerId)?.name || s.sellerName || 'Sin asignar')}</td><td>${esc(s.payment)}</td><td class="num">${money(s.price)}</td><td class="num">${s.cost ? money(saleProfit(s)) : '<span class="muted">Sin costo</span>'}</td>
                    <td class="num"><button type="button" class="icon-btn" data-act="sale-open" data-id="${esc(s.id)}" aria-label="Editar la venta de ${esc(s.vehicleTitle)}">${ico('edit')}</button></td></tr>`).join('')}
                </tbody></table></div>` : P.empty('sell', 'Sin ventas en este mes', 'Registra una venta y el auto se marca como vendido en tu página.', '<button type="button" class="btn btn-main" data-act="sale-new">Registrar venta</button>')}</section>`;
        }
    };
    P.actions['sales-month'] = (el) => ((P.state.salesMonth = P.shiftMonth(P.state.salesMonth, Number(el.dataset.n))), P.render());
    P.actions['sale-new'] = () => P.openSale();
    P.actions['sale-open'] = (el) => P.openSale({ id: el.dataset.id });
    P.actions['sales-csv'] = () => {
        const rows = P.data.crm.sales.filter((s) => P.inScope(s.sellerId)).sort((a, b) => b.date.localeCompare(a.date));
        P.csv('ventas.csv', ['Fecha', 'Auto', 'Cliente', 'Vendedor', 'Pago', 'Precio', 'Costo', 'Utilidad', 'Notas'], rows.map((s) => [s.date, s.vehicleTitle, s.clientName, P.seller(s.sellerId)?.name || s.sellerName || '', s.payment, s.price, s.cost || '', s.cost ? saleProfit(s) : '', s.notes]));
        P.toast(`Se descargaron ${P.plural(rows.length, 'venta', 'ventas')}`);
    };

    P.openSale = (opts = {}) => {
        const sale = opts.id ? P.byId(P.data.crm.sales, opts.id) : null;
        const lead = P.byId(P.data.crm.leads, sale?.leadId || opts.leadId);
        const carId = sale?.vehicleId || opts.vehicleId || lead?.vehicleId || '';
        const car = P.byId(P.data.config.inventory, carId);
        const priv = P.data.crm.vehiclePrivate[carId] || {};
        const leads = P.data.crm.leads.filter((l) => l.stage !== 'perdido');
        P.openDialog({
            title: sale ? 'Editar venta' : 'Registrar venta',
            submit: sale ? 'Guardar cambios' : 'Registrar venta',
            extra: sale ? `<button type="button" class="btn btn-danger" id="sale-del">Eliminar</button>` : car ? '<button type="button" class="link" id="sale-skip">Solo marcar como vendido</button>' : '',
            body: `<div class="grid g2">
                ${P.select('vehicleId', 'Auto', P.carOptions(carId, sale?.vehicleTitle), carId)}
                ${P.input('vehicleTitle', 'Auto que no está en el inventario', carId ? '' : sale?.vehicleTitle || '', 'placeholder="Ej. Nissan Versa 2019"', { optional: true })}
                ${P.input('clientName', 'Cliente', sale?.clientName || lead?.name || '', 'required list="dl-leads" autocomplete="off"')}
                ${P.select('sellerId', 'Vendedor', P.sellerOptions(sale?.sellerId ?? lead?.sellerId ?? ''), sale?.sellerId ?? lead?.sellerId ?? '')}
                ${P.input('price', 'Precio de venta', sale?.price ?? car?.price ?? '', 'type="number" min="1" step="any" required')}
                ${P.input('cost', 'Costo total', sale?.cost || (priv.cost ? priv.cost + (priv.expenses || 0) : ''), 'type="number" min="0" step="any"', { optional: true, hint: 'Sirve para calcular tu utilidad.' })}
                ${P.select('payment', 'Forma de pago', ['Contado', 'Crédito', 'Auto a cuenta', 'Crédito de casa'], sale?.payment || lead?.payment || 'Contado')}
                ${P.input('date', 'Fecha', sale?.date || P.today(), `type="date" required max="${P.today()}"`)}</div>
                ${P.area('notes', 'Notas', sale?.notes)}
                <datalist id="dl-leads">${leads.map((l) => `<option value="${esc(l.name)}">`).join('')}</datalist>`,
            onOpen(form, dlg) {
                const { vehicleId, vehicleTitle, price, cost } = form.elements;
                const sync = () => {
                    vehicleTitle.closest('.field').hidden = Boolean(vehicleId.value);
                    vehicleTitle.required = !vehicleId.value;
                };
                vehicleId.addEventListener('change', () => {
                    const c = P.byId(P.data.config.inventory, vehicleId.value);
                    const p = P.data.crm.vehiclePrivate[vehicleId.value] || {};
                    if (c) price.value = c.price;
                    cost.value = p.cost ? p.cost + (p.expenses || 0) : '';
                    sync();
                });
                sync();
                form.querySelector('#sale-skip')?.addEventListener('click', () => {
                    dlg.close();
                    P.commit(`${P.carTitle(car)}: vendido`, () => P.setCarStatus(carId, 'sold'));
                });
                form.querySelector('#sale-del')?.addEventListener('click', () => {
                    dlg.close();
                    P.commit('Venta eliminada; el auto vuelve a estar disponible', () => {
                        svc.deleteSale(sale.id);
                        if (sale.vehicleId) P.setCarStatus(sale.vehicleId, 'available');
                    });
                });
            },
            onSubmit(form) {
                const d = P.values(form);
                const picked = P.byId(P.data.config.inventory, d.vehicleId);
                const match = lead && P.norm(lead.name) === P.norm(d.clientName) ? lead : leads.find((l) => P.norm(l.name) === P.norm(d.clientName));
                return Boolean(P.commit(sale ? 'Venta actualizada' : 'Venta registrada', () => {
                    if (sale?.vehicleId && sale.vehicleId !== d.vehicleId) P.setCarStatus(sale.vehicleId, 'available');
                    svc.saveSale({
                        ...(sale ? { id: sale.id } : {}), date: d.date, vehicleId: d.vehicleId, vehicleTitle: picked ? P.carTitle(picked) : d.vehicleTitle || sale?.vehicleTitle,
                        price: Number(d.price), cost: Number(d.cost) || 0, clientName: d.clientName, leadId: match?.id || '', sellerId: d.sellerId, payment: d.payment, notes: d.notes
                    });
                    if (d.vehicleId) P.setCarStatus(d.vehicleId, 'sold');
                }));
            }
        });
    };

    // ==========================================
    // PÁGINA: EQUIPO
    // ==========================================
    const WEEK = [[1, 'L'], [2, 'M'], [3, 'M'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];
    P.WEEK = WEEK;
    P.pages.equipo = {
        render() {
            const { sellers, leads, sales, settings } = P.data.crm;
            const month = P.monthKey(P.today());
            const today = P.today();
            const until = svc.addDaysToDateStr(today, 7);
            return `
            ${P.head('Equipo', 'Cada vendedor tiene su propio calendario, sus prospectos y su meta del mes.', `<button type="button" class="btn btn-main" data-act="seller-new">${ico('person_add')}Agregar vendedor</button>`)}
            <label class="switch-row"><input type="checkbox" role="switch" data-change="auto-assign" ${settings.autoAssign ? 'checked' : ''}>
                <span><strong>Repartir solas las citas de la página</strong><small>Cada cita nueva se asigna al vendedor libre con menos carga. Si lo apagas, llegan sin asignar.</small></span></label>
            ${sellers.length ? `<ul class="team">${sellers.map((s) => {
                const mine = leads.filter((l) => l.sellerId === s.id && !svc.CLOSED_STAGES.includes(l.stage)).length;
                const apts = P.visibleApts().filter((a) => a.sellerId === s.id && a.date >= today && a.date < until).length;
                const sold = sales.filter((x) => x.sellerId === s.id && P.monthKey(x.date) === month).length;
                const goal = Number(s.goal) || 0;
                return `<li class="panel ${s.active === false ? 'is-off' : ''}">
                    <header>${P.avatar(s, 'lg')}<div><h2>${esc(s.name)}</h2><p>${esc(s.role || 'Vendedor')}${s.active === false ? ', inactivo' : ''}</p></div>
                        <button type="button" class="icon-btn" data-act="seller-open" data-id="${esc(s.id)}" aria-label="Editar a ${esc(s.name)}">${ico('edit')}</button></header>
                    <dl><div><dt>Prospectos</dt><dd>${mine}</dd></div><div><dt>Citas en 7 días</dt><dd>${apts}</dd></div><div><dt>Ventas del mes</dt><dd>${sold}${goal ? `<small> de ${goal}</small>` : ''}</dd></div></dl>
                    ${goal ? `<div class="meter" role="img" aria-label="${sold} de ${goal} ventas de la meta"><i style="width:${Math.min(100, (sold / goal) * 100)}%"></i></div>` : ''}
                    <div class="week" aria-label="Días que trabaja">${WEEK.map(([d, l]) => `<span class="${s.days?.[d] === false ? '' : 'on'}" title="${svc.DAYS_ES_LONG[d]}: ${s.days?.[d] === false ? 'descansa' : 'trabaja'}">${l}</span>`).join('')}</div>
                    <footer><button type="button" class="btn btn-sm" data-act="lane-open" data-id="${esc(s.id)}">${ico('calendar_month')}Ver calendario</button>
                        ${s.phone ? P.waLink(svc.buildSellerAgendaWhatsAppUrl(s, today), 'Mandar agenda') : ''}</footer></li>`;
            }).join('')}</ul>` : P.empty('badge', 'Agrega a tus vendedores', 'Con ellos se activan los calendarios individuales y el reparto de citas.', '<button type="button" class="btn btn-main" data-act="seller-new">Agregar vendedor</button>')}`;
        }
    };
    P.actions['seller-new'] = () => openSeller();
    P.actions['seller-open'] = (el) => openSeller(P.seller(el.dataset.id));
    P.changes['auto-assign'] = (el) => {
        const on = el.checked;
        P.commit(on ? 'Las citas nuevas se repartirán solas' : 'Las citas nuevas llegarán sin asignar', () => svc.updateCrm((crm) => void (crm.settings.autoAssign = on)));
    };

    const openSeller = (s = null) => {
        const branches = P.data.config.contact?.branches || [];
        const used = P.data.crm.sellers.filter((x) => x.id !== s?.id).map((x) => x.colorSlot);
        const slot = s?.colorSlot ?? Math.max(0, SELLER_COLORS.findIndex((_, i) => !used.includes(i)));
        const works = (d) => (s?.days ? s.days[d] !== false : Boolean(P.data.config.schedule?.days?.[d]?.enabled));
        P.openDialog({
            title: s ? s.name : 'Agregar vendedor',
            submit: s ? 'Guardar cambios' : 'Agregar vendedor',
            extra: s ? '<button type="button" class="btn btn-danger" id="seller-del">Eliminar</button>' : '',
            body: `<div class="grid g2">
                ${P.input('name', 'Nombre', s?.name, 'required autocomplete="off"')}${P.input('role', 'Puesto', s?.role ?? 'Asesor de ventas')}
                ${P.input('phone', 'WhatsApp', s?.phone, 'type="tel"', { optional: true, hint: 'Para mandarle su agenda del día.' })}${P.input('goal', 'Meta de ventas al mes', s?.goal || '', 'type="number" min="0" step="1"', { optional: true })}
                ${branches.length > 1 ? P.select('branchId', 'Sucursal', [['', 'Todas'], ...branches.map((b) => [b.id, b.shortName || b.name])], s?.branchId) : ''}</div>
                <fieldset><legend>Días que trabaja</legend><div class="day-checks">${WEEK.map(([d]) => `<label><input type="checkbox" name="d${d}" ${works(d) ? 'checked' : ''}><span>${svc.DAYS_ES_SHORT[d]}</span></label>`).join('')}</div></fieldset>
                <div class="grid g2">${P.input('start', 'Entra', s?.start, 'type="time"', { optional: true, hint: 'Vacío: igual que el lote.' })}${P.input('end', 'Sale', s?.end, 'type="time"', { optional: true })}</div>
                <fieldset><legend>Color en el calendario</legend><div class="swatches">${SELLER_COLORS.map((c, i) => `<label title="${used.includes(i) ? 'Ya lo usa otro vendedor' : ''}"><input type="radio" name="colorSlot" value="${i}" ${i === slot ? 'checked' : ''} ${used.includes(i) ? 'disabled' : ''}><span style="background:${c}"></span><em class="sr">Color ${i + 1}</em></label>`).join('')}</div></fieldset>
                <label class="check"><input type="checkbox" name="active" ${s?.active === false ? '' : 'checked'}><span>Activo: recibe citas y prospectos</span></label>`,
            onOpen(form, dlg) {
                form.querySelector('#seller-del')?.addEventListener('click', () =>
                    P.confirm(`¿Eliminar a ${s.name}?`, 'Sus prospectos y citas quedan sin asignar. Sus ventas se conservan.', 'Eliminar', () => {
                        dlg.close();
                        P.commit(`${s.name} se eliminó del equipo`, () => svc.deleteSeller(s.id));
                    }));
            },
            onSubmit(form) {
                const d = P.values(form);
                if (d.start && d.end && d.end <= d.start) throw new Error('La hora de salida debe ser después de la entrada.');
                const color = form.querySelector('[name=colorSlot]:checked');
                const payload = {
                    ...(s ? { id: s.id } : {}), name: d.name, role: d.role, phone: d.phone, goal: Number(d.goal) || 0, branchId: d.branchId || '', start: d.start, end: d.end, active: d.active,
                    ...(color ? { colorSlot: Number(color.value) } : {}), days: Object.fromEntries(WEEK.map(([k]) => [k, d[`d${k}`]]))
                };
                return Boolean(P.commit(s ? 'Cambios guardados' : `${d.name} ya tiene su calendario`, () => svc.saveSeller(payload)));
            }
        });
    };

    // ==========================================
    // PIN OPCIONAL
    // ==========================================
    const unlocked = () => {
        try {
            return sessionStorage.getItem(svc.AUTH_SESSION_KEY) === '1';
        } catch (_) {
            return false;
        }
    };
    P.setUnlocked = (on) => {
        try {
            if (on) sessionStorage.setItem(svc.AUTH_SESSION_KEY, '1');
            else sessionStorage.removeItem(svc.AUTH_SESSION_KEY);
        } catch (_) {}
    };
    P.applyLock = () => {
        const sec = P.data.config.security || {};
        const locked = Boolean(sec.pinEnabled) && !unlocked();
        document.getElementById('lock').hidden = !locked;
        document.getElementById('shell').hidden = locked;
        document.getElementById('btn-lock').hidden = !sec.pinEnabled;
        if (locked) document.getElementById('pin').focus();
    };
    P.actions.lock = () => (P.setUnlocked(false), P.applyLock());

    // ==========================================
    // ARRANQUE
    // ==========================================
    P.start = () => {
        P.reload();
        applyBrand();

        document.addEventListener('click', (e) => {
            const el = e.target.closest('[data-act]');
            if (el && !el.disabled) P.actions[el.dataset.act]?.(el, e);
            if (!e.target.closest('.global-search')) document.getElementById('search-results').hidden = true;
        });
        document.addEventListener('change', (e) => {
            const el = e.target.closest('[data-change]');
            if (el) P.changes[el.dataset.change]?.(el, e);
        });
        document.addEventListener('input', (e) => {
            const el = e.target.closest('[data-input]');
            if (el) P.inputs[el.dataset.input]?.(el, e);
        });
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                document.getElementById('global-search').focus();
            }
            if (e.key === 'Escape' && e.target.id === 'global-search') closeSearch();
        });
        document.getElementById('lock-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const pin = document.getElementById('pin');
            const ok = pin.value.trim() === String(P.data.config.security?.pin || '1234');
            document.getElementById('pin-error').textContent = ok ? '' : 'Ese PIN no es correcto.';
            pin.value = '';
            if (ok) {
                P.setUnlocked(true);
                P.applyLock();
            }
        });
        window.addEventListener('hashchange', onRoute);
        window.addEventListener('beforeunload', (e) => P.dirtyForm && e.preventDefault());
        window.addEventListener('storage', (e) => {
            if (![svc.STORAGE_KEY, svc.CRM_STORAGE_KEY, svc.APPOINTMENTS_STORAGE_KEY].includes(e.key) || P.dirtyForm) return;
            const before = P.data.apts.length;
            P.refresh();
            if (P.data.apts.length > before) P.toast('Llegó una cita nueva desde tu página');
        });
        const { page, param } = readRoute();
        Object.assign(P.state, { page, param });
        P.render();
        P.pages[page].onRoute?.(param);
        P.applyLock();
        // Mueve la línea de «ahora» sin interrumpir a quien está escribiendo
        setInterval(() => {
            const typing = document.activeElement?.matches('input,textarea,select');
            if (['inicio', 'calendario'].includes(P.state.page) && !document.querySelector('dialog[open]') && !typing) P.render();
        }, 120000);
    };

    return P;
})();
