/* webgis-tools.js - Tahap 2: seleksi/identify, pencarian, tabel atribut (+ekspor), pengukuran.
   Bergantung pada webgis.js (window.WebGIS), map, dan layersList. */
(function () {
    'use strict';
    var W = window.WebGIS, $ = W.$, h = W.h, esc = W.esc, toast = W.toast, fit = W.fit, view = W.view, vecLayers = W.vecLayers;
    var fmtN = function (n, d) { return n.toLocaleString('id-ID', { maximumFractionDigits: d == null ? 2 : d }); };
    var PRJ = { projection: 'EPSG:3857' };
    var mode = null, panelKind = null;
    function panel(kind, title, node) {
        panelKind = kind; $('#rp-title').textContent = title;
        var b = $('#rp-body'); b.innerHTML = ''; if (typeof node === 'string') b.innerHTML = node; else b.appendChild(node);
        $('#rpanel').classList.add('open'); return b;
    }
    function confirmBox(msg, ok) {
        return new Promise(function (res) {
            var m = h('div', 'modal', '<div class="mbox" role="dialog"><p>' + esc(msg) + '</p><div class="mact"><button class="btn ghost">Batal</button><button class="btn">' + esc(ok || 'Hapus') + '</button></div></div>');
            document.body.appendChild(m);
            var b = m.querySelectorAll('button');
            b[0].onclick = function () { m.remove(); res(false); };
            b[1].onclick = function () { m.remove(); res(true); }; b[1].focus();
        });
    }
    function copy(text) {
        var done = function () { toast('Disalin: ' + text, 'ok'); };
        if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(done, function () { toast('Gagal menyalin ke clipboard.', 'err'); }); return; }
        var t = h('textarea'); t.value = text; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); done(); } catch (e) { toast('Gagal menyalin ke clipboard.', 'err'); }
        t.remove();
    }
    function fname(f) { var p = f.getProperties(); return p.Nama || p.NAMOBJ || ('Objek ' + (p.id || '')); }
    function keysOf(l) { return Object.keys(l.get('fieldAliases') || {}); }
    function hidden(l, k) { return (l.get('fieldLabels') || {})[k] === 'hidden field'; }
    function lonlat(c) { var ll = ol.proj.toLonLat(c); return ll[1].toFixed(6) + ', ' + ll[0].toFixed(6); }

    /* ---------- Seleksi & highlight ---------- */
    var sel = [], onSel = [];
    var selSrc = new ol.source.Vector();
    var blue = '#1e5bd8';
    var selLayer = new ol.layer.Vector({
        source: selSrc, zIndex: 100,
        style: function (f) {
            var t = f.getGeometry().getType();
            if (/Point/.test(t)) return new ol.style.Style({ image: new ol.style.Circle({ radius: 9, fill: new ol.style.Fill({ color: 'rgba(30,91,216,.25)' }), stroke: new ol.style.Stroke({ color: blue, width: 3 }) }) });
            if (/Line/.test(t)) return [new ol.style.Style({ stroke: new ol.style.Stroke({ color: '#fff', width: 10 }) }), new ol.style.Style({ stroke: new ol.style.Stroke({ color: blue, width: 5 }) })];
            return new ol.style.Style({ stroke: new ol.style.Stroke({ color: blue, width: 3 }), fill: new ol.style.Fill({ color: 'rgba(30,91,216,.18)' }) });
        }
    });
    map.addLayer(selLayer);
    function setSel(list) {
        sel = list; selSrc.clear();
        list.forEach(function (it) { var g = it.f.getGeometry(); if (g && !ol.extent.isEmpty(g.getExtent())) selSrc.addFeature(new ol.Feature(g)); }); // fitur bergeometri kosong tidak disorot
        onSel.forEach(function (fn) { fn(); });
    }
    function extentOf(list) {
        var e = ol.extent.createEmpty();
        list.forEach(function (it) { ol.extent.extend(e, it.f.getGeometry().getExtent()); });
        return e;
    }
    function zoomSel() { if (!sel.length) { toast('Belum ada objek terpilih. Klik objek di peta atau pilih dari tabel.', 'err'); return; } fit(extentOf(sel), 'objek terpilih'); }
    function showPoint(lon, lat) {
        var c = ol.proj.fromLonLat([lon, lat]);
        setSel([]); selSrc.addFeature(new ol.Feature(new ol.geom.Point(c)));
        view.animate({ center: c, zoom: Math.max(view.getZoom(), 17), duration: 500 });
    }

    /* ---------- Identify ---------- */
    var lastClick = null;
    function geomInfo(g) {
        var t = g.getType();
        if (/Polygon/.test(t)) { var a = ol.sphere.getArea(g, PRJ); return '<dt>Luas (hitung)</dt><dd>' + fmtN(a / 10000, 4) + ' ha<br>' + fmtN(a, 2) + ' m&sup2;</dd>'; }
        if (/Line/.test(t)) { var m = ol.sphere.getLength(g, PRJ); return '<dt>Panjang (hitung)</dt><dd>' + fmtN(m, 2) + ' m<br>' + fmtN(m / 1000, 3) + ' km</dd>'; }
        return '';
    }
    function showId(hits, i) {
        var it = hits[i], f = it.f, l = it.layer, p = f.getProperties(), al = l.get('fieldAliases') || {}, im = l.get('fieldImages') || {};
        setSel([it]);
        var photo = '', rows = '';
        keysOf(l).forEach(function (k) {
            if (hidden(l, k)) return;
            var v = p[k];
            if (im[k] === 'ExternalResource') { if (v) photo = '<img class="ph" alt="Foto" src="images/' + encodeURI(String(v).replace(/[\\\/:]/g, '_').trim()) + '" onerror="this.style.display=\'none\'">'; return; }
            rows += '<tr><td>' + esc(al[k]) + '</td><td>' + (v == null || v === '' ? '-' : esc(v)) + '</td></tr>';
        });
        var g = f.getGeometry(), empty = !g || ol.extent.isEmpty(g.getExtent()), c = lastClick || (empty ? null : ol.extent.getCenter(g.getExtent()));
        var nav = hits.length > 1 ? '<div class="nav"><button class="ibtn sm" data-a="prev" aria-label="Sebelumnya"><i class="fas fa-chevron-left"></i></button>Objek ' + (i + 1) + ' dari ' + hits.length + '<button class="ibtn sm" data-a="next" aria-label="Berikutnya"><i class="fas fa-chevron-right"></i></button></div>' : '';
        var b = panel('id', 'Identifikasi', nav + photo + '<h3 style="margin:0 0 2px;font-size:15px">' + esc(fname(f)) + '</h3><div style="color:var(--mut);margin-bottom:8px">' + esc(W.name(l)) + '</div><table>' + rows + '</table><dl>' + (empty ? '' : geomInfo(g)) + '<dt>Koordinat</dt><dd>' + (c ? lonlat(c) : 'Geometri kosong (belum ada data spasial)') + '</dd></dl><div class="acts"><button class="btn" data-a="zoom">Zoom ke objek</button><button class="btn ghost" data-a="copy">Salin koordinat</button></div>');
        b.onclick = function (e) {
            var a = e.target.closest('[data-a]'); if (!a) return; a = a.dataset.a;
            if (a === 'zoom') fit(empty ? null : g.getExtent(), fname(f));
            else if (a === 'copy') { if (c) copy(lonlat(c)); else toast('Objek ini tidak punya geometri, koordinat tidak tersedia.', 'err'); }
            else showId(hits, (i + (a === 'next' ? 1 : -1) + hits.length) % hits.length);
        };
    }
    try { map.un('singleclick', onSingleClickFeatures); } catch (e) { } // ganti popup bawaan qgis2web
    map.on('singleclick', function (e) {
        if (mode) return;
        var hits = [];
        map.forEachFeatureAtPixel(e.pixel, function (f, l) { if (!hits.some(function (x) { return x.f === f; })) hits.push({ f: f, layer: l }); },
            { hitTolerance: 6, layerFilter: function (l) { return vecLayers.indexOf(l) >= 0; } });
        lastClick = e.coordinate;
        if (hits.length) showId(hits, 0);
        else { setSel([]); if (panelKind === 'id') $('#rpanel').classList.remove('open'); }
    });

    /* ---------- Pengukuran ---------- */
    var mSrc = new ol.source.Vector();
    var mStyle = new ol.style.Style({
        fill: new ol.style.Fill({ color: 'rgba(30,91,216,.12)' }),
        stroke: new ol.style.Stroke({ color: blue, width: 3, lineDash: [8, 6] }),
        image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: '#fff' }), stroke: new ol.style.Stroke({ color: blue, width: 2 }) })
    });
    map.addLayer(new ol.layer.Vector({ source: mSrc, zIndex: 90, style: mStyle }));
    var draw = null, recs = [], liveTip = null, liveKey = null, uLen = 'm', uArea = 'm2', cnt = { dist: 0, area: 0 };
    var fLen = function (m) { return uLen === 'km' ? fmtN(m / 1000, 3) + ' km' : fmtN(m, 2) + ' m'; };
    var fArea = function (a) { return uArea === 'ha' ? fmtN(a / 10000, 4) + ' ha' : fmtN(a, 2) + ' m\u00b2'; };
    function measure(g) {
        if (g instanceof ol.geom.Polygon) return { type: 'area', area: ol.sphere.getArea(g, PRJ), peri: ol.sphere.getLength(new ol.geom.LineString(g.getLinearRing(0).getCoordinates()), PRJ) };
        return { type: 'dist', len: ol.sphere.getLength(g, PRJ) };
    }
    var tip = function (m) { return m.type === 'area' ? fArea(m.area) + ' | Keliling ' + fLen(m.peri) : fLen(m.len); };
    function tipPos(g) { return g instanceof ol.geom.Polygon ? g.getInteriorPoint().getCoordinates() : g.getLastCoordinate(); }
    function newTip() {
        var el = h('div', 'mtip'), ov = new ol.Overlay({ element: el, offset: [0, -10], positioning: 'bottom-center', stopEvent: false });
        map.addOverlay(ov); return { ov: ov, el: el };
    }
    function dropLive() { if (liveKey) ol.Observable.unByKey(liveKey); liveKey = null; if (liveTip) map.removeOverlay(liveTip.ov); liveTip = null; }
    function stopDraw() { dropLive(); if (draw) { map.removeInteraction(draw); draw = null; } }
    function startDraw() {
        draw = new ol.interaction.Draw({ source: mSrc, type: mode === 'area' ? 'Polygon' : 'LineString', style: mStyle });
        draw.on('drawstart', function (e) {
            var g = e.feature.getGeometry(); liveTip = newTip();
            liveKey = g.on('change', function () { liveTip.el.textContent = tip(measure(g)); liveTip.ov.setPosition(tipPos(g)); });
        });
        draw.on('drawabort', dropLive);
        draw.on('drawend', function (e) {
            var g = e.feature.getGeometry(), m = measure(g);
            ol.Observable.unByKey(liveKey); liveKey = null;
            m.tip = liveTip; m.n = ++cnt[m.type]; m.feature = e.feature; liveTip = null;
            m.tip.el.textContent = tip(m); m.tip.ov.setPosition(tipPos(g));
            recs.push(m); renderMeas(); toast('Pengukuran selesai: ' + tip(m), 'ok');
        });
        map.addInteraction(draw);
    }
    function renderMeas() {
        recs.forEach(function (m) { m.tip.el.textContent = tip(m); });
        if (panelKind !== 'meas') return;
        var li = recs.map(function (m) { return '<li><b>' + (m.type === 'area' ? 'Luas ' : 'Jarak ') + m.n + '</b><br>' + (m.type === 'area' ? fArea(m.area) + '<br>Keliling: ' + fLen(m.peri) : fLen(m.len)) + '</li>'; }).join('');
        var b = panel('meas', 'Pengukuran', '<p class="hint">Klik untuk menambah titik, klik ganda untuk menyelesaikan, Esc untuk membatalkan.</p><div class="units"><label>Satuan panjang<select id="u-len"><option value="m">Meter</option><option value="km">Kilometer</option></select></label><label>Satuan luas<select id="u-area"><option value="m2">Meter persegi</option><option value="ha">Hektare</option></select></label></div>' +
            (li ? '<ul class="mlist">' + li + '</ul>' : '<div class="empty">Belum ada hasil pengukuran.</div>') + '<button class="btn ghost" id="m-clear">Hapus hasil ukur</button>');
        $('#u-len').value = uLen; $('#u-area').value = uArea;
        $('#u-len').onchange = function () { uLen = this.value; renderMeas(); };
        $('#u-area').onchange = function () { uArea = this.value; renderMeas(); };
        $('#m-clear').onclick = clearMeas;
    }
    function clearMeas() {
        if (!recs.length) { toast('Tidak ada hasil pengukuran untuk dihapus.'); return; }
        confirmBox('Hapus ' + recs.length + ' hasil pengukuran dari peta?').then(function (ok) {
            if (!ok) return;
            recs.forEach(function (m) { map.removeOverlay(m.tip.ov); });
            recs = []; cnt = { dist: 0, area: 0 }; mSrc.clear(); renderMeas(); toast('Hasil pengukuran dihapus.', 'ok');
        });
    }
    var tbtn = {};
    function setMode(m) {
        stopDraw(); mode = mode === m ? null : m;
        tbtn.dist.classList.toggle('on', mode === 'dist'); tbtn.area.classList.toggle('on', mode === 'area');
        if (mode) { setSel([]); panelKind = 'meas'; startDraw(); renderMeas(); toast(mode === 'dist' ? 'Ukur jarak aktif' : 'Ukur luas aktif', 'ok'); }
        else toast('Pengukuran dinonaktifkan');
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && draw) { draw.abortDrawing(); dropLive(); } });

    /* ---------- Toolbar tambahan ---------- */
    var tb = $('#toolbar');
    function addBtn(key, ic, t, fn) {
        var b = h('button', 'tbtn', '<i class="fas fa-' + ic + '"></i>');
        b.title = t; b.setAttribute('aria-label', t); b.onclick = fn; tb.appendChild(b); tbtn[key] = b;
    }
    tb.appendChild(h('hr'));
    addBtn('loc', 'location-arrow', 'Lokasi saya', function () {
        var g = document.querySelector('.geolocate button');
        if (!navigator.geolocation) toast('Geolocation tidak didukung oleh peramban ini.', 'err');
        else if (g) { g.click(); toast('Mencari lokasi Anda...'); } else toast('Kontrol lokasi tidak tersedia.', 'err');
    });
    addBtn('selz', 'bullseye', 'Zoom ke objek terpilih', zoomSel);
    addBtn('clr', 'eraser', 'Hapus seleksi', function () { setSel([]); toast('Seleksi dihapus'); });
    tb.appendChild(h('hr'));
    addBtn('dist', 'ruler', 'Ukur jarak', function () { setMode('dist'); });
    addBtn('area', 'object-group', 'Ukur luas dan keliling', function () { setMode('area'); });
    addBtn('mclr', 'trash-alt', 'Hapus hasil pengukuran', clearMeas);
    tb.appendChild(h('hr'));
    addBtn('tbl', 'table', 'Tabel atribut', function () { toggleTable(); });
    addBtn('srch', 'search', 'Pencarian', function () {
        document.body.classList.remove('sb-collapsed'); document.body.classList.add('sb-open');
        document.querySelector('.tabs [data-tab="search"]').click(); $('#sq').focus(); setTimeout(function () { map.updateSize(); }, 280);
    });

    /* ---------- Pencarian ---------- */
    var sMode = 'obj', timer;
    var PH = { obj: 'Ketik nama jalan, kelurahan, jenis...', coord: 'Contoh: -4.0855, 121.6445 (lat, lon)', loc: 'Nama tempat atau alamat, lalu Enter' };
    var fo = '<option value="*">Semua kolom</option>';
    vecLayers.forEach(function (l, i) {
        var al = l.get('fieldAliases') || {};
        keysOf(l).forEach(function (k) { if (k !== 'Foto' && !hidden(l, k)) fo += '<option value="' + i + '|' + esc(k) + '">' + esc(W.name(l)) + ': ' + esc(al[k]) + '</option>'; });
    });
    $('#sq-field').innerHTML = fo;
    function setSM(m) {
        sMode = m; $('#sq').placeholder = PH[m]; $('#sq-field').hidden = m !== 'obj'; $('#sq-res').innerHTML = '';
        document.querySelectorAll('.seg button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
    }
    document.querySelectorAll('.seg button').forEach(function (b) { b.onclick = function () { setSM(b.dataset.m); }; });
    setSM('obj');
    function findObj(q) {
        q = q.toLowerCase(); var fv = $('#sq-field').value, out = [];
        vecLayers.forEach(function (l, i) {
            var ks = keysOf(l).filter(function (k) { return k !== 'Foto' && !hidden(l, k); });
            if (fv !== '*') { var pt = fv.split('|'); if (+pt[0] !== i) return; ks = [pt[1]]; }
            l.getSource().getFeatures().forEach(function (f) {
                var hk = null;
                ks.some(function (k) { var v = f.get(k); if (v != null && String(v).toLowerCase().indexOf(q) >= 0) { hk = k; return true; } });
                if (hk) out.push({ f: f, layer: l, k: hk });
            });
        });
        return out;
    }
    function listObj(res, q) {
        var box = $('#sq-res'); box.innerHTML = '';
        if (!res.length) { box.innerHTML = '<div class="empty">Tidak ada hasil untuk "' + esc(q) + '".</div>'; return; }
        box.appendChild(h('div', 'cnt', res.length + ' hasil' + (res.length > 50 ? ' (50 pertama ditampilkan)' : '')));
        res.slice(0, 50).forEach(function (r) {
            var al = r.layer.get('fieldAliases');
            var b = h('button', 'res', '<b>' + esc(fname(r.f)) + '</b><span>' + esc(W.name(r.layer)) + ' | ' + esc(al[r.k]) + ': ' + esc(r.f.get(r.k)) + '</span>');
            b.onclick = function () { lastClick = null; showId([r], 0); fit(r.f.getGeometry().getExtent(), fname(r.f)); if (W.mobile()) document.body.classList.remove('sb-open'); };
            box.appendChild(b);
        });
    }
    function go() {
        var q = $('#sq').value.trim(); if (!q) { toast('Masukkan kata kunci pencarian.', 'err'); return; }
        if (sMode === 'obj') {
            var res = findObj(q); listObj(res, q);
            if (res.length) { setSel(res); fit(extentOf(res), 'hasil'); toast(res.length + ' objek ditemukan dan disorot', 'ok'); }
        } else if (sMode === 'coord') {
            var n = q.replace(/[,;]/g, ' ').split(/\s+/).map(Number), a = n[0], b = n[1];
            if (n.length !== 2 || isNaN(a) || isNaN(b)) { toast('Format koordinat tidak valid. Contoh: -4.0855, 121.6445 (lat, lon, gunakan titik desimal).', 'err'); return; }
            var lat = a, lon = b; if (Math.abs(a) > 90) { lon = a; lat = b; }
            if (Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast('Koordinat di luar rentang yang valid.', 'err'); return; }
            showPoint(lon, lat); toast('Menuju ' + lat.toFixed(6) + ', ' + lon.toFixed(6), 'ok');
        } else {
            var box = $('#sq-res'); box.innerHTML = '<div class="empty">Mencari lokasi...</div>';
            fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=id&q=' + encodeURIComponent(q))
                .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
                .then(function (d) {
                    box.innerHTML = d.length ? '' : '<div class="empty">Lokasi "' + esc(q) + '" tidak ditemukan.</div>';
                    d.forEach(function (x) {
                        var b = h('button', 'res', '<b>' + esc(x.display_name.split(',')[0]) + '</b><span>' + esc(x.display_name) + '</span>');
                        b.onclick = function () {
                            showPoint(+x.lon, +x.lat);
                            if (x.boundingbox) fit(ol.proj.transformExtent([+x.boundingbox[2], +x.boundingbox[0], +x.boundingbox[3], +x.boundingbox[1]], 'EPSG:4326', 'EPSG:3857'), x.display_name);
                        };
                        box.appendChild(b);
                    });
                    if (d.length) box.appendChild(h('div', 'cnt', 'Sumber: OpenStreetMap Nominatim'));
                }).catch(function () { box.innerHTML = ''; toast('Pencarian lokasi gagal. Periksa koneksi internet lalu coba lagi.', 'err'); });
        }
    }
    $('#sq-go').onclick = go;
    $('#sq').onkeydown = function (e) { if (e.key === 'Enter') go(); };
    $('#sq').oninput = function () {
        clearTimeout(timer);
        if (sMode !== 'obj') return;
        var q = this.value.trim();
        timer = setTimeout(function () { if (q.length >= 2) listObj(findObj(q), q); else $('#sq-res').innerHTML = ''; }, 150);
    };

    /* ---------- Tabel atribut ---------- */
    var T = { layer: vecLayers[0], sk: null, sd: 1, page: 0, size: 20, q: '', ck: '', cq: '', rows: [] };
    function match(f, ks, q) { return ks.some(function (k) { var v = f.get(k); return v != null && String(v).toLowerCase().indexOf(q) >= 0; }); }
    function tRows() {
        var ks = keysOf(T.layer), q = T.q.toLowerCase(), cq = T.cq.toLowerCase();
        var r = T.layer.getSource().getFeatures().filter(function (f) {
            if (q && !match(f, ks, q)) return false;
            return !(T.ck && cq) || match(f, [T.ck], cq);
        });
        if (T.sk) r.sort(function (a, b) {
            var x = a.get(T.sk), y = b.get(T.sk);
            if (x == null) return 1; if (y == null) return -1;
            var c = (isFinite(x) && isFinite(y)) ? x - y : String(x).localeCompare(String(y), 'id');
            return c * T.sd;
        });
        return r;
    }
    function renderT() {
        var l = T.layer, ks = keysOf(l), al = l.get('fieldAliases'), all = l.getSource().getFeatures().length;
        T.rows = tRows();
        var pages = Math.max(1, Math.ceil(T.rows.length / T.size)); T.page = Math.min(T.page, pages - 1);
        var s = T.page * T.size, html = '<thead><tr><th></th>' + ks.map(function (k) { return '<th data-k="' + esc(k) + '">' + esc(al[k]) + (T.sk === k ? (T.sd > 0 ? ' \u25b2' : ' \u25bc') : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
        T.rows.slice(s, s + T.size).forEach(function (f, i) {
            html += '<tr data-i="' + (s + i) + '"><td><button data-z title="Zoom ke objek" aria-label="Zoom ke objek"><i class="fas fa-crosshairs"></i></button></td>' + ks.map(function (k) {
                var v = f.get(k); if (k === 'Foto' && v) v = String(v).split(/[\\\/]/).pop();
                return '<td title="' + esc(v == null ? '' : v) + '">' + (v == null ? '' : esc(v)) + '</td>';
            }).join('') + '</tr>';
        });
        $('#bt-t').innerHTML = html + '</tbody>';
        if (!T.rows.length) $('#bt-t').insertAdjacentHTML('afterend', '');
        $('#bt-page').textContent = 'Hal ' + (T.page + 1) + ' / ' + pages;
        $('#bt-prev').disabled = T.page === 0; $('#bt-next').disabled = T.page >= pages - 1;
        markT();
        if (!T.rows.length) $('#bt-t tbody').innerHTML = '<tr><td colspan="' + (ks.length + 1) + '" class="empty">Tidak ada data yang cocok dengan filter.</td></tr>';
        $('#bt-count').textContent = T.rows.length + ' dari ' + all + ' fitur';
    }
    function markT() {
        var s = T.page * T.size, n = 0;
        document.querySelectorAll('#bt-t tbody tr[data-i]').forEach(function (tr) {
            var f = T.rows[+tr.dataset.i], on = sel.some(function (x) { return x.f === f; });
            tr.classList.toggle('sel', on); n += on;
        });
        var k = sel.filter(function (x) { return x.layer === T.layer; }).length;
        $('#bt-count').textContent = T.rows.length + ' dari ' + T.layer.getSource().getFeatures().length + ' fitur' + (k ? ' | ' + k + ' terpilih' : '');
    }
    onSel.push(function () {
        if ($('#btable').hidden) return;
        var mine = sel.filter(function (x) { return x.layer === T.layer; });
        if (mine.length === 1) { var i = T.rows.indexOf(mine[0].f); if (i >= 0 && Math.floor(i / T.size) !== T.page) { T.page = Math.floor(i / T.size); renderT(); return; } }
        markT();
    });
    $('#bt-t').onclick = function (e) {
        var th = e.target.closest('th[data-k]');
        if (th) { T.sd = T.sk === th.dataset.k ? -T.sd : 1; T.sk = th.dataset.k; renderT(); return; }
        var tr = e.target.closest('tr[data-i]'); if (!tr) return;
        var f = T.rows[+tr.dataset.i], it = { f: f, layer: T.layer };
        if (e.target.closest('[data-z]')) { setSel([it]); lastClick = null; fit(f.getGeometry().getExtent(), fname(f)); return; }
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
            var has = sel.some(function (x) { return x.f === f; });
            setSel(has ? sel.filter(function (x) { return x.f !== f; }) : sel.concat([it]));
        } else setSel([it]);
    };
    function fillT() {
        $('#bt-layer').innerHTML = vecLayers.map(function (l, i) { return '<option value="' + i + '">' + esc(W.name(l)) + '</option>'; }).join('');
        $('#bt-layer').value = vecLayers.indexOf(T.layer);
        var al = T.layer.get('fieldAliases');
        $('#bt-col').innerHTML = '<option value="">Filter kolom...</option>' + keysOf(T.layer).map(function (k) { return '<option value="' + esc(k) + '">' + esc(al[k]) + '</option>'; }).join('');
        $('#bt-col').value = T.ck;
    }
    function toggleTable(force) {
        var t = $('#btable'), open = force == null ? t.hidden : force;
        t.hidden = !open; tbtn.tbl.classList.toggle('on', open);
        if (open) { fillT(); renderT(); }
        setTimeout(function () { map.updateSize(); }, 50);
    }
    $('#bt-close').onclick = function () { toggleTable(false); };
    $('#bt-layer').onchange = function () { T.layer = vecLayers[+this.value]; T.sk = null; T.ck = ''; T.cq = ''; T.q = ''; T.page = 0; $('#bt-q').value = ''; $('#bt-cq').value = ''; fillT(); renderT(); };
    $('#bt-q').oninput = function () { T.q = this.value.trim(); T.page = 0; renderT(); };
    $('#bt-col').onchange = function () { T.ck = this.value; T.page = 0; renderT(); };
    $('#bt-cq').oninput = function () { T.cq = this.value.trim(); T.page = 0; renderT(); };
    $('#bt-prev').onclick = function () { T.page--; renderT(); };
    $('#bt-next').onclick = function () { T.page++; renderT(); };
    (function () { // ubah tinggi panel dengan menarik
        var grip = $('#bt-grip'), y0, h0;
        grip.onpointerdown = function (e) { y0 = e.clientY; h0 = $('#btable').offsetHeight; grip.setPointerCapture(e.pointerId); };
        grip.onpointermove = function (e) { if (y0 == null) return; $('#btable').style.height = Math.max(120, h0 + y0 - e.clientY) + 'px'; };
        grip.onpointerup = function () { y0 = null; map.updateSize(); };
    })();
    function download(name, mime, text) {
        var a = h('a'), u = URL.createObjectURL(new Blob([text], { type: mime }));
        a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
    }
    function fname2(ext) { return W.name(T.layer).replace(/\s+/g, '_') + '.' + ext; }
    $('#bt-csv').onclick = function () {
        if (!T.rows.length) { toast('Tidak ada data untuk diekspor.', 'err'); return; }
        var ks = keysOf(T.layer), q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
        var csv = [ks.map(q).join(',')].concat(T.rows.map(function (f) { return ks.map(function (k) { return q(f.get(k)); }).join(','); })).join('\r\n');
        download(fname2('csv'), 'text/csv;charset=utf-8', '\ufeff' + csv); toast(T.rows.length + ' baris diekspor ke CSV', 'ok');
    };
    $('#bt-geo').onclick = function () {
        if (!T.rows.length) { toast('Tidak ada data untuk diekspor.', 'err'); return; }
        var gj = new ol.format.GeoJSON().writeFeatures(T.rows, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
        download(fname2('geojson'), 'application/geo+json', gj); toast(T.rows.length + ' fitur diekspor ke GeoJSON', 'ok');
    };
    Object.assign(window.WebGIS, { fname: fname, keys: keysOf, hidden: hidden, kind: function () { return panelKind; }, extentOf: extentOf, tips: function () { return recs.map(function (m) { return { coord: tipPos(m.feature.getGeometry()), text: tip(m) }; }); }, select: setSel, selection: function () { return sel; }, panel: panel, confirmBox: confirmBox, copy: copy });
})();
