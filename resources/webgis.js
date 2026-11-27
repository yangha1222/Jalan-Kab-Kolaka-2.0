/* webgis.js - Tahap 1: shell UI, manajemen layer, basemap, navigasi, status bar.
   Dimuat SETELAH qgis2web.js dan memakai variabel global map & layersList. File asli tidak diubah. */
(function () {
    'use strict';
    var CFG = {
        appName: 'WebGIS Kelurahan dan Jaringan Jalan',
        instansi: '', // isi nama instansi di sini; kosong = lencana disembunyikan
        homeExtent: [13523283.286980, -458071.206151, 13563345.606104, -434909.570148], // extent awal proyek (EPSG:3857)
        defaultBase: 1 // indeks tile layer asli: 1 = Google Satelit (tampilan awal proyek)
    };
    var $ = function (s, r) { return (r || document).querySelector(s); };
    function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function toast(msg, type) {
        var t = h('div', 'toast ' + (type || ''), esc(msg));
        $('#toasts').appendChild(t);
        setTimeout(function () { t.remove(); }, type === 'err' ? 6000 : 3000);
    }
    var view = map.getView();
    var vecLayers = layersList.filter(function (l) { return l instanceof ol.layer.Vector; });
    var tileLayers = layersList.filter(function (l) { return l instanceof ol.layer.Tile; });
    tileLayers.forEach(function (l) { l.setZIndex(0); });
    vecLayers.forEach(function (l, i) { l.setZIndex(10 + i); });
    var mobile = function () { return window.innerWidth < 900; };
    var store = {
        get: function (k, d) { try { var v = localStorage.getItem('webgis.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
        set: function (k, v) { try { localStorage.setItem('webgis.' + k, JSON.stringify(v)); } catch (e) { } }
    };

    /* ---------- Header ---------- */
    var kc = {}, kk = {};
    vecLayers.forEach(function (l) {
        l.getSource().getFeatures().forEach(function (f) {
            var p = f.getProperties();
            if (p.WADMKC) kc[p.WADMKC] = 1;
            if (p.WADMKK) kk[p.WADMKK] = 1;
        });
    });
    var sub = [];
    if (Object.keys(kc).length) sub.push('Kec. ' + Object.keys(kc).join(', '));
    if (Object.keys(kk).length) sub.push('Kab. ' + Object.keys(kk).join(', '));
    $('#app-name').textContent = CFG.appName;
    $('#app-sub').textContent = sub.join(', ');
    document.title = CFG.appName;
    if (CFG.instansi) { var o = $('#app-org'); o.textContent = CFG.instansi; o.hidden = false; }

    /* ---------- Panel: sidebar, panel kanan, pengaturan ---------- */
    function resizeMap() { setTimeout(function () { map.updateSize(); }, 280); }
    $('#btn-sb').onclick = function () {
        document.body.classList.toggle(mobile() ? 'sb-open' : 'sb-collapsed');
        resizeMap();
    };
    $('#rp-close').onclick = function () { $('#rpanel').classList.remove('open'); };
    $('#btn-set').onclick = function (e) { e.stopPropagation(); $('#settings').classList.toggle('open'); };
    document.addEventListener('click', function (e) { if (!e.target.closest('#settings')) $('#settings').classList.remove('open'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('#settings').classList.remove('open'); $('#rpanel').classList.remove('open'); } });
    window.addEventListener('resize', function () { map.updateSize(); });
    document.querySelectorAll('.tabs button').forEach(function (b) {
        b.onclick = function () {
            document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
            document.querySelectorAll('.pane').forEach(function (x) { x.hidden = x.id !== 'pane-' + b.dataset.tab; });
        };
    });

    /* ---------- Navigasi ---------- */
    function fit(extent, label) {
        if (!extent || ol.extent.isEmpty(extent)) { toast('Tidak ada data untuk ditampilkan' + (label ? ' pada "' + label + '"' : '') + '.', 'err'); return false; }
        view.fit(extent, { padding: [60, 60, 60, 60], duration: 500, maxZoom: 19 });
        return true;
    }
    function dataExtent() {
        var e = ol.extent.createEmpty();
        vecLayers.forEach(function (l) { ol.extent.extend(e, l.getSource().getExtent()); });
        return e;
    }
    function zoomBy(d) { view.animate({ zoom: view.getZoom() + d, duration: 250 }); }
    function fullscreen() {
        var d = document, root = d.documentElement;
        if (!d.fullscreenEnabled) { toast('Mode layar penuh tidak didukung oleh peramban ini.', 'err'); return; }
        (d.fullscreenElement ? d.exitFullscreen() : root.requestFullscreen()).catch(function () { toast('Gagal masuk mode layar penuh.', 'err'); });
    }
    document.addEventListener('fullscreenchange', resizeMap);
    var tb = $('#toolbar');
    var compass;
    [
        { ic: 'plus', t: 'Perbesar', fn: function () { zoomBy(1); } },
        { ic: 'minus', t: 'Perkecil', fn: function () { zoomBy(-1); } },
        '-',
        { ic: 'expand', t: 'Zoom ke seluruh data', fn: function () { if (fit(dataExtent())) toast('Zoom ke seluruh data', 'ok'); } },
        { ic: 'home', t: 'Kembali ke tampilan awal', fn: function () { view.animate({ rotation: 0, duration: 300 }); view.fit(CFG.homeExtent, { duration: 500 }); } },
        { ic: 'compass', t: 'Atur ulang arah utara (rotasi)', fn: function () { view.animate({ rotation: 0, duration: 300 }); }, id: 'compass' },
        '-',
        { ic: 'arrows-alt', t: 'Layar penuh', fn: fullscreen }
    ].forEach(function (d) {
        if (d === '-') { tb.appendChild(h('hr')); return; }
        var b = h('button', 'tbtn', '<i class="fas fa-' + d.ic + '"></i>');
        b.title = d.t; b.setAttribute('aria-label', d.t); b.onclick = d.fn;
        if (d.id === 'compass') compass = b.firstChild;
        tb.appendChild(b);
    });
    view.on('change:rotation', function () { compass.style.transform = 'rotate(' + view.getRotation() + 'rad)'; });

    /* ---------- Status bar ---------- */
    var fmt = store.get('fmt', 'dd');
    function dms(v, p, n) {
        var s = v < 0 ? n : p; v = Math.abs(v);
        var d = Math.floor(v), m = Math.floor((v - d) * 60), x = ((v - d) * 60 - m) * 60;
        return d + '\u00b0' + ('0' + m).slice(-2) + '\u2032' + ('0' + x.toFixed(1)).slice(-4) + '\u2033 ' + s;
    }
    function setCoord(c, label) {
        var ll = ol.proj.toLonLat(c);
        $('#st-coord').textContent = label + ': ' + (fmt === 'dms'
            ? dms(ll[1], 'LU', 'LS') + ', ' + dms(ll[0], 'BT', 'BB')
            : 'Lat ' + ll[1].toFixed(6) + ', Lon ' + ll[0].toFixed(6));
    }
    var lastCoord = null, lastLabel = '';
    function showCoord(c, l) { lastCoord = c; lastLabel = l; setCoord(c, l); }
    map.on('pointermove', function (e) { if (!e.dragging) showCoord(e.coordinate, 'Kursor'); });
    function updScale() {
        var r = view.getResolution(), c = view.getCenter();
        if (!r || !c) return;
        var mpp = ol.proj.getPointResolution('EPSG:3857', r, c, 'm');
        $('#st-scale').textContent = 'Skala 1 : ' + Math.round(mpp / 0.00026458).toLocaleString('id-ID') + '  |  Zoom ' + view.getZoom().toFixed(1);
    }
    map.on('moveend', function () {
        updScale();
        if (window.matchMedia('(pointer:coarse)').matches) showCoord(view.getCenter(), 'Pusat peta');
    });
    updScale();

    /* ---------- Pengaturan ---------- */
    var ov = new ol.control.OverviewMap({ collapsed: true, tipLabel: 'Peta mini', layers: [new ol.layer.Tile({ source: new ol.source.OSM() })] });
    function applyOv(on) { map.removeControl(ov); if (on) map.addControl(ov); }
    function applySl(on) { var s = $('.ol-scale-line'); if (s) s.style.display = on ? '' : 'none'; }
    $('#set-ov').checked = store.get('ov', true); applyOv($('#set-ov').checked);
    $('#set-sl').checked = store.get('sl', true); applySl($('#set-sl').checked);
    $('#set-fmt').value = fmt;
    $('#set-ov').onchange = function () { store.set('ov', this.checked); applyOv(this.checked); };
    $('#set-sl').onchange = function () { store.set('sl', this.checked); applySl(this.checked); };
    $('#set-fmt').onchange = function () { fmt = this.value; store.set('fmt', fmt); if (lastCoord) setCoord(lastCoord, lastLabel); };

    /* ---------- Basemap ---------- */
    var bms = [];
    tileLayers.forEach(function (l, i) { bms.push({ id: 'g' + i, name: l.get('title'), layer: l, tone: i ? 'sat' : 'road', note: 'Tile tidak resmi' }); });
    function xyz(url, attr, max) {
        return new ol.layer.Tile({ visible: false, zIndex: 0, source: new ol.source.XYZ({ url: url, attributions: attr, maxZoom: max || 19, crossOrigin: 'anonymous' }) });
    }
    var osmA = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';
    var cartoA = osmA + ' &copy; <a href="https://carto.com/attributions" target="_blank">CARTO</a>';
    var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
    [
        { id: 'osm', name: 'OpenStreetMap', tone: 'osm', layer: xyz('https://tile.openstreetmap.org/{z}/{x}/{y}.png', osmA) },
        { id: 'esri-sat', name: 'Citra Satelit', note: 'Esri', tone: 'sat', layer: xyz(esri + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Tiles &copy; Esri, Maxar, Earthstar Geographics') },
        { id: 'terrain', name: 'Terrain', note: 'OpenTopoMap', tone: 'terrain', layer: xyz('https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png', 'Map data &copy; OpenStreetMap contributors, SRTM | Style &copy; <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (CC-BY-SA)', 17) },
        { id: 'topo', name: 'Peta Topografi', note: 'Esri', tone: 'topo', layer: xyz(esri + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}', 'Tiles &copy; Esri, HERE, Garmin, OpenStreetMap contributors') },
        { id: 'light', name: 'Peta Terang', note: 'CARTO', tone: 'light', layer: xyz('https://{a-d}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png', cartoA) },
        { id: 'dark', name: 'Peta Gelap', note: 'CARTO', tone: 'dark', layer: xyz('https://{a-d}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', cartoA) }
    ].forEach(function (b) { map.addLayer(b.layer); bms.push(b); });
    bms.push({ id: 'none', name: 'Tanpa peta dasar', tone: 'none', layer: null });

    var pend = 0, lastErr = 0, lb = $('#loadbar');
    function busy(d) { pend = Math.max(0, pend + d); lb.classList.toggle('on', pend > 0); }
    bms.forEach(function (b) {
        if (!b.layer) return;
        var s = b.layer.getSource();
        s.on('tileloadstart', function () { busy(1); });
        s.on('tileloadend', function () { busy(-1); });
        s.on('tileloaderror', function () {
            busy(-1);
            if (Date.now() - lastErr > 6000) { lastErr = Date.now(); toast('Sebagian tile "' + b.name + '" gagal dimuat. Periksa koneksi internet atau pilih peta dasar lain.', 'err'); }
        });
    });
    var bmBox = $('#bmlist'), curBase;
    function selectBase(id, quiet) {
        curBase = id;
        bms.forEach(function (b) { if (b.layer) b.layer.setVisible(b.id === id); });
        bmBox.querySelectorAll('.bm').forEach(function (e) { e.classList.toggle('on', e.dataset.id === id); });
        if (!quiet) toast('Peta dasar: ' + bms.filter(function (b) { return b.id === id; })[0].name, 'ok');
    }
    bms.forEach(function (b) {
        var e = h('button', 'bm', '<i class="t-' + b.tone + '"></i><span>' + esc(b.name) + '</span>' + (b.note ? '<em>' + esc(b.note) + '</em>' : ''));
        e.dataset.id = b.id; e.onclick = function () { selectBase(b.id); };
        bmBox.appendChild(e);
    });
    selectBase('g' + CFG.defaultBase, true);

    /* ---------- Manajemen layer ---------- */
    function meta(l) {
        if (l.__m) return l.__m;
        var doc = new DOMParser().parseFromString(l.get('title') || '', 'text/html'), segs = [{ text: '', img: null }];
        Array.prototype.forEach.call(doc.body.childNodes, function (n) {
            var cur = segs[segs.length - 1];
            if (n.nodeName === 'BR') segs.push({ text: '', img: null });
            else if (n.nodeName === 'IMG') cur.img = n.getAttribute('src');
            else cur.text += n.textContent;
        });
        return (l.__m = {
            name: l.get('popuplayertitle') || segs[0].text.trim() || 'Layer',
            legend: segs.slice(1).map(function (s) { return { img: s.img, text: s.text.trim() }; }).filter(function (s) { return s.img && s.text; })
        });
    }
    function sorted() { return vecLayers.slice().sort(function (a, b) { return b.getZIndex() - a.getZIndex(); }); }
    function move(l, dir) {
        var s = sorted(), i = s.indexOf(l), o = s[i + dir];
        if (!o) return;
        var z = l.getZIndex(); l.setZIndex(o.getZIndex()); o.setZIndex(z);
        render(); toast('Urutan layer diubah: ' + meta(l).name, 'ok');
    }
    function render() {
        var q = $('#lyrq').value.trim().toLowerCase(), box = $('#lyrlist'), n = 0, all = sorted();
        box.innerHTML = '';
        all.forEach(function (l, i) {
            var m = meta(l);
            if (q && (m.name + ' ' + m.legend.map(function (x) { return x.text; }).join(' ')).toLowerCase().indexOf(q) < 0) return;
            n++;
            var it = h('div', 'lyr'), row = h('div', 'lyr-row');
            var lab = h('label', '', '<input type="checkbox"><span>' + esc(m.name) + '</span>');
            var cb = lab.firstChild; cb.checked = l.getVisible();
            cb.onchange = function () { l.setVisible(cb.checked); };
            row.appendChild(lab);
            [
                { ic: 'info-circle', t: 'Informasi dan metadata layer', fn: function () { showMeta(l); } },
                { ic: 'crosshairs', t: 'Zoom ke layer', fn: function () { if (fit(l.getSource().getExtent(), m.name)) toast('Zoom ke layer ' + m.name, 'ok'); } },
                { ic: 'arrow-up', t: 'Naikkan urutan layer', fn: function () { move(l, -1); }, off: i === 0 },
                { ic: 'arrow-down', t: 'Turunkan urutan layer', fn: function () { move(l, 1); }, off: i === all.length - 1 }
            ].forEach(function (d) {
                var b = h('button', 'ibtn sm', '<i class="fas fa-' + d.ic + '"></i>');
                b.title = d.t; b.setAttribute('aria-label', d.t); b.onclick = d.fn; b.disabled = !!d.off;
                row.appendChild(b);
            });
            it.appendChild(row);
            var pct = Math.round(l.getOpacity() * 100);
            var op = h('div', 'op', 'Opasitas <input type="range" min="0" max="100" value="' + pct + '" aria-label="Opasitas ' + esc(m.name) + '"><output>' + pct + '%</output>');
            op.querySelector('input').oninput = function () { l.setOpacity(this.value / 100); op.querySelector('output').textContent = this.value + '%'; };
            it.appendChild(op);
            if (m.legend.length) {
                var d = h('details', '', '<summary>Legenda (' + m.legend.length + ')</summary>');
                m.legend.forEach(function (x) { d.appendChild(h('div', 'lg', '<img src="' + esc(x.img) + '" alt=""><span>' + esc(x.text) + '</span>')); });
                it.appendChild(d);
            }
            box.appendChild(it);
        });
        if (!n) box.appendChild(h('div', 'empty', 'Tidak ada layer yang cocok dengan "' + esc(q) + '".'));
    }
    $('#lyrq').oninput = render;
    var GT = { MultiPolygon: 'Multi-poligon', Polygon: 'Poligon', MultiLineString: 'Multi-garis', LineString: 'Garis', Point: 'Titik', MultiPoint: 'Multi-titik' };
    function showMeta(l) {
        var m = meta(l), src = l.getSource(), fs = src.getFeatures(), types = {};
        fs.forEach(function (f) { var g = f.getGeometry(); if (g) types[GT[g.getType()] || g.getType()] = 1; });
        var ext = ol.proj.transformExtent(src.getExtent(), 'EPSG:3857', 'EPSG:4326').map(function (v) { return v.toFixed(5); });
        var al = l.get('fieldAliases') || {};
        var rows = Object.keys(al).map(function (k) { return '<tr><td>' + esc(al[k]) + '</td><td><code>' + esc(k) + '</code></td></tr>'; }).join('');
        $('#rp-title').textContent = 'Metadata layer';
        $('#rp-body').innerHTML = '<h3 style="margin:0 0 8px;font-size:15px">' + esc(m.name) + '</h3><dl>' +
            '<dt>Jumlah fitur</dt><dd>' + fs.length + '</dd><dt>Geometri</dt><dd>' + esc(Object.keys(types).join(', ') || '-') + '</dd>' +
            '<dt>CRS data</dt><dd>EPSG:4326, ditampilkan di EPSG:3857</dd>' +
            '<dt>Extent (BB, LS, BT, LU)</dt><dd>' + ext.join(', ') + '</dd></dl>' +
            '<table><tr><th>Atribut</th><th>Nama kolom</th></tr>' + rows + '</table>';
        var z = h('button', 'btn', 'Zoom ke layer');
        z.onclick = function () { fit(src.getExtent(), m.name); };
        $('#rp-body').appendChild(z);
        $('#rpanel').classList.add('open');
    }
    window.WebGIS = { $: $, h: h, esc: esc, toast: toast, fit: fit, view: view, vecLayers: vecLayers, mobile: mobile, name: function (l) { return meta(l).name; }, legend: function (l) { return meta(l).legend; },
        baseInfo: function () {
            var b = bms.filter(function (x) { return x.id === curBase; })[0], t = '';
            if (!b || !b.layer) return { name: 'Tanpa peta dasar', layer: null, attr: '' };
            try { var a = b.layer.getSource().getAttributions(); if (a) t = [].concat(a({})).map(function (x) { return new DOMParser().parseFromString(x, 'text/html').body.textContent.trim(); }).join(' ').trim(); } catch (e) { }
            return { name: b.name, layer: b.layer, attr: t };
        } };
    render();
    $('#rp-body').innerHTML = '<div class="empty">Pilih ikon info pada sebuah layer untuk melihat metadatanya.</div>';
    setTimeout(function () { map.updateSize(); }, 50);
})();
