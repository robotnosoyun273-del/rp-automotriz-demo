/**
 * Capa de Servicio de Datos Desacoplada — Lotes de Autos Seminuevos (window.DealerDataService)
 * Gestiona la configuración del lote (window.dealerConfig + localStorage aislado por SCOPE_ID),
 * cálculos financieros de amortización automotriz, el motor de disponibilidad de horarios/citas
 * de prueba de manejo y los generadores de enlaces de WhatsApp.
 * También guarda el CRM privado (vendedores, prospectos, ventas, bloqueos y datos internos de cada auto).
 */
(function () {
    const getScopeId = () => {
        try {
            const rawPath = (window.location.pathname || '')
                .replace(/\/(index|admin)(\.html)?\/?$/i, '')
                .replace(/\/+$/, '')
                .replace(/[^a-zA-Z0-9_-]/g, '_')
                .replace(/_+/g, '_')
                .replace(/^_+|_+$/g, '');
            return rawPath || 'root';
        } catch (_) {
            return 'default';
        }
    };

    const SCOPE_ID = getScopeId();
    const STORAGE_KEY = `auto_dealer_config_v2_${SCOPE_ID}`;
    const APPOINTMENTS_STORAGE_KEY = `auto_dealer_appointments_v2_${SCOPE_ID}`;
    const SEEDED_FLAG_KEY = `auto_dealer_appointments_seeded_v2_${SCOPE_ID}`;
    const CRM_STORAGE_KEY = `auto_dealer_crm_v1_${SCOPE_ID}`;
    const AUTH_SESSION_KEY = `auto_dealer_admin_unlocked_v2_${SCOPE_ID}`;

    const DEFAULT_SCHEDULE = {
        slotDurationMinutes: 60,
        leadTimeMinutes: 30,
        days: {
            1: { enabled: true, start: '09:00', end: '19:00', breakStart: '', breakEnd: '' },
            2: { enabled: true, start: '09:00', end: '19:00', breakStart: '', breakEnd: '' },
            3: { enabled: true, start: '09:00', end: '19:00', breakStart: '', breakEnd: '' },
            4: { enabled: true, start: '09:00', end: '19:00', breakStart: '', breakEnd: '' },
            5: { enabled: true, start: '09:00', end: '19:00', breakStart: '', breakEnd: '' },
            6: { enabled: true, start: '09:30', end: '17:30', breakStart: '', breakEnd: '' },
            0: { enabled: true, start: '10:00', end: '15:00', breakStart: '', breakEnd: '' }
        },
        blockedDates: [],
        blockedSlots: {}
    };

    const DEFAULT_FINANCING = {
        minDownPaymentPercent: 20,
        maxDownPaymentPercent: 70,
        defaultDownPaymentPercent: 30,
        annualInterestRate: 14.99,
        availableTerms: [12, 24, 36, 48, 60],
        defaultTermMonths: 48,
        partnerBanks: 'BBVA, Scotiabank, Banorte y Santander',
        legalDisclaimer:
            'Cálculo orientativo sujeto a aprobación de crédito y perfil crediticio. No incluye seguro ni comisión por apertura.',
        requirements: [
            'Identificación oficial vigente (INE o Pasaporte)',
            'Comprobante de domicilio reciente',
            'Comprobantes de ingresos de los últimos 3 meses',
            'Solicitud firmada y revisión de historial crediticio'
        ]
    };

    const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

    const isPlainObject = (val) =>
        Object.prototype.toString.call(val) === '[object Object]';

    const deepMerge = (base, override) => {
        if (!isPlainObject(base)) return override !== undefined ? deepClone(override) : base;
        const result = deepClone(base);
        if (!isPlainObject(override)) return result;

        Object.keys(override).forEach((key) => {
            const overVal = override[key];
            if (Array.isArray(overVal)) {
                result[key] = deepClone(overVal);
            } else if (isPlainObject(overVal) && isPlainObject(result[key])) {
                result[key] = deepMerge(result[key], overVal);
            } else if (overVal !== undefined) {
                result[key] = overVal;
            }
        });
        return result;
    };

    // ==========================================
    // PLAIN DATE & TIME HELPERS (Temporal + Local Fallback)
    // ==========================================
    const pad2 = (n) => String(n).padStart(2, '0');

    const getTodayDateStr = () => {
        if (typeof Temporal !== 'undefined' && Temporal.Now) {
            return Temporal.Now.plainDateISO().toString();
        }
        const now = new Date();
        return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    };

    const getCurrentMinutesOfDay = () => {
        if (typeof Temporal !== 'undefined' && Temporal.Now) {
            const t = Temporal.Now.plainTimeISO();
            return t.hour * 60 + t.minute;
        }
        const now = new Date();
        return now.getHours() * 60 + now.getMinutes();
    };

    const parsePlainDate = (dateStr) => {
        const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) {
            const fallback = getTodayDateStr().split('-').map(Number);
            return { year: fallback[0], month: fallback[1], day: fallback[2] };
        }
        return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
    };

    const formatPlainDate = ({ year, month, day }) =>
        `${year}-${pad2(month)}-${pad2(day)}`;

    const addDaysToDateStr = (dateStr, deltaDays) => {
        if (typeof Temporal !== 'undefined' && Temporal.PlainDate) {
            return Temporal.PlainDate.from(dateStr).add({ days: deltaDays }).toString();
        }
        const { year, month, day } = parsePlainDate(dateStr);
        const dt = new Date(year, month - 1, day + deltaDays, 12, 0, 0);
        return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    };

    const addMonthsToYearMonth = (year, month, deltaMonths) => {
        if (typeof Temporal !== 'undefined' && Temporal.PlainYearMonth) {
            const ym = Temporal.PlainYearMonth.from({ year, month, calendar: 'iso8601' }).add({ months: deltaMonths });
            return { year: ym.year, month: ym.month };
        }
        const dt = new Date(year, month - 1 + deltaMonths, 1, 12, 0, 0);
        return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    };

    const getDaysInMonth = (year, month) => {
        if (typeof Temporal !== 'undefined' && Temporal.PlainYearMonth) {
            return Temporal.PlainYearMonth.from({ year, month, calendar: 'iso8601' }).daysInMonth;
        }
        return new Date(year, month, 0).getDate();
    };

    // 0 = Sunday ... 6 = Saturday
    const getDayOfWeek = (dateStr) => {
        if (typeof Temporal !== 'undefined' && Temporal.PlainDate) {
            const dow = Temporal.PlainDate.from(dateStr).dayOfWeek; // 1=Mon..7=Sun
            return dow === 7 ? 0 : dow;
        }
        const { year, month, day } = parsePlainDate(dateStr);
        return new Date(year, month - 1, day, 12, 0, 0).getDay();
    };

    const DAYS_ES_LONG = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const DAYS_ES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const MONTHS_ES_LONG = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    const MONTHS_ES_SHORT = [
        'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
        'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
    ];

    const formatHumanDateEs = (dateStr, short = false) => {
        if (!dateStr) return '';
        const { year, month, day } = parsePlainDate(dateStr);
        const dow = getDayOfWeek(dateStr);
        if (short) {
            return `${DAYS_ES_SHORT[dow]} ${day} ${MONTHS_ES_SHORT[month - 1]}`;
        }
        return `${DAYS_ES_LONG[dow]} ${day} de ${MONTHS_ES_LONG[month - 1]} de ${year}`;
    };

    const timeToMinutes = (timeStr) => {
        const m = String(timeStr || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        return Number(m[1]) * 60 + Number(m[2]);
    };

    const minutesToTime = (totalMins) => {
        const h = Math.floor(totalMins / 60);
        const m = totalMins % 60;
        return `${pad2(h)}:${pad2(m)}`;
    };

    const formatTime12h = (timeStr) => {
        const mins = timeToMinutes(timeStr);
        if (mins === null) return timeStr || '';
        const h24 = Math.floor(mins / 60);
        const m = mins % 60;
        const suffix = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
        return `${pad2(h12)}:${pad2(m)} ${suffix}`;
    };

    // ==========================================
    // CURRENCY, MILEAGE & FINANCING CALCULATIONS
    // ==========================================
    const formatCurrencyMXN = (amount) => {
        const num = Math.round(Number(amount) || 0);
        return '$' + num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    };

    const formatMileageKm = (mileage) => {
        if (mileage === null || mileage === undefined || mileage === '' || Number(mileage) === 0) {
            return 'Consultar km';
        }
        const num = Number(mileage);
        if (Number.isNaN(num)) return String(mileage);
        return `${Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} km`;
    };

    const calculateFinancingQuote = (price, downPct = null, termMonths = null, financingConfig = null) => {
        const fin = { ...DEFAULT_FINANCING, ...(financingConfig || getConfig().financing || {}) };
        const cleanPrice = Math.max(0, Number(price) || 0);
        const pct = downPct !== null && downPct !== undefined
            ? Number(downPct)
            : Number(fin.defaultDownPaymentPercent) || 30;
        const terms = Array.isArray(fin.availableTerms) && fin.availableTerms.length > 0
            ? fin.availableTerms.map(Number).filter((n) => n > 0)
            : [12, 24, 36, 48, 60];
        const fallbackTerm = Number(fin.defaultTermMonths) || terms[terms.length - 2] || 48;
        const months = Math.max(1, Number(termMonths) || fallbackTerm);
        const annualRate = Math.max(0, Number(fin.annualInterestRate) || 14.99);

        const downPayment = Math.round((cleanPrice * pct) / 100);
        const amountToFinance = Math.max(0, cleanPrice - downPayment);
        const monthlyRate = annualRate / 100 / 12;

        let monthlyPayment = 0;
        if (amountToFinance > 0) {
            if (monthlyRate === 0) {
                monthlyPayment = Math.round(amountToFinance / months);
            } else {
                const factor = Math.pow(1 + monthlyRate, months);
                monthlyPayment = Math.round((amountToFinance * (monthlyRate * factor)) / (factor - 1));
            }
        }

        return {
            price: cleanPrice,
            downPaymentPercent: pct,
            downPayment,
            amountToFinance,
            termMonths: months,
            annualInterestRate: annualRate,
            monthlyPayment
        };
    };

    // ==========================================
    // WHATSAPP & PHONE NORMALIZATION
    // ==========================================
    const normalizeWaNumber = (raw) => {
        const digits = String(raw || '').replace(/[^0-9]/g, '');
        if (!digits) return '525554829100';
        if (digits.length === 10) return `52${digits}`;
        return digits;
    };

    const normalizeClientWaNumber = (rawPhone) => {
        const str = String(rawPhone || '').trim();
        const digits = str.replace(/[^0-9]/g, '');
        if (!digits) return '';
        if (str.startsWith('+')) return digits;
        if (digits.length === 10) return `52${digits}`;
        return digits;
    };

    const normalizeTelHref = (raw) => {
        const cleaned = String(raw || '').replace(/[^0-9+]/g, '');
        return cleaned ? `tel:${cleaned}` : 'tel:+525554829100';
    };

    const buildWaUrl = (whatsappRaw, message) => {
        const digits = normalizeWaNumber(whatsappRaw);
        const text = message ? `?text=${encodeURIComponent(message)}` : '';
        return `https://wa.me/${digits}${text}`;
    };

    const extractIframeSrc = (rawInput) => {
        const trimmed = String(rawInput || '').trim();
        if (!trimmed) return '';
        const match = trimmed.match(/src=["']([^"']+)["']/i);
        return match ? match[1] : trimmed;
    };

    // ==========================================
    // DEALER CONFIG CRUD (Brand stays untouched in config-v2.js)
    // ==========================================
    const normalizeVehicleRecord = (v, index = 0) => {
        const item = deepClone(v || {});
        if (!item.id) {
            const slug = `${item.make || 'auto'}-${item.model || 'seminuevo'}-${item.year || '2023'}-${index + 1}`
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '');
            item.id = slug || `veh-${index + 1}`;
        }
        item.price = Math.max(0, Number(item.price) || 0);
        item.year = Number(item.year) || new Date().getFullYear();
        item.mileage = item.mileage === null || item.mileage === '' ? 0 : Math.max(0, Number(item.mileage) || 0);
        if (!['available', 'reserved', 'sold'].includes(item.status)) {
            item.status = 'available';
        }
        if (!item.bodyType) item.bodyType = 'SUV';
        if (!item.transmission) item.transmission = 'Automática';
        if (!item.fuel) item.fuel = 'Gasolina';
        if (!item.image) {
            item.image = window.dealerConfig?.hero?.carouselImages?.[0] || '';
        }
        if (!Array.isArray(item.gallery) || item.gallery.length === 0) {
            item.gallery = [item.image];
        } else if (!item.gallery.includes(item.image)) {
            item.gallery = [item.image, ...item.gallery];
        }
        item.specs = {
            factura: item.specs?.factura || 'Factura verificada',
            duenos: item.specs?.duenos || 'Documentación al corriente',
            garantia: item.specs?.garantia || 'Garantía mecánica por escrito',
            potencia: item.specs?.potencia || '',
            rines: item.specs?.rines || ''
        };
        item.features = Array.isArray(item.features) ? item.features.filter(Boolean) : [];
        return item;
    };

    const getDefaultConfig = () => {
        const base = deepClone(window.dealerConfig || {});
        if (!base.schedule) base.schedule = deepClone(DEFAULT_SCHEDULE);
        if (!base.financing) base.financing = deepClone(DEFAULT_FINANCING);
        if (!base.security) base.security = { pinEnabled: false, pin: '1234' };
        if (!Array.isArray(base.inventory)) base.inventory = [];
        base.inventory = base.inventory.map((v, idx) => normalizeVehicleRecord(v, idx));
        return base;
    };

    const hasCustomChanges = () => {
        try {
            return Boolean(window.localStorage.getItem(STORAGE_KEY));
        } catch (_) {
            return false;
        }
    };

    const getConfig = () => {
        const base = getDefaultConfig();
        try {
            const stored = window.localStorage.getItem(STORAGE_KEY);
            if (!stored) return base;
            const parsed = JSON.parse(stored);

            // Preserve agency-controlled brand identity from config-v2.js (theme + brand name/logos)
            if (parsed && parsed.theme) delete parsed.theme;
            if (parsed && parsed.info) {
                delete parsed.info.name;
                delete parsed.info.logo;
                delete parsed.info.logoWhite;
                delete parsed.info.logoSvg;
                delete parsed.info.logoSvgLight;
            }

            const merged = deepMerge(base, parsed);
            if (!merged.schedule) merged.schedule = deepClone(DEFAULT_SCHEDULE);
            if (!Array.isArray(merged.schedule.blockedDates)) merged.schedule.blockedDates = [];
            if (!isPlainObject(merged.schedule.blockedSlots)) merged.schedule.blockedSlots = {};
            if (!merged.financing) merged.financing = deepClone(DEFAULT_FINANCING);
            merged.inventory = (merged.inventory || []).map((v, idx) => normalizeVehicleRecord(v, idx));
            return merged;
        } catch (err) {
            console.warn('No se pudo leer localStorage, usando config-v2.js base:', err);
            return base;
        }
    };

    const saveConfig = (updatedConfig) => {
        try {
            const base = getDefaultConfig();
            const cleanCopy = deepClone(updatedConfig);

            // Always enforce original brand identity from config-v2.js
            cleanCopy.theme = deepClone(base.theme || {});
            if (cleanCopy.info && base.info) {
                cleanCopy.info.name = base.info.name;
                cleanCopy.info.logo = base.info.logo;
                cleanCopy.info.logoWhite = base.info.logoWhite;
                cleanCopy.info.logoSvg = base.info.logoSvg;
                cleanCopy.info.logoSvgLight = base.info.logoSvgLight;
            }

            if (cleanCopy.info && cleanCopy.info.whatsapp) {
                cleanCopy.info.whatsapp = normalizeWaNumber(cleanCopy.info.whatsapp);
            }
            if (cleanCopy.contact && cleanCopy.contact.mapIframeSrc) {
                cleanCopy.contact.mapIframeSrc = extractIframeSrc(cleanCopy.contact.mapIframeSrc);
            }
            if (Array.isArray(cleanCopy.inventory)) {
                cleanCopy.inventory = cleanCopy.inventory.map((v, idx) => normalizeVehicleRecord(v, idx));
            }

            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanCopy));
            window.dispatchEvent(new CustomEvent('dealerConfigUpdated', { detail: cleanCopy }));
            return true;
        } catch (err) {
            console.error('Error guardando configuración en localStorage:', err);
            return false;
        }
    };

    const resetConfig = () => {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
            const defaults = getDefaultConfig();
            window.dispatchEvent(new CustomEvent('dealerConfigUpdated', { detail: defaults }));
            return defaults;
        } catch (err) {
            console.error('Error restaurando configuración:', err);
            return getDefaultConfig();
        }
    };

    const exportAsJsFile = (configObj) => {
        const target = configObj || getConfig();
        const jsonString = JSON.stringify(target, null, 4);
        return `const dealerConfig = ${jsonString};\n\nwindow.dealerConfig = dealerConfig;\n`;
    };

    // ==========================================
    // APPOINTMENTS & TEST DRIVE SCHEDULE ENGINE
    // ==========================================
    const findNextWorkingDay = (fromDateStr, offsetValidDays = 0, cfg = null) => {
        const activeCfg = cfg || getConfig();
        const schedule = activeCfg.schedule || DEFAULT_SCHEDULE;
        let cursor = fromDateStr;
        let found = 0;
        for (let i = 0; i < 30; i++) {
            const dow = getDayOfWeek(cursor);
            const dayRule = schedule.days?.[dow] || schedule.days?.[String(dow)];
            const isBlocked = (schedule.blockedDates || []).includes(cursor);
            if (dayRule && dayRule.enabled && !isBlocked) {
                if (found === offsetValidDays) return cursor;
                found++;
            }
            cursor = addDaysToDateStr(cursor, 1);
        }
        return fromDateStr;
    };

    // ==========================================
    // CRM: VENDEDORES, PROSPECTOS, VENTAS, BLOQUEOS Y ACTIVIDAD
    // (almacén privado: nunca se incluye en config-v2.js, que es público)
    // ==========================================
    const LEAD_STAGES = [
        { id: 'nuevo', label: 'Nuevo' },
        { id: 'contactado', label: 'Contactado' },
        { id: 'cita', label: 'Con cita' },
        { id: 'negociacion', label: 'Negociación' },
        { id: 'apartado', label: 'Apartado' },
        { id: 'vendido', label: 'Vendido' },
        { id: 'perdido', label: 'Perdido' }
    ];
    const CLOSED_STAGES = ['vendido', 'perdido'];

    const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const phoneKey = (raw) => String(raw || '').replace(/[^0-9]/g, '').slice(-10);
    const isActiveApt = (apt) => apt.status !== 'cancelled' && apt.status !== 'noshow';

    const emptyCrm = () => ({
        version: 1,
        settings: { autoAssign: true },
        sellers: [],
        leads: [],
        sales: [],
        blocks: [],
        vehiclePrivate: {},
        activity: []
    });

    const normalizeCrm = (raw) => {
        const base = emptyCrm();
        const src = isPlainObject(raw) ? raw : {};
        Object.keys(base).forEach((key) => {
            if (Array.isArray(base[key])) base[key] = Array.isArray(src[key]) ? src[key] : [];
            else if (isPlainObject(base[key])) base[key] = { ...base[key], ...(isPlainObject(src[key]) ? src[key] : {}) };
        });
        return base;
    };

    let seeding = false;
    const ensureSeeded = () => {
        if (seeding) return;
        try {
            if (window.localStorage.getItem(CRM_STORAGE_KEY) !== null) return;
            seeding = true;
            // Versiones anteriores del panel guardaban citas de muestra sin vendedor: se reemplazan, las reales se conservan.
            const raw = window.localStorage.getItem(APPOINTMENTS_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            const real = Array.isArray(parsed) ? parsed.filter((a) => a.source !== 'demo') : [];
            const seed = buildDemoSeed();
            window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(seed.crm));
            window.localStorage.setItem(APPOINTMENTS_STORAGE_KEY, JSON.stringify([...real, ...seed.appointments]));
            window.localStorage.setItem(SEEDED_FLAG_KEY, '1');
        } catch (err) {
            console.warn('No se pudieron preparar los datos de ejemplo:', err);
        } finally {
            seeding = false;
        }
    };

    const getCrm = () => {
        ensureSeeded();
        try {
            return normalizeCrm(JSON.parse(window.localStorage.getItem(CRM_STORAGE_KEY) || 'null'));
        } catch (err) {
            console.warn('Error leyendo CRM:', err);
            return emptyCrm();
        }
    };

    const saveCrm = (crm) => {
        try {
            const clean = normalizeCrm(crm);
            clean.activity = clean.activity.slice(0, 250);
            window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(clean));
            window.dispatchEvent(new CustomEvent('dealerCrmUpdated', { detail: clean }));
            return true;
        } catch (err) {
            console.error('Error guardando CRM:', err);
            return false;
        }
    };

    const updateCrm = (mutator) => {
        const crm = getCrm();
        const result = mutator(crm);
        if (!saveCrm(crm)) {
            throw new Error('No se pudo guardar: el navegador se quedó sin espacio. Descarga un respaldo y quita fotos subidas.');
        }
        return result;
    };

    const logActivity = (crm, type, text, refs = {}) => {
        crm.activity.unshift({ id: uid('act'), at: new Date().toISOString(), type, text, ...refs });
    };

    // ---------- Vendedores ----------
    const getSellers = (opts = {}) => {
        const list = getCrm().sellers;
        return opts.activeOnly ? list.filter((s) => s.active !== false) : list;
    };

    const saveSeller = (payload) =>
        updateCrm((crm) => {
            const idx = crm.sellers.findIndex((s) => s.id === payload.id);
            if (idx >= 0) {
                crm.sellers[idx] = { ...crm.sellers[idx], ...payload, demo: false };
                return crm.sellers[idx];
            }
            const used = crm.sellers.map((s) => s.colorSlot);
            let slot = 0;
            while (used.includes(slot)) slot++;
            const seller = { colorSlot: slot, active: true, ...payload, id: uid('ven') };
            crm.sellers.push(seller);
            logActivity(crm, 'equipo', `${seller.name} se agregó al equipo`, { sellerId: seller.id });
            return seller;
        });

    const deleteSeller = (id) => {
        const list = getAppointments().map((a) => (a.sellerId === id ? { ...a, sellerId: '' } : a));
        updateCrm((crm) => {
            const seller = crm.sellers.find((s) => s.id === id);
            crm.sellers = crm.sellers.filter((s) => s.id !== id);
            crm.leads.forEach((l) => {
                if (l.sellerId === id) l.sellerId = '';
            });
            crm.sales.forEach((s) => {
                if (s.sellerId === id) s.sellerName = seller?.name || '';
            });
            crm.blocks = crm.blocks.filter((b) => b.sellerId !== id);
            logActivity(crm, 'equipo', `${seller?.name || 'Un vendedor'} salió del equipo; sus prospectos y citas quedaron sin asignar`);
        });
        saveAppointments(list);
    };

    const blocksAt = (blocks, sellerId, dateStr, startMins, endMins) =>
        blocks.filter((b) => {
            if (b.date !== dateStr) return false;
            if (b.sellerId && b.sellerId !== sellerId) return false;
            if (b.allDay) return true;
            const s = timeToMinutes(b.start);
            const e = timeToMinutes(b.end);
            return s !== null && e !== null && s < endMins && e > startMins;
        });

    const sellerWorksAt = (seller, dateStr, startMins, endMins, blocks = []) => {
        if (!seller || seller.active === false) return false;
        if (seller.days && seller.days[getDayOfWeek(dateStr)] === false) return false;
        const from = seller.start ? timeToMinutes(seller.start) : null;
        const to = seller.end ? timeToMinutes(seller.end) : null;
        if (from !== null && startMins < from) return false;
        if (to !== null && endMins > to) return false;
        return blocksAt(blocks, seller.id, dateStr, startMins, endMins).length === 0;
    };

    const saveBlock = (payload) =>
        updateCrm((crm) => {
            const idx = crm.blocks.findIndex((b) => b.id === payload.id);
            if (idx >= 0) crm.blocks[idx] = { ...crm.blocks[idx], ...payload };
            else crm.blocks.push({ ...payload, id: uid('blq') });
        });

    const deleteBlock = (id) =>
        updateCrm((crm) => {
            crm.blocks = crm.blocks.filter((b) => b.id !== id);
        });

    // ---------- Prospectos ----------
    const findLeadByPhone = (crm, phone) => {
        const key = phoneKey(phone);
        return key.length >= 8 ? crm.leads.find((l) => phoneKey(l.phone) === key) || null : null;
    };

    const buildLead = (payload) => ({
        id: uid('pro'),
        name: '',
        phone: '',
        email: '',
        stage: 'nuevo',
        source: 'Mostrador',
        interest: 'compra',
        vehicleId: '',
        vehicleTitle: '',
        payment: '',
        budget: 0,
        sellerId: '',
        tradeIn: null,
        nextAction: null,
        notes: [],
        lostReason: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...payload
    });

    const saveLead = (payload) =>
        updateCrm((crm) => {
            const idx = crm.leads.findIndex((l) => l.id === payload.id);
            if (idx >= 0) {
                crm.leads[idx] = { ...crm.leads[idx], ...payload, updatedAt: new Date().toISOString() };
                return crm.leads[idx];
            }
            const { id: _drop, ...rest } = payload;
            const lead = buildLead(rest);
            crm.leads.unshift(lead);
            logActivity(crm, 'prospecto', `Nuevo prospecto: ${lead.name}`, { leadId: lead.id, sellerId: lead.sellerId });
            return lead;
        });

    const addLeadNote = (leadId, note) =>
        updateCrm((crm) => {
            const lead = crm.leads.find((l) => l.id === leadId);
            if (!lead) return null;
            lead.notes.unshift({ id: uid('nota'), at: new Date().toISOString(), type: 'nota', ...note });
            lead.updatedAt = new Date().toISOString();
            return lead;
        });

    const setLeadStage = (leadId, stage, extra = {}) =>
        updateCrm((crm) => {
            const lead = crm.leads.find((l) => l.id === leadId);
            if (!lead || lead.stage === stage) return lead;
            const label = LEAD_STAGES.find((s) => s.id === stage)?.label || stage;
            lead.stage = stage;
            lead.updatedAt = new Date().toISOString();
            Object.assign(lead, extra);
            if (CLOSED_STAGES.includes(stage)) lead.nextAction = null;
            lead.notes.unshift({
                id: uid('nota'),
                at: lead.updatedAt,
                type: 'etapa',
                text: `Pasó a ${label}${extra.lostReason ? `: ${extra.lostReason}` : ''}`
            });
            logActivity(crm, 'etapa', `${lead.name} pasó a ${label}`, { leadId, sellerId: lead.sellerId });
            return lead;
        });

    const deleteLead = (leadId) => {
        updateCrm((crm) => {
            crm.leads = crm.leads.filter((l) => l.id !== leadId);
        });
        saveAppointments(getAppointments().map((a) => (a.leadId === leadId ? { ...a, leadId: '' } : a)));
    };

    /** Une a la persona con su expediente por teléfono; si no existe, lo crea. */
    const upsertLeadFromContact = (payload, noteText) =>
        updateCrm((crm) => {
            const found = (payload.leadId && crm.leads.find((l) => l.id === payload.leadId)) || findLeadByPhone(crm, payload.phone);
            const now = new Date().toISOString();
            const lead =
                found ||
                buildLead({
                    name: payload.name || 'Sin nombre',
                    phone: payload.phone || '',
                    source: payload.source || 'Mostrador',
                    interest: payload.interest || 'compra',
                    sellerId: payload.sellerId || ''
                });
            if (!found) {
                crm.leads.unshift(lead);
                logActivity(crm, 'prospecto', `Nuevo prospecto: ${lead.name} (${lead.source})`, { leadId: lead.id, sellerId: lead.sellerId });
            }
            if (payload.vehicleId || !lead.vehicleTitle) {
                lead.vehicleId = payload.vehicleId || lead.vehicleId;
                lead.vehicleTitle = payload.vehicleTitle || lead.vehicleTitle;
            }
            if (payload.tradeIn) lead.tradeIn = { ...(lead.tradeIn || {}), ...payload.tradeIn };
            if (!lead.sellerId && payload.sellerId) lead.sellerId = payload.sellerId;
            if (payload.stage) {
                const order = LEAD_STAGES.map((s) => s.id);
                if (lead.stage === 'perdido' || order.indexOf(payload.stage) > order.indexOf(lead.stage)) lead.stage = payload.stage;
            }
            lead.updatedAt = now;
            if (noteText) lead.notes.unshift({ id: uid('nota'), at: now, type: 'sistema', text: noteText });
            return lead;
        });

    const registerTradeInLead = (tradeData) =>
        upsertLeadFromContact(
            {
                name: tradeData.name,
                phone: tradeData.phone,
                source: 'Página web',
                interest: 'venta',
                tradeIn: {
                    makeModel: tradeData.makeModel,
                    year: tradeData.year,
                    mileage: tradeData.mileage,
                    condition: tradeData.condition,
                    intent: tradeData.intent
                }
            },
            `Pidió avalúo en la página: ${tradeData.makeModel} ${tradeData.year}, ${tradeData.mileage} km (${tradeData.intent})`
        );

    // ---------- Ventas ----------
    const saveSale = (payload) => {
        const sale = updateCrm((crm) => {
            const idx = crm.sales.findIndex((s) => s.id === payload.id);
            if (idx >= 0) {
                crm.sales[idx] = { ...crm.sales[idx], ...payload };
                return crm.sales[idx];
            }
            const record = { ...payload, id: uid('vta'), createdAt: new Date().toISOString() };
            crm.sales.push(record);
            logActivity(crm, 'venta', `Venta registrada: ${record.vehicleTitle} por ${formatCurrencyMXN(record.price)}`, {
                leadId: record.leadId,
                sellerId: record.sellerId
            });
            return record;
        });
        if (!payload.id && sale.leadId) setLeadStage(sale.leadId, 'vendido');
        return sale;
    };

    const deleteSale = (id) =>
        updateCrm((crm) => {
            crm.sales = crm.sales.filter((s) => s.id !== id);
        });

    // ---------- Datos de ejemplo ----------
    const buildDemoSeed = () => {
        const cfg = getConfig();
        const crm = emptyCrm();
        const today = getTodayDateStr();
        const inv = cfg.inventory || [];
        const lada = phoneKey(cfg.info?.whatsapp || cfg.info?.phone).slice(0, 2) || '55';
        const phone = (n) => `${lada} 0000 00${pad2(n)}`;
        const car = (i) => (inv.length ? inv[i % inv.length] : { id: '', make: 'Auto', model: 'en piso', year: '', price: 0 });
        const title = (v) => `${v.make} ${v.model} ${v.year}`.trim();
        const isoAgo = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
        const days = [0, 1, 2, 3].reduce((acc, i) => {
            acc.push(findNextWorkingDay(i === 0 ? today : addDaysToDateStr(acc[i - 1], 1), 0, cfg));
            return acc;
        }, []);
        const branch = cfg.contact?.branches?.[0];

        crm.sellers = [1, 2, 3].map((n) => ({
            id: `ven_demo_${n}`,
            name: `Vendedor ${n}`,
            role: n === 1 ? 'Gerente de ventas' : 'Asesor de ventas',
            phone: phone(90 + n),
            email: '',
            colorSlot: n - 1,
            active: true,
            days: { 0: false, 1: true, 2: true, 3: true, 4: n !== 3, 5: true, 6: true },
            start: '',
            end: '',
            goal: 4,
            demo: true
        }));

        const appointments = [];
        const add = (l) => {
            const v = l.car === undefined ? null : car(l.car);
            const lead = buildLead({
                id: `pro_demo_${crm.leads.length + 1}`,
                phone: phone(crm.leads.length + 1),
                vehicleId: v?.id || '',
                vehicleTitle: v ? title(v) : '',
                createdAt: isoAgo(l.age),
                updatedAt: isoAgo(Math.min(l.age, l.touched ?? l.age)),
                sellerId: l.seller ? `ven_demo_${l.seller}` : '',
                name: l.name,
                stage: l.stage,
                source: l.source,
                interest: l.interest || 'compra',
                payment: l.payment || '',
                tradeIn: l.tradeIn || null,
                nextAction: l.next || null,
                lostReason: l.lostReason || '',
                notes: (l.notes || []).map((text, i) => ({
                    id: `nota_demo_${crm.leads.length}_${i}`,
                    at: isoAgo((l.touched ?? l.age) + i * 5),
                    type: 'nota',
                    text
                })),
                demo: true
            });
            crm.leads.push(lead);
            (l.apts || []).forEach((a) => {
                const date = days[a.day];
                const rule = cfg.schedule?.days?.[getDayOfWeek(date)] || {};
                const open = timeToMinutes(rule.start) ?? 540;
                const close = timeToMinutes(rule.end) ?? 1080;
                const step = Math.max(15, Number(cfg.schedule?.slotDurationMinutes) || 60);
                const slots = Math.max(1, Math.floor((close - open) / step));
                appointments.push({
                    id: `apt_demo_${appointments.length + 1}`,
                    leadId: lead.id,
                    sellerId: a.unassigned ? '' : lead.sellerId,
                    clientName: lead.name,
                    clientPhone: lead.phone,
                    clientEmail: '',
                    vehicleId: lead.vehicleId,
                    vehicleTitle: lead.vehicleTitle || 'Ver unidades en piso',
                    vehiclePrice: v ? formatCurrencyMXN(v.price) : '',
                    appointmentType: a.type || 'Prueba de Manejo',
                    branchId: branch?.id || '',
                    branchName: branch?.shortName || branch?.name || '',
                    date,
                    time: minutesToTime(open + step * Math.min(slots - 1, a.slot)),
                    status: a.status || 'pending',
                    notes: a.notes || '',
                    source: 'demo',
                    createdAt: isoAgo(l.age)
                });
            });
        };

        add({ name: 'Daniela Robles', stage: 'nuevo', source: 'Página web', car: 0, age: 2, notes: ['Pregunta si aceptan su auto a cuenta.'] });
        add({
            name: 'Ernesto Villaseñor', stage: 'nuevo', source: 'Página web', interest: 'venta', age: 5,
            tradeIn: { makeModel: 'Mazda 3', year: '2019', mileage: '62000', condition: 'Factura original, dos dueños', intent: 'Dar a cuenta por un seminuevo' },
            notes: ['Pidió avalúo desde la página.']
        });
        add({ name: 'Fernanda Aguirre', stage: 'nuevo', source: 'Facebook', car: 5, seller: 2, age: 20, next: { date: today, text: 'Llamar para agendar visita' } });
        add({ name: 'Óscar Medrano', stage: 'contactado', source: 'Instagram', car: 3, seller: 1, age: 50, touched: 26, payment: 'Crédito', next: { date: addDaysToDateStr(today, -1), text: 'Mandar corrida a 48 meses' }, notes: ['Quiere 30% de enganche.'] });
        add({ name: 'Lucía Santillán', stage: 'contactado', source: 'WhatsApp', car: 6, seller: 3, age: 72, touched: 30, next: { date: days[1], text: 'Confirmar si viene el fin de semana' } });
        add({ name: 'Mauricio Cárdenas', stage: 'cita', source: 'Página web', car: 1, seller: 1, age: 30, touched: 8, payment: 'Crédito', apts: [{ day: 0, slot: 2, status: 'confirmed', notes: 'Interesado en crédito a 48 meses.' }] });
        add({ name: 'Valeria Castañeda', stage: 'cita', source: 'Página web', car: 0, seller: 2, age: 28, touched: 10, apts: [{ day: 0, slot: 3, type: 'Prueba + Avalúo Toma a Cuenta', notes: 'Trae su auto para avalúo.' }] });
        add({ name: 'Rodrigo Téllez', stage: 'cita', source: 'Mostrador', car: 2, seller: 3, age: 26, touched: 9, payment: 'Contado', apts: [{ day: 0, slot: 1, status: 'confirmed', type: 'Visita e Inspección Física', notes: 'Viene con su mecánico.' }] });
        add({ name: 'Sofía Hernández', stage: 'cita', source: 'Página web', car: 7, age: 12, apts: [{ day: 0, slot: 4, unassigned: true }] });
        add({ name: 'Gerardo Pineda', stage: 'negociacion', source: 'Recomendado', car: 4, seller: 1, age: 120, touched: 20, payment: 'Crédito', next: { date: today, text: 'Revisar respuesta del banco' }, apts: [{ day: 1, slot: 2, status: 'confirmed', type: 'Trámite de Crédito Automotriz' }], notes: ['Entregó INE y estados de cuenta.'] });
        add({ name: 'Paola Navarrete', stage: 'negociacion', source: 'Facebook', car: 8, seller: 2, age: 96, touched: 22, payment: 'Contado', apts: [{ day: 1, slot: 4 }, { day: 2, slot: 1, status: 'confirmed', type: 'Entrega de unidad' }] });
        add({ name: 'Iván Cordero', stage: 'perdido', source: 'Instagram', car: 9, seller: 3, age: 240, touched: 100, lostReason: 'Compró en otro lote' });
        add({ name: 'Beatriz Lozano', stage: 'contactado', source: 'Mostrador', car: 10, seller: 2, age: 44, touched: 40, apts: [{ day: 3, slot: 3, status: 'confirmed' }] });

        const todayParts = parsePlainDate(today);
        const pastSales = [
            [0, 'Nissan Versa 2019', 225000, 1, 'Contado'], [0, 'Mazda 3 2020', 335000, 2, 'Crédito'], [0, 'Chevrolet Aveo 2020', 189000, 1, 'Crédito'],
            [1, 'Volkswagen Jetta 2018', 265000, 3, 'Crédito'], [1, 'Honda CR-V 2017', 345000, 1, 'Contado'],
            [2, 'Toyota Hilux 2019', 465000, 2, 'Crédito'], [2, 'Kia Rio 2020', 235000, 3, 'Contado'], [2, 'Nissan March 2019', 175000, 2, 'Contado'], [2, 'Mazda CX-3 2018', 295000, 1, 'Crédito'],
            [3, 'Volkswagen Vento 2019', 215000, 1, 'Crédito'],
            [4, 'Ford Figo 2018', 159000, 2, 'Contado'], [4, 'Honda City 2020', 289000, 3, 'Crédito'], [4, 'Renault Duster 2018', 229000, 1, 'Contado'],
            [5, 'Chevrolet Trax 2017', 219000, 3, 'Crédito'], [5, 'Suzuki Swift 2020', 245000, 2, 'Crédito']
        ];
        crm.sales = pastSales.map(([monthsAgo, vehicleTitle, price, seller, payment], i) => {
            const ym = addMonthsToYearMonth(todayParts.year, todayParts.month, -monthsAgo);
            const day = monthsAgo === 0 ? Math.max(1, todayParts.day - i * 3) : 6 + (i % 5) * 4;
            return {
                id: `vta_demo_${i + 1}`,
                date: formatPlainDate({ ...ym, day }),
                vehicleId: '',
                vehicleTitle,
                price,
                clientName: `Cliente ${i + 1}`,
                leadId: '',
                sellerId: `ven_demo_${seller}`,
                payment,
                demo: true
            };
        });

        const lunchDay = days[1];
        crm.blocks = [{ id: 'blq_demo_1', sellerId: 'ven_demo_2', date: lunchDay, allDay: false, start: '14:00', end: '15:00', reason: 'Comida', demo: true }];
        crm.activity = [
            [2, 'prospecto', 'Nuevo prospecto: Daniela Robles (Página web)', 'pro_demo_1'],
            [5, 'prospecto', 'Ernesto Villaseñor pidió un avalúo en la página', 'pro_demo_2'],
            [8, 'cita', 'Mauricio Cárdenas confirmó su cita', 'pro_demo_6'],
            [12, 'cita', 'Sofía Hernández agendó en la página', 'pro_demo_9'],
            [20, 'etapa', 'Gerardo Pineda pasó a Negociación', 'pro_demo_10']
        ].map(([h, type, text, leadId], i) => ({ id: `act_demo_${i}`, at: isoAgo(h), type, text, leadId, demo: true }));

        return { crm, appointments };
    };

    const hasDemoData = () => {
        const crm = getCrm();
        return (
            [...crm.sellers, ...crm.leads, ...crm.sales].some((r) => r.demo) ||
            getAppointments().some((a) => a.source === 'demo')
        );
    };

    const clearDemoData = () => {
        updateCrm((crm) => {
            ['sellers', 'leads', 'sales', 'blocks', 'activity'].forEach((key) => {
                crm[key] = crm[key].filter((r) => !r.demo);
            });
            const sellerIds = new Set(crm.sellers.map((s) => s.id));
            crm.leads.forEach((l) => {
                if (l.sellerId && !sellerIds.has(l.sellerId)) l.sellerId = '';
            });
        });
        const ids = new Set(getCrm().sellers.map((s) => s.id));
        saveAppointments(
            getAppointments()
                .filter((a) => a.source !== 'demo')
                .map((a) => (a.sellerId && !ids.has(a.sellerId) ? { ...a, sellerId: '' } : a))
        );
    };

    // ---------- Respaldo y deshacer ----------
    const SNAPSHOT_KEYS = [STORAGE_KEY, APPOINTMENTS_STORAGE_KEY, CRM_STORAGE_KEY];
    const takeSnapshot = () => SNAPSHOT_KEYS.map((k) => window.localStorage.getItem(k));
    const restoreSnapshot = (snap) => {
        SNAPSHOT_KEYS.forEach((k, i) => {
            if (snap[i] === null || snap[i] === undefined) window.localStorage.removeItem(k);
            else window.localStorage.setItem(k, snap[i]);
        });
    };

    const exportBackup = () =>
        JSON.stringify(
            { tipo: 'respaldo-lote', version: 1, fecha: new Date().toISOString(), config: getConfig(), appointments: getAppointments(), crm: getCrm() },
            null,
            2
        );

    const importBackup = (text) => {
        let data = null;
        try {
            data = JSON.parse(text);
        } catch (_) {
            throw new Error('Ese archivo no es un respaldo válido.');
        }
        if (data?.tipo !== 'respaldo-lote' || !isPlainObject(data.crm) || !Array.isArray(data.appointments) || !isPlainObject(data.config)) {
            throw new Error('Ese archivo no es un respaldo de este panel.');
        }
        const before = takeSnapshot();
        if (!(saveConfig(data.config) && saveAppointments(data.appointments) && saveCrm(data.crm))) {
            restoreSnapshot(before);
            throw new Error('El respaldo no cabe en este navegador. No se cambió nada.');
        }
    };

    // ---------- Enlaces públicos (los que quiera el lote) ----------
    const LINK_NAMES = [
        [/facebook\.com|fb\.(com|me|watch)/, 'Facebook'],
        [/instagram\.com/, 'Instagram'],
        [/tiktok\.com/, 'TikTok'],
        [/youtube\.com|youtu\.be/, 'YouTube'],
        [/wa\.me|whatsapp\.com/, 'WhatsApp'],
        [/threads\.(net|com)/, 'Threads'],
        [/(^|\.)x\.com|twitter\.com/, 'X'],
        [/linkedin\.com/, 'LinkedIn'],
        [/t\.me|telegram\.me/, 'Telegram'],
        [/pinterest\./, 'Pinterest'],
        [/mercadolibre\.com|mercadolibre\.com\.mx/, 'Mercado Libre'],
        [/kavak\.com/, 'Kavak'],
        [/seminuevos\.com/, 'Seminuevos.com'],
        [/autocosmos\./, 'Autocosmos'],
        [/linktr\.ee/, 'Linktree'],
        [/waze\.com/, 'Waze'],
        [/maps\.app\.goo\.gl|google\.[a-z.]+\/maps|maps\.google\./, 'Google Maps']
    ];

    /** Acepta http(s), mailto y tel; agrega https:// si falta. Devuelve '' si no es un enlace seguro. */
    const normalizeLinkUrl = (raw) => {
        const text = String(raw || '').trim();
        if (!text || text === '#') return '';
        if (/^(mailto|tel):\S+$/i.test(text)) return text;
        const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
        try {
            const url = new URL(candidate);
            if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return '';
            return url.toString();
        } catch (_) {
            return '';
        }
    };

    const detectLinkLabel = (raw) => {
        const url = normalizeLinkUrl(raw);
        if (!url) return '';
        if (/^mailto:/i.test(url)) return 'Correo';
        if (/^tel:/i.test(url)) return 'Teléfono';
        const { hostname, pathname } = new URL(url);
        const hit = LINK_NAMES.find(([rx]) => rx.test(hostname) || rx.test(hostname + pathname));
        if (hit) return hit[1];
        const base = hostname.replace(/^www\./, '').split('.')[0];
        return base.charAt(0).toUpperCase() + base.slice(1);
    };

    const getLinks = (configObj = null) => {
        const info = (configObj || getConfig()).info || {};
        if (Array.isArray(info.links)) return info.links;
        const socials = info.socials || {};
        return [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube']]
            .filter(([key]) => normalizeLinkUrl(socials[key]))
            .map(([key, label]) => ({ id: `red-${key}`, label, url: socials[key], visible: true }));
    };

    const getPublicLinks = (configObj = null) =>
        getLinks(configObj)
            .filter((l) => l.visible !== false)
            .map((l) => ({ label: l.label || detectLinkLabel(l.url), url: normalizeLinkUrl(l.url) }))
            .filter((l) => l.url && l.label);

    const getAppointments = () => {
        ensureSeeded();
        try {
            const parsed = JSON.parse(window.localStorage.getItem(APPOINTMENTS_STORAGE_KEY) || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (err) {
            console.warn('Error leyendo citas:', err);
            return [];
        }
    };

    const saveAppointments = (list) => {
        try {
            const clean = Array.isArray(list) ? deepClone(list) : [];
            clean.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
            window.localStorage.setItem(APPOINTMENTS_STORAGE_KEY, JSON.stringify(clean));
            window.localStorage.setItem(SEEDED_FLAG_KEY, '1');
            window.dispatchEvent(new CustomEvent('dealerAppointmentsUpdated', { detail: clean }));
            return true;
        } catch (err) {
            console.error('Error guardando citas:', err);
            return false;
        }
    };

    /**
     * Horarios de un día. Con vendedores activos, cada horario tiene tantos lugares como vendedores libres;
     * con options.sellerId se consulta la agenda de esa persona. Sin vendedores, hay un lugar por horario.
     */
    const getDaySlots = (dateStr, options = {}) => {
        const cfg = options.config || getConfig();
        const schedule = cfg.schedule || DEFAULT_SCHEDULE;
        const duration = Math.max(15, Number(schedule.slotDurationMinutes) || 60);
        const leadTime = options.ignoreLeadTime ? 0 : Math.max(0, Number(schedule.leadTimeMinutes) || 0);

        const todayStr = getTodayDateStr();
        const isPastDay = dateStr < todayStr;
        const isToday = dateStr === todayStr;
        const nowMins = getCurrentMinutesOfDay();

        const isBlockedDate = (schedule.blockedDates || []).includes(dateStr);
        const dow = getDayOfWeek(dateStr);
        const dayRule = schedule.days?.[dow] || schedule.days?.[String(dow)];

        if (!dayRule || !dayRule.enabled) {
            return { closed: true, reason: 'closed_day', slots: [], availableCount: 0 };
        }
        if (isBlockedDate) {
            return { closed: true, reason: 'blocked_date', slots: [], availableCount: 0 };
        }

        const startMins = timeToMinutes(dayRule.start);
        const endMins = timeToMinutes(dayRule.end);
        if (startMins === null || endMins === null || endMins <= startMins) {
            return { closed: true, reason: 'invalid_hours', slots: [], availableCount: 0 };
        }

        const breakStartMins = dayRule.breakStart ? timeToMinutes(dayRule.breakStart) : null;
        const breakEndMins = dayRule.breakEnd ? timeToMinutes(dayRule.breakEnd) : null;
        const hasBreak =
            breakStartMins !== null && breakEndMins !== null && breakEndMins > breakStartMins;

        const manualBlockedForDay = schedule.blockedSlots?.[dateStr] || [];
        const branchFilter = options.branchId || '';
        const crm = options.crm || getCrm();
        const sellers = crm.sellers.filter(
            (s) => s.active !== false && (!branchFilter || !s.branchId || s.branchId === branchFilter)
        );

        const activeAppointments = (options.appointments || getAppointments()).filter((apt) => {
            if (apt.date !== dateStr || !isActiveApt(apt)) return false;
            if (options.excludeAppointmentId && apt.id === options.excludeAppointmentId) return false;
            if (branchFilter && apt.branchId && apt.branchId !== branchFilter) return false;
            return true;
        });

        const slots = [];
        for (let t = startMins; t + duration <= endMins; t += duration) {
            if (hasBreak && t < breakEndMins && t + duration > breakStartMins) {
                continue;
            }
            const timeStr = minutesToTime(t);
            const overlapping = activeAppointments.filter((a) => {
                const m = timeToMinutes(a.time);
                return m !== null && m < t + duration && m + duration > t;
            });
            const lotBlocked = blocksAt(crm.blocks, '', dateStr, t, t + duration).some((b) => !b.sellerId);
            const isManuallyBlocked = manualBlockedForDay.includes(timeStr) || lotBlocked;
            const isPastSlot = isPastDay || (isToday && t < nowMins + leadTime);

            const working = sellers.filter((s) => sellerWorksAt(s, dateStr, t, t + duration, crm.blocks));
            const freeSellers = working.filter((s) => !overlapping.some((a) => a.sellerId === s.id));
            const unassigned = overlapping.filter((a) => !sellers.some((s) => s.id === a.sellerId)).length;

            let bookedApt = overlapping[0] || null;
            let free;
            let offDuty = false;
            if (options.sellerId) {
                bookedApt = overlapping.find((a) => a.sellerId === options.sellerId) || null;
                free = freeSellers.some((s) => s.id === options.sellerId) ? 1 : 0;
                offDuty = !free && !bookedApt;
            } else if (sellers.length === 0) {
                free = overlapping.length > 0 ? 0 : 1;
            } else {
                free = Math.max(0, freeSellers.length - unassigned);
                offDuty = working.length === 0 && overlapping.length === 0;
            }

            let status = 'available';
            if (isManuallyBlocked) status = 'blocked';
            else if (offDuty) status = 'off';
            else if (free <= 0) status = 'booked';
            else if (isPastSlot) status = 'past';

            slots.push({
                time: timeStr,
                label: formatTime12h(timeStr),
                status,
                available: status === 'available',
                appointment: bookedApt,
                freeSellerIds: freeSellers.map((s) => s.id),
                free
            });
        }

        return {
            closed: false,
            reason: null,
            slots,
            availableCount: slots.filter((s) => s.available).length
        };
    };

    const findNextAvailableDate = (startDateStr = null, maxDays = 45, branchId = '') => {
        let cursor = startDateStr || getTodayDateStr();
        const shared = { branchId, config: getConfig(), crm: getCrm(), appointments: getAppointments() };
        for (let i = 0; i < maxDays; i++) {
            const info = getDaySlots(cursor, shared);
            if (!info.closed && info.availableCount > 0) {
                return cursor;
            }
            cursor = addDaysToDateStr(cursor, 1);
        }
        return startDateStr || getTodayDateStr();
    };

    /** Choques reales (mismo vendedor o mismo auto a la misma hora) y avisos (fuera de horario, bloqueos). */
    const checkAppointment = (draft, excludeId = '') => {
        const errors = [];
        const warnings = [];
        const cfg = getConfig();
        const crm = getCrm();
        const duration = Math.max(15, Number(cfg.schedule?.slotDurationMinutes) || 60);
        const start = timeToMinutes(draft.time);
        if (!draft.date || start === null) {
            return { errors: ['Elige una fecha y una hora.'], warnings };
        }
        if (!isActiveApt(draft)) return { errors, warnings };

        const when = `${formatTime12h(draft.time)} del ${formatHumanDateEs(draft.date, true)}`;
        const seller = crm.sellers.find((s) => s.id === draft.sellerId);
        getAppointments().forEach((a) => {
            if (a.id === excludeId || a.date !== draft.date || !isActiveApt(a)) return;
            const m = timeToMinutes(a.time);
            if (m === null || !(m < start + duration && m + duration > start)) return;
            if (seller && a.sellerId === seller.id) {
                errors.push(`${seller.name} ya tiene cita con ${a.clientName} a las ${formatTime12h(a.time)}. Cambia la hora o el vendedor.`);
            } else if (draft.vehicleId && a.vehicleId === draft.vehicleId) {
                errors.push(`${a.vehicleTitle} ya está reservado con ${a.clientName} a las ${formatTime12h(a.time)}.`);
            } else if (crm.sellers.length === 0 && (!draft.branchId || !a.branchId || a.branchId === draft.branchId)) {
                errors.push(`El horario ${when} ya está reservado para ${a.clientName}.`);
            }
        });

        const rule = cfg.schedule?.days?.[getDayOfWeek(draft.date)];
        const outside =
            !rule?.enabled || start < (timeToMinutes(rule.start) ?? 0) || start + duration > (timeToMinutes(rule.end) ?? 1440);
        if ((cfg.schedule?.blockedDates || []).includes(draft.date)) warnings.push('Ese día está bloqueado para todo el lote.');
        else if (outside) warnings.push('Queda fuera del horario de atención.');
        if (seller) {
            const block = blocksAt(crm.blocks, seller.id, draft.date, start, start + duration)[0];
            if (block) warnings.push(`${seller.name} tiene bloqueado ese horario${block.reason ? ` (${block.reason})` : ''}.`);
            else if (!outside && !sellerWorksAt(seller, draft.date, start, start + duration, crm.blocks)) {
                warnings.push(`${seller.name} no trabaja en ese horario.`);
            }
        }
        return { errors, warnings };
    };

    const pickSellerForSlot = (slot, date, phone) => {
        const crm = getCrm();
        if (!crm.settings.autoAssign || !slot?.freeSellerIds?.length) return '';
        const owner = findLeadByPhone(crm, phone)?.sellerId;
        if (owner && slot.freeSellerIds.includes(owner)) return owner;
        const apts = getAppointments().filter(isActiveApt);
        const load = (id) => [
            apts.filter((a) => a.sellerId === id && a.date === date).length,
            crm.leads.filter((l) => l.sellerId === id && !CLOSED_STAGES.includes(l.stage)).length
        ];
        return [...slot.freeSellerIds].sort((a, b) => {
            const [a1, a2] = load(a);
            const [b1, b2] = load(b);
            return a1 - b1 || a2 - b2;
        })[0];
    };

    const createAppointment = (payload) => {
        const date = String(payload.date || '').trim();
        const time = String(payload.time || '').trim();
        if (!date || !time) {
            throw new Error('Selecciona una fecha y un horario válidos.');
        }

        let sellerId = String(payload.sellerId || '').trim();
        if (payload.allowOverride) {
            const { errors } = checkAppointment({ ...payload, date, time });
            if (errors.length) throw new Error(errors[0]);
        } else {
            const dayInfo = getDaySlots(date, { branchId: payload.branchId || '' });
            if (dayInfo.closed) {
                throw new Error('El día seleccionado no tiene citas disponibles.');
            }
            const targetSlot = dayInfo.slots.find((s) => s.time === time);
            if (!targetSlot || !targetSlot.available) {
                throw new Error('Ese horario acaba de ocuparse o no está disponible. Elige otro.');
            }
            if (payload.vehicleId) {
                const clash = getAppointments().some(
                    (a) => a.date === date && a.time === time && a.vehicleId === payload.vehicleId && isActiveApt(a)
                );
                if (clash) throw new Error('Ese auto ya tiene una cita a esa hora. Elige otro horario.');
            }
            if (!sellerId) sellerId = pickSellerForSlot(targetSlot, date, payload.clientPhone);
        }

        const newApt = {
            id: uid('apt'),
            leadId: '',
            sellerId,
            clientName: String(payload.clientName || '').trim(),
            clientPhone: String(payload.clientPhone || '').trim(),
            clientEmail: String(payload.clientEmail || '').trim(),
            vehicleId: String(payload.vehicleId || '').trim(),
            vehicleTitle: String(payload.vehicleTitle || 'Ver unidades disponibles en piso').trim(),
            vehiclePrice: String(payload.vehiclePrice || '').trim(),
            appointmentType: String(payload.appointmentType || 'Prueba de Manejo').trim(),
            branchId: String(payload.branchId || '').trim(),
            branchName: String(payload.branchName || '').trim(),
            date,
            time,
            status: payload.status || 'pending',
            notes: String(payload.notes || '').trim(),
            source: payload.source || 'web',
            createdAt: new Date().toISOString()
        };

        const lead = upsertLeadFromContact(
            {
                leadId: payload.leadId,
                name: newApt.clientName,
                phone: newApt.clientPhone,
                vehicleId: newApt.vehicleId,
                vehicleTitle: newApt.vehicleTitle,
                sellerId,
                stage: 'cita',
                source: newApt.source === 'web' ? 'Página web' : 'Mostrador'
            },
            `${newApt.source === 'web' ? 'Agendó en la página' : 'Cita agendada'}: ${newApt.appointmentType}, ${formatHumanDateEs(date, true)} ${formatTime12h(time)}`
        );
        newApt.leadId = lead.id;

        if (!saveAppointments([...getAppointments(), newApt])) {
            throw new Error('No se pudo guardar la cita en este navegador.');
        }
        return newApt;
    };

    const updateAppointment = (id, patch) => {
        const list = getAppointments();
        const idx = list.findIndex((a) => a.id === id);
        if (idx === -1) throw new Error('Cita no encontrada.');

        const current = list[idx];
        const next = { ...current, ...patch };
        const moved = ['date', 'time', 'sellerId', 'vehicleId', 'branchId'].some((k) => (next[k] || '') !== (current[k] || ''));
        if (isActiveApt(next) && (moved || !isActiveApt(current))) {
            const { errors } = checkAppointment(next, id);
            if (errors.length) throw new Error(errors[0]);
        }

        list[idx] = next;
        if (!saveAppointments(list)) throw new Error('No se pudo guardar la cita en este navegador.');

        const statusText = { confirmed: 'Cita confirmada', completed: 'Asistió a su cita', noshow: 'No llegó a su cita', cancelled: 'Cita cancelada' };
        if (next.leadId && next.status !== current.status && statusText[next.status]) {
            addLeadNote(next.leadId, {
                type: 'sistema',
                text: `${statusText[next.status]}: ${formatHumanDateEs(next.date, true)} ${formatTime12h(next.time)}`
            });
        }
        return next;
    };

    const deleteAppointment = (id) => {
        const next = getAppointments().filter((a) => a.id !== id);
        saveAppointments(next);
        return true;
    };

    const toggleBlockedDate = (dateStr) => {
        const cfg = getConfig();
        if (!cfg.schedule) cfg.schedule = deepClone(DEFAULT_SCHEDULE);
        if (!Array.isArray(cfg.schedule.blockedDates)) cfg.schedule.blockedDates = [];
        const idx = cfg.schedule.blockedDates.indexOf(dateStr);
        let blocked = false;
        if (idx >= 0) {
            cfg.schedule.blockedDates.splice(idx, 1);
            blocked = false;
        } else {
            cfg.schedule.blockedDates.push(dateStr);
            blocked = true;
        }
        saveConfig(cfg);
        return blocked;
    };

    const toggleBlockedSlot = (dateStr, timeStr) => {
        const cfg = getConfig();
        if (!cfg.schedule) cfg.schedule = deepClone(DEFAULT_SCHEDULE);
        if (!isPlainObject(cfg.schedule.blockedSlots)) cfg.schedule.blockedSlots = {};
        const dayArr = Array.isArray(cfg.schedule.blockedSlots[dateStr])
            ? cfg.schedule.blockedSlots[dateStr]
            : [];
        const idx = dayArr.indexOf(timeStr);
        let blocked = false;
        if (idx >= 0) {
            dayArr.splice(idx, 1);
            blocked = false;
        } else {
            dayArr.push(timeStr);
            blocked = true;
        }
        if (dayArr.length === 0) {
            delete cfg.schedule.blockedSlots[dateStr];
        } else {
            cfg.schedule.blockedSlots[dateStr] = dayArr;
        }
        saveConfig(cfg);
        return blocked;
    };

    // ==========================================
    // WHATSAPP MESSAGE BUILDERS (DEALER & 1-CLICK TO CLIENT)
    // ==========================================
    /** Enlace público a la ficha; vacío si la página se abrió desde un archivo local. */
    const buildVehicleUrl = (vehicleId) => {
        const u = new URL(window.location.href);
        if (!/^https?:$/.test(u.protocol)) return '';
        u.pathname = u.pathname.replace(/admin(\.html)?$/i, '');
        u.search = '';
        u.searchParams.set('auto', vehicleId);
        u.hash = '';
        return u.toString();
    };

    /** Mensajes de seguimiento al prospecto. */
    const buildLeadWhatsAppUrl = (lead, template, vehicle = null, sellerName = '', configObj = null) => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const firstName = String(lead.name || '').trim().split(/\s+/)[0] || '';
        const who = sellerName ? `soy ${sellerName} de *${dealerName}*` : `te escribimos de *${dealerName}*`;
        const auto = vehicle ? `${vehicle.make} ${vehicle.model} ${vehicle.year}` : lead.vehicleTitle;
        const lines = {
            contacto: [
                `Hola ${firstName}, ${who}.`,
                lead.interest === 'venta' && lead.tradeIn?.makeModel
                    ? `Recibimos los datos de tu *${lead.tradeIn.makeModel} ${lead.tradeIn.year || ''}*. ¿Cuándo puedes traerlo para revisarlo contigo?`
                    : auto
                      ? `Vimos que te interesa el *${auto}*. ¿Te gustaría venir a verlo o prefieres que te mande más detalles?`
                      : '¿Qué auto estás buscando? Con gusto te ayudamos.'
            ],
            ficha: vehicle
                ? [
                      `Hola ${firstName}, te comparto la información del *${auto}*:`,
                      `Precio de contado: ${formatCurrencyMXN(vehicle.price)} MXN`,
                      `Kilometraje: ${formatMileageKm(vehicle.mileage)}`,
                      `Transmisión: ${vehicle.transmission}`,
                      buildVehicleUrl(vehicle.id),
                      '¿Quieres apartar una cita para verlo?'
                  ]
                : [`Hola ${firstName}, ¿qué auto te interesa? Te mando su ficha.`],
            seguimiento: [
                `Hola ${firstName}, ${who}.`,
                `¿Pudiste pensar lo ${auto ? `del *${auto}*` : 'de tu próximo auto'}? Si tienes dudas de precio, crédito o papeles, aquí te ayudo.`
            ],
            cita: [
                `Hola ${firstName}, ${who}.`,
                `¿Qué día te queda bien para ver ${auto ? `el *${auto}*` : 'los autos que tenemos en piso'}?`,
                cfg.info?.address ? `Estamos en ${cfg.info.address}` : ''
            ]
        }[template] || [`Hola ${firstName}, ${who}.`];
        const digits = normalizeClientWaNumber(lead.phone);
        return `https://wa.me/${digits}?text=${encodeURIComponent(lines.filter(Boolean).join('\n'))}`;
    };

    /** Agenda del día para el propio vendedor. */
    const buildSellerAgendaWhatsAppUrl = (seller, dateStr) => {
        const apts = getAppointments().filter((a) => a.sellerId === seller.id && a.date === dateStr && isActiveApt(a));
        const lines = [
            `Hola ${seller.name}, esta es tu agenda del ${formatHumanDateEs(dateStr)}:`,
            '',
            ...(apts.length
                ? apts.map((a) => `• ${formatTime12h(a.time)}: ${a.clientName} (${a.clientPhone}), ${a.vehicleTitle}, ${a.appointmentType}`)
                : ['No tienes citas ese día.'])
        ];
        return `https://wa.me/${normalizeClientWaNumber(seller.phone)}?text=${encodeURIComponent(lines.join('\n'))}`;
    };

    /** Archivo .ics para Google Calendar, Outlook o el calendario del celular. */
    const buildIcs = (apts, calendarName) => {
        const cfg = getConfig();
        const duration = Math.max(15, Number(cfg.schedule?.slotDurationMinutes) || 60);
        const sellers = getSellers();
        const esc = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
        const stamp = (date, mins) => `${date.replace(/-/g, '')}T${minutesToTime(Math.min(mins, 1439)).replace(':', '')}00`;
        const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
        const events = apts.flatMap((a) => {
            const start = timeToMinutes(a.time);
            if (start === null) return [];
            const seller = sellers.find((s) => s.id === a.sellerId);
            const branch = (cfg.contact?.branches || []).find((b) => b.id === a.branchId);
            return [
                'BEGIN:VEVENT',
                `UID:${a.id}@citas`,
                `DTSTAMP:${now}`,
                `DTSTART:${stamp(a.date, start)}`,
                `DTEND:${stamp(a.date, start + duration)}`,
                `SUMMARY:${esc(`${a.appointmentType}: ${a.clientName}`)}`,
                `DESCRIPTION:${esc([a.vehicleTitle, a.clientPhone, seller ? `Atiende: ${seller.name}` : '', a.notes].filter(Boolean).join('\n'))}`,
                `LOCATION:${esc(branch?.address || cfg.info?.address)}`,
                `STATUS:${a.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED'}`,
                'END:VEVENT'
            ];
        });
        // RFC 5545: máximo 75 octetos por línea
        const fold = (line) => {
            const out = [];
            let current = '';
            for (const ch of line) {
                if (new TextEncoder().encode(current + ch).length > 73) {
                    out.push(current);
                    current = ' ';
                }
                current += ch;
            }
            return [...out, current].join('\r\n');
        };
        return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CRM Lote//ES', `X-WR-CALNAME:${esc(calendarName)}`, ...events, 'END:VCALENDAR', '']
            .map(fold)
            .join('\r\n');
    };

    const buildVehicleWhatsAppUrl = (vehicle, configObj = null, mode = 'inquiry') => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const targetWa = cfg.info?.whatsapp || '525554829100';
        const priceStr = formatCurrencyMXN(vehicle.price);
        const kmStr = formatMileageKm(vehicle.mileage);
        const quote = calculateFinancingQuote(vehicle.price, null, null, cfg.financing);

        const shareUrl = (() => {
            try {
                return buildVehicleUrl(vehicle.id);
            } catch (_) {
                return '';
            }
        })();

        const actionIntro =
            mode === 'reserve'
                ? `Hola *${dealerName}*, me interesa *apartar / cotizar* esta unidad de su inventario:`
                : `Hola *${dealerName}*, solicito informes sobre este vehículo de su catálogo web:`;

        const lines = [
            actionIntro,
            '',
            `🚘 *Unidad:* ${vehicle.make} ${vehicle.model} ${vehicle.version || ''} (${vehicle.year})`.replace(/\s+/g, ' '),
            `💰 *Precio de contado:* ${priceStr} MXN`,
            `📊 *Mensualidad estimada:* Desde ${formatCurrencyMXN(quote.monthlyPayment)}/mes`,
            `🛣️ *Kilometraje:* ${kmStr}`,
            `⚙️ *Transmisión:* ${vehicle.transmission} · ${vehicle.fuel}`,
            shareUrl ? `🔗 *Ficha:* ${shareUrl}` : '',
            '',
            '¿Sigue disponible para verla en sucursal o iniciar trámite?'
        ].filter(Boolean);

        return buildWaUrl(targetWa, lines.join('\n'));
    };

    const buildFinancingWhatsAppUrl = (vehicle, quote, configObj = null) => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const targetWa = cfg.info?.whatsapp || '525554829100';

        const lines = [
            `Hola *${dealerName}*, quiero solicitar una *Pre-Aprobación de Crédito Automotriz* con esta corrida del simulador:`,
            '',
            `🚘 *Vehículo:* ${vehicle.make} ${vehicle.model} ${vehicle.version || ''} (${vehicle.year})`.replace(/\s+/g, ' '),
            `💵 *Precio unidad:* ${formatCurrencyMXN(quote.price)} MXN`,
            `💳 *Enganche (${quote.downPaymentPercent}%):* ${formatCurrencyMXN(quote.downPayment)} MXN`,
            `🏦 *Monto a financiar:* ${formatCurrencyMXN(quote.amountToFinance)} MXN`,
            `⏱️ *Plazo elegido:* ${quote.termMonths} meses`,
            `📊 *Mensualidad estimada:* ${formatCurrencyMXN(quote.monthlyPayment)} MXN/mes`,
            '',
            '¿Qué requisitos necesito enviar para pre-aprobar mi crédito?'
        ];

        return buildWaUrl(targetWa, lines.join('\n'));
    };

    const buildTradeInWhatsAppUrl = (tradeData, configObj = null) => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const targetWa = cfg.info?.whatsapp || '525554829100';

        const lines = [
            `Hola *${dealerName}*, quiero valuar mi auto para *${tradeData.intent || 'Venta o Toma a Cuenta'}*:`,
            '',
            `🚗 *Marca y Modelo:* ${tradeData.makeModel}`,
            `📅 *Año:* ${tradeData.year}`,
            `🛣️ *Kilometraje aprox.:* ${tradeData.mileage} km`,
            `📋 *Versión y Estado:* ${tradeData.condition}`,
            `👤 *Propietario:* ${tradeData.name}`,
            tradeData.phone ? `📞 *Teléfono:* ${tradeData.phone}` : '',
            '',
            '¿Me apoyan con una pre-valuación y horario para diagnóstico físico?'
        ].filter(Boolean);

        return buildWaUrl(targetWa, lines.join('\n'));
    };

    const buildDealerBookingWhatsAppUrl = (apt, configObj = null) => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const branches = cfg.contact?.branches || [];
        const branchObj = branches.find((b) => b.id === apt.branchId);
        const targetWa = branchObj?.whatsapp || cfg.info?.whatsapp || '525554829100';

        const pricePart = apt.vehiclePrice ? ` (${apt.vehiclePrice})` : '';
        const lines = [
            `Hola *${dealerName}*, acabo de agendar una cita en su calendario en línea:`,
            '',
            `📅 *Fecha:* ${formatHumanDateEs(apt.date)}`,
            `⏰ *Horario:* ${formatTime12h(apt.time)}`,
            `🔑 *Motivo:* ${apt.appointmentType || 'Prueba de Manejo'}`,
            `🚘 *Vehículo de interés:* ${apt.vehicleTitle}${pricePart}`,
            apt.branchName ? `📍 *Sucursal:* ${apt.branchName}` : '',
            `👤 *Cliente:* ${apt.clientName}`,
            `📞 *Teléfono:* ${apt.clientPhone}`,
            apt.notes ? `📝 *Notas:* ${apt.notes}` : '',
            '',
            'Quedo atento(a) a la confirmación de mi visita. ¡Gracias!'
        ].filter(Boolean);

        return buildWaUrl(targetWa, lines.join('\n'));
    };

    const buildClientWhatsAppUrl = (apt, templateType = 'confirm', configObj = null) => {
        const cfg = configObj || getConfig();
        const dealerName = cfg.info?.name || 'Seminuevos';
        const branches = cfg.contact?.branches || [];
        const branchObj = branches.find((b) => b.id === apt.branchId);
        const address = branchObj?.address || cfg.info?.address || '';
        const clientDigits = normalizeClientWaNumber(apt.clientPhone);
        const dateHuman = formatHumanDateEs(apt.date);
        const timeHuman = formatTime12h(apt.time);
        const pricePart = apt.vehiclePrice ? ` (${apt.vehiclePrice})` : '';

        let msg = '';
        if (templateType === 'reminder') {
            msg = [
                `Hola *${apt.clientName}*, te saludamos de *${dealerName}* 🚘.`,
                '',
                'Te recordamos tu cita programada para ver y probar tu próximo auto:',
                `📅 *Fecha:* ${dateHuman}`,
                `⏰ *Hora:* ${timeHuman}`,
                `🔑 *Tipo:* ${apt.appointmentType || 'Prueba de Manejo'}`,
                `🚘 *Unidad:* ${apt.vehicleTitle}${pricePart}`,
                address ? `📍 *Ubicación:* ${address}` : '',
                '',
                'Tendremos la unidad lista para ti. Respóndenos *"Confirmado"* o avísanos si deseas reprogramar.'
            ]
                .filter(Boolean)
                .join('\n');
        } else {
            msg = [
                `Hola *${apt.clientName}*, te saludamos de *${dealerName}* 🚘.`,
                '',
                'Tu cita ha quedado *CONFIRMADA* en nuestra agenda:',
                `📅 *Fecha:* ${dateHuman}`,
                `⏰ *Hora:* ${timeHuman}`,
                `🔑 *Tipo:* ${apt.appointmentType || 'Prueba de Manejo'}`,
                `🚘 *Unidad:* ${apt.vehicleTitle}${pricePart}`,
                address ? `📍 *Ubicación:* ${address}` : '',
                '',
                '¡Será un gusto recibirte en piso! Recuerda traer tu licencia vigente para la prueba de manejo.'
            ]
                .filter(Boolean)
                .join('\n');
        }

        const encoded = encodeURIComponent(msg);
        return clientDigits ? `https://wa.me/${clientDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
    };

    window.DealerDataService = {
        SCOPE_ID,
        STORAGE_KEY,
        APPOINTMENTS_STORAGE_KEY,
        AUTH_SESSION_KEY,
        DAYS_ES_LONG,
        DAYS_ES_SHORT,
        MONTHS_ES_LONG,
        MONTHS_ES_SHORT,
        getTodayDateStr,
        parsePlainDate,
        formatPlainDate,
        addDaysToDateStr,
        addMonthsToYearMonth,
        getDaysInMonth,
        getDayOfWeek,
        formatHumanDateEs,
        timeToMinutes,
        minutesToTime,
        formatTime12h,
        formatCurrencyMXN,
        formatMileageKm,
        calculateFinancingQuote,
        normalizeVehicleRecord,
        getDefaultConfig,
        hasCustomChanges,
        getConfig,
        saveConfig,
        resetConfig,
        normalizeWaNumber,
        normalizeClientWaNumber,
        normalizeTelHref,
        buildWaUrl,
        extractIframeSrc,
        exportAsJsFile,
        getAppointments,
        saveAppointments,
        CRM_STORAGE_KEY,
        LEAD_STAGES,
        CLOSED_STAGES,
        phoneKey,
        isActiveApt,
        getCrm,
        updateCrm,
        logActivity,
        getSellers,
        saveSeller,
        deleteSeller,
        sellerWorksAt,
        saveBlock,
        deleteBlock,
        saveLead,
        addLeadNote,
        setLeadStage,
        deleteLead,
        registerTradeInLead,
        saveSale,
        deleteSale,
        hasDemoData,
        clearDemoData,
        takeSnapshot,
        restoreSnapshot,
        exportBackup,
        importBackup,
        normalizeLinkUrl,
        detectLinkLabel,
        getLinks,
        getPublicLinks,
        checkAppointment,
        buildVehicleUrl,
        buildLeadWhatsAppUrl,
        buildSellerAgendaWhatsAppUrl,
        buildIcs,
        getDaySlots,
        findNextAvailableDate,
        createAppointment,
        updateAppointment,
        deleteAppointment,
        toggleBlockedDate,
        toggleBlockedSlot,
        buildVehicleWhatsAppUrl,
        buildFinancingWhatsAppUrl,
        buildTradeInWhatsAppUrl,
        buildDealerBookingWhatsAppUrl,
        buildClientWhatsAppUrl
    };
})();
