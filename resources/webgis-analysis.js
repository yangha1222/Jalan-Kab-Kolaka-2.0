/* webgis-analysis.js - Tahap 3a: analisis spasial (tanpa library eksternal) + dashboard.
   Geometri dihitung di EPSG:3857 dengan koreksi lintang (K = cos(lintang pusat data)); panjang/luas memakai ol.sphere (geodesik). */
(function () {
    'use strict';
    var W = window.WebGIS, $ = W.$, h = W.h, esc = W.esc, toast = W.toast, fit = W.fit, vecLayers = W.vecLayers, fname = W.fname, keysOf = W.keys, hidden = W.hidden;
    var PRJ = { projection: 'EPSG:3857' };
    var fmtN = function (n, d) { return n.toLocaleString('id-ID', { maximumFractionDigits: d == null ? 2 : d }); };
    var ext = ol.extent.createEmpty();
    vecLayers.forEach(function (l) { ol.extent.extend(ext, l.getSource().getExtent()); });
    var K = Math.cos(ol.proj.toLonLat(ol.extent.getCenter(ext))[1] * Math.PI / 180); // 1 satuan peta = K meter
    var hasG = function (f) { var g = f.getGeometry(); return g && !ol.extent.isEmpty(g.getExtent()); };
    function gkind(l) {
        var f = l.getSource().getFeatures().filter(hasG)[0]; if (!f) return '';
        var t = f.getGeometry().getType(); return /Polygon/.test(t) ? 'poly' : /Line/.test(t) ? 'line' : 'point';
    }
    function areaOf(f) { return f.__a != null ? f.__a : (f.__a = ol.sphere.getArea(f.getGeometry(), PRJ)); }
    function lenOf(f) { return f.__l != null ? f.__l : (f.__l = ol.sphere.getLength(f.getGeometry(), PRJ)); }

    /* ---------- Mesin geometri ---------- */
    var cache = new WeakMap();
    function bbox(p) { var a = 1 / 0, b = 1 / 0, c = -1 / 0, d = -1 / 0; for (var i = 0; i < p.length; i++) { var x = p[i][0], y = p[i][1]; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; }
    function parts(g) {
        var c = cache.get(g); if (c) return c;
        var t = g.getType(), r = { paths: [], polys: [], box: g.getExtent() };
        if (t === 'Point') r.paths = [[g.getCoordinates()]];
        else if (t === 'MultiPoint') r.paths = g.getCoordinates().map(function (p) { return [p]; });
        else if (t === 'LineString') r.paths = [g.getCoordinates()];
        else if (t === 'MultiLineString') r.paths = g.getCoordinates().filter(function (p) { return p.length; });
        else if (t === 'Polygon') { r.polys = [g.getCoordinates()]; r.paths = r.polys[0]; }
        else if (t === 'MultiPolygon') g.getCoordinates().forEach(function (pg) { r.polys.push(pg); r.paths = r.paths.concat(pg); });
        r.boxes = r.paths.map(bbox); cache.set(g, r); return r;
    }
    function inRings(x, y, rings) {
        var c = false;
        rings.forEach(function (r) { for (var i = 0, j = r.length - 1; i < r.length; j = i++) { var xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } });
        return c;
    }
    var inPolys = function (x, y, polys) { return polys.some(function (p) { return inRings(x, y, p); }); };
    function bd(a, b) { var dx = Math.max(a[0] - b[2], b[0] - a[2], 0), dy = Math.max(a[1] - b[3], b[1] - a[3], 0); return Math.sqrt(dx * dx + dy * dy); }
    function psd(px, py, ax, ay, bx, by) {
        var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        var x = ax + t * dx - px, y = ay + t * dy - py; return Math.sqrt(x * x + y * y);
    }
    function sint(ax, ay, bx, by, cx, cy, dx, dy) { // parameter t pada AB bila AB memotong CD, selain itu null
        var rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx; if (den === 0) return null;
        var qx = cx - ax, qy = cy - ay, t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
        return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
    }
    function sdist(a, b, c, d) {
        if (sint(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]) !== null) return 0;
        return Math.min(psd(a[0], a[1], c[0], c[1], d[0], d[1]), psd(b[0], b[1], c[0], c[1], d[0], d[1]), psd(c[0], c[1], a[0], a[1], b[0], b[1]), psd(d[0], d[1], a[0], a[1], b[0], b[1]));
    }
    function minDist(ga, gb, limit) { // satuan peta; berhenti dini bila <= limit
        var A = parts(ga), B = parts(gb), best = 1 / 0, i, j, m, n;
        for (i = 0; i < A.paths.length; i++) if (A.paths[i].length && inPolys(A.paths[i][0][0], A.paths[i][0][1], B.polys)) return 0;
        for (j = 0; j < B.paths.length; j++) if (B.paths[j].length && inPolys(B.paths[j][0][0], B.paths[j][0][1], A.polys)) return 0;
        for (i = 0; i < A.paths.length; i++) for (j = 0; j < B.paths.length; j++) {
            if (bd(A.boxes[i], B.boxes[j]) >= best) continue;
            var pa = A.paths[i], pb = B.paths[j];
            for (m = 0; m < Math.max(pa.length - 1, 1); m++) {
                var a = pa[m], b = pa[m + 1] || a;
                if (bd([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], B.boxes[j]) >= best) continue;
                for (n = 0; n < Math.max(pb.length - 1, 1); n++) {
                    var d = sdist(a, b, pb[n], pb[n + 1] || pb[n]);
                    if (d < best) { best = d; if (best <= limit) return best; }
                }
            }
        }
        return best;
    }
    function clip(g, poly, out) { // panjang (m) bagian garis g yang berada di dalam poligon; potongan ditambahkan ke out
        var P = parts(poly), total = 0;
        parts(g).paths.forEach(function (path, pi) {
            if (bd(parts(g).boxes[pi], P.box) > 0) return;
            for (var s = 0; s < path.length - 1; s++) {
                var a = path[s], b = path[s + 1], ts = [0, 1];
                if (Math.max(a[0], b[0]) < P.box[0] || Math.min(a[0], b[0]) > P.box[2] || Math.max(a[1], b[1]) < P.box[1] || Math.min(a[1], b[1]) > P.box[3]) continue;
                P.polys.forEach(function (rings) { rings.forEach(function (r) { for (var e = 0; e < r.length - 1; e++) { var t = sint(a[0], a[1], b[0], b[1], r[e][0], r[e][1], r[e + 1][0], r[e + 1][1]); if (t !== null) ts.push(t); } }); });
                ts.sort(function (x, y) { return x - y; });
                for (var k = 0; k < ts.length - 1; k++) {
                    if (ts[k + 1] - ts[k] < 1e-9) continue;
                    var tm = (ts[k] + ts[k + 1]) / 2;
                    if (!inPolys(a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm, P.polys)) continue;
                    var p0 = [a[0] + (b[0] - a[0]) * ts[k], a[1] + (b[1] - a[1]) * ts[k]], p1 = [a[0] + (b[0] - a[0]) * ts[k + 1], a[1] + (b[1] - a[1]) * ts[k + 1]];
                    total += ol.sphere.getDistance(ol.proj.toLonLat(p0), ol.proj.toLonLat(p1));
                    if (out) out.push([p0, p1]);
                }
            }
        });
        return total;
    }

    /* ---------- Layer hasil & filter ---------- */
    var bufSrc = new ol.source.Vector(), resSrc = new ol.source.Vector(), blue = '#4c8dff';
    map.addLayer(new ol.layer.Vector({
        source: bufSrc, zIndex: 80, className: 'buf-layer',
        style: function (f, res) {
            var d = f.get('d'), t = f.getGeometry().getType(), px = Math.min(8000, Math.max(1, 2 * d / K / res));
            return new ol.style.Style({
                stroke: new ol.style.Stroke({ color: blue, width: px, lineCap: 'round', lineJoin: 'round' }),
                fill: /Polygon/.test(t) ? new ol.style.Fill({ color: blue }) : null,
                image: /Point/.test(t) ? new ol.style.Circle({ radius: Math.min(4000, d / K / res), fill: new ol.style.Fill({ color: blue }) }) : null
            });
        }
    }));
    map.addLayer(new ol.layer.Vector({ source: resSrc, zIndex: 85, style: new ol.style.Style({ stroke: new ol.style.Stroke({ color: '#7c3aed', width: 5, lineCap: 'round' }) }) }));
    var filt = new Map(), filtDesc = new Map();
    vecLayers.forEach(function (l) {
        var o = l.getStyle(); l.set('origStyle', o);
        l.setStyle(function (f, r) { var s = filt.get(l); if (s && !s.has(f)) return null; return typeof o === 'function' ? o(f, r) : o; });
        l.on('change:visible', function () { if (W.kind() === 'dash') dash(); });
    });
    function applyFilter(l, list, desc) {
        filt.set(l, new Set(list)); filtDesc.set(l, desc + ' (' + list.length + ' dari ' + l.getSource().getFeatures().length + ' objek)');
        l.changed(); toast('Filter tampilan diterapkan pada ' + W.name(l), 'ok'); if (W.kind() === 'dash') dash();
    }
    function clearFilter() { filt.clear(); filtDesc.clear(); vecLayers.forEach(function (l) { l.changed(); }); toast('Filter tampilan dihapus', 'ok'); if (W.kind() === 'dash') dash(); }

    /* ---------- UI tab Analisis ---------- */
    var pane = $('#pane-analysis'), lastSet = null;
    var lopts = function (kind) { return vecLayers.map(function (l, i) { return !kind || gkind(l) === kind ? '<option value="' + i + '">' + esc(W.name(l)) + '</option>' : ''; }).join(''); };
    pane.innerHTML =
        '<details class="acc" open><summary>Kueri atribut dan filter</summary><div class="f">' +
        '<label>Layer<select id="q-l">' + lopts() + '</select></label><label>Kolom<select id="q-k"></select></label>' +
        '<label>Operator<select id="q-o"><option value="eq">sama dengan</option><option value="ne">tidak sama dengan</option><option value="has">mengandung</option><option value="gt">&gt;</option><option value="ge">&ge;</option><option value="lt">&lt;</option><option value="le">&le;</option><option value="empty">kosong</option></select></label>' +
        '<label>Nilai<input id="q-v" type="text"></label><div class="row"><button class="btn" id="q-go">Pilih objek</button><button class="btn ghost" id="q-f">Filter tampilan</button></div>' +
        '<button class="btn ghost" id="q-cf">Hapus filter tampilan</button></div><div class="ares" id="q-r"></div></details>' +
        '<details class="acc"><summary>Buffer dan pilih berdasarkan lokasi</summary><div class="f">' +
        '<div class="hint" id="b-ref"></div><label>Jarak buffer (meter, 0 = hanya yang berpotongan)<input id="b-d" type="number" min="0" value="100"></label>' +
        '<label>Layer target<select id="b-l">' + lopts() + '</select></label><div class="row"><button class="btn" id="b-go">Jalankan</button><button class="btn ghost" id="b-f">Filter tampilan</button></div>' +
        '<button class="btn ghost" id="b-c">Hapus buffer</button></div><div class="ares" id="b-r"></div></details>' +
        '<details class="acc"><summary>Intersection garis dan poligon</summary><div class="f">' +
        '<label>Layer garis<select id="i-l">' + lopts('line') + '</select></label><label>Layer poligon<select id="i-p">' + lopts('poly') + '</select></label>' +
        '<label>Kelompokkan garis menurut<select id="i-g"></select></label><div class="row"><button class="btn" id="i-go">Hitung</button><button class="btn ghost" id="i-csv">Ekspor CSV</button></div>' +
        '<button class="btn ghost" id="i-c">Hapus tampilan hasil</button></div><div class="ares" id="i-r"></div></details>' +
        '<details class="acc"><summary>Analisis jarak (objek terdekat)</summary><div class="f"><div class="hint" id="d-ref"></div>' +
        '<label>Layer target<select id="d-l">' + lopts() + '</select></label><button class="btn" id="d-go">Cari objek terdekat</button></div><div class="ares" id="d-r"></div></details>' +
        '<button class="btn ghost" id="a-clear" style="width:100%">Hapus semua hasil analisis</button>';
    function fieldOpts(l, numericOnly) { return keysOf(l).filter(function (k) { return k !== 'Foto' && !hidden(l, k); }).map(function (k) { return '<option value="' + esc(k) + '">' + esc(l.get('fieldAliases')[k]) + '</option>'; }).join(''); }
    function refreshFields() {
        $('#q-k').innerHTML = fieldOpts(vecLayers[+$('#q-l').value]);
        var li = $('#i-l').value; $('#i-g').innerHTML = li === '' ? '' : fieldOpts(vecLayers[+li]);
        var g = $('#i-g'); for (var i = 0; i < g.options.length; i++) if (g.options[i].value === 'Jenis') g.selectedIndex = i;
    }
    $('#q-l').onchange = refreshFields; $('#i-l').onchange = refreshFields; refreshFields();
    function refInfo() {
        var s = W.selection().filter(function (x) { return hasG(x.f); }), t = s.length ? s.length + ' objek terpilih sebagai referensi: ' + esc(W.fname(s[0].f)) + (s.length > 1 ? ' dan lainnya' : '') + '.' : 'Belum ada referensi. Klik objek di peta, tabel, atau hasil pencarian.';
        $('#b-ref').innerHTML = t; $('#d-ref').innerHTML = t;
    }
    refInfo(); document.querySelector('.tabs [data-tab="analysis"]').addEventListener('click', refInfo);
    function resultList(box, items, label) {
        items.slice(0, 30).forEach(function (it) {
            var b = h('button', 'res', '<b>' + esc(fname(it.f)) + '</b><span>' + esc(label(it)) + '</span>');
            b.onclick = function () { W.select([{ f: it.f, layer: it.layer }]); fit(it.f.getGeometry().getExtent(), fname(it.f)); refInfo(); };
            box.appendChild(b);
        });
        if (items.length > 30) box.appendChild(h('div', 'cnt', '30 pertama dari ' + items.length + ' ditampilkan. Semua hasil terpilih di peta dan tabel.'));
    }
    function totals(list) {
        var a = 0, len = 0;
        list.forEach(function (it) { var t = it.f.getGeometry().getType(); if (/Polygon/.test(t)) a += areaOf(it.f); else if (/Line/.test(t)) len += lenOf(it.f); });
        return (len ? ' | panjang total ' + fmtN(len / 1000, 3) + ' km' : '') + (a ? ' | luas total ' + fmtN(a / 10000, 4) + ' ha' : '');
    }

    /* A. Kueri atribut */
    $('#q-go').onclick = function () {
        var l = vecLayers[+$('#q-l').value], k = $('#q-k').value, op = $('#q-o').value, v = $('#q-v').value.trim(), box = $('#q-r');
        var num = ['gt', 'ge', 'lt', 'le'].indexOf(op) >= 0, nv = parseFloat(v.replace(',', '.'));
        if (op !== 'empty' && !v) { toast('Isi nilai pembanding terlebih dahulu.', 'err'); return; }
        if (num && isNaN(nv)) { toast('Operator ini membutuhkan nilai berupa angka.', 'err'); return; }
        var res = l.getSource().getFeatures().filter(function (f) {
            var x = f.get(k); if (op === 'empty') return x == null || x === ''; if (x == null) return false;
            var sx = String(x).toLowerCase(), sv = v.toLowerCase(), n = parseFloat(x);
            return { eq: sx === sv, ne: sx !== sv, has: sx.indexOf(sv) >= 0, gt: n > nv, ge: n >= nv, lt: n < nv, le: n <= nv, empty: false }[op];
        });
        var desc = W.name(l) + ': ' + l.get('fieldAliases')[k] + ' ' + $('#q-o').selectedOptions[0].textContent + (op === 'empty' ? '' : ' "' + v + '"');
        lastSet = { layer: l, list: res, desc: desc }; box.innerHTML = '';
        var list = res.map(function (f) { return { f: f, layer: l }; });
        box.appendChild(h('div', 'cnt', res.length + ' dari ' + l.getSource().getFeatures().length + ' objek cocok' + (res.length ? totals(list) : '')));
        if (!res.length) { box.appendChild(h('div', 'empty', 'Tidak ada objek yang memenuhi kueri.')); W.select([]); return; }
        W.select(list); resultList(box, list, function (it) { return W.name(l) + ' | ' + l.get('fieldAliases')[k] + ': ' + (it.f.get(k) == null ? '-' : it.f.get(k)); });
        if (res.filter(hasG).length) fit(W.extentOf(list), W.name(l));
    };
    $('#q-f').onclick = function () { if (!lastSet || !lastSet.list.length) { toast('Jalankan kueri yang menghasilkan objek terlebih dahulu.', 'err'); return; } applyFilter(lastSet.layer, lastSet.list, lastSet.desc); };
    $('#q-cf').onclick = function () { if (!filt.size) toast('Tidak ada filter yang aktif.'); else clearFilter(); };

    /* B. Buffer + select by location */
    $('#b-go').onclick = function () {
        var refs = W.selection().filter(function (x) { return hasG(x.f); }), box = $('#b-r');
        if (!refs.length) { toast('Pilih objek referensi terlebih dahulu (klik objek di peta atau tabel).', 'err'); return; }
        var d = parseFloat($('#b-d').value); if (isNaN(d) || d < 0) { toast('Jarak buffer harus berupa angka 0 atau lebih.', 'err'); return; }
        var tl = vecLayers[+$('#b-l').value], dm = d / K, res = [];
        bufSrc.clear(); if (d > 0) refs.forEach(function (r) { bufSrc.addFeature(new ol.Feature({ geometry: r.f.getGeometry().clone(), d: d })); });
        box.innerHTML = '<div class="empty">Menghitung...</div>';
        setTimeout(function () {
            tl.getSource().getFeatures().forEach(function (f) {
                if (!hasG(f) || refs.some(function (r) { return r.f === f; })) return;
                var ge = f.getGeometry();
                if (refs.some(function (r) { return bd(parts(r.f.getGeometry()).box, parts(ge).box) <= dm && minDist(r.f.getGeometry(), ge, dm) <= dm; })) res.push({ f: f, layer: tl });
            });
            var rn = refs.length + ' objek referensi';
            lastSet = { layer: tl, list: res.map(function (x) { return x.f; }), desc: 'Dalam ' + fmtN(d, 0) + ' m dari ' + rn };
            box.innerHTML = ''; box.appendChild(h('div', 'cnt', res.length + ' objek ' + esc(W.name(tl)) + (d ? ' dalam jarak ' + fmtN(d, 0) + ' m' : ' berpotongan') + ' dari ' + rn + (res.length ? totals(res) : '')));
            if (!res.length) { box.appendChild(h('div', 'empty', 'Tidak ada objek target pada jarak tersebut.')); toast('Tidak ada objek ditemukan', 'err'); return; }
            W.select(res); resultList(box, res, function (it) { return W.name(tl); }); fit(ol.extent.extend(W.extentOf(res), W.extentOf(refs)), 'hasil'); toast(res.length + ' objek terpilih', 'ok');
        }, 30);
    };
    $('#b-f').onclick = function () { if (!lastSet || !lastSet.list.length) { toast('Jalankan analisis yang menghasilkan objek terlebih dahulu.', 'err'); return; } applyFilter(lastSet.layer, lastSet.list, lastSet.desc); };
    $('#b-c').onclick = function () { bufSrc.clear(); toast('Buffer dihapus'); };

    /* C. Intersection */
    var ix = null;
    $('#i-go').onclick = function () {
        if ($('#i-l').value === '' || $('#i-p').value === '') { toast('Dibutuhkan satu layer garis dan satu layer poligon.', 'err'); return; }
        var ll = vecLayers[+$('#i-l').value], pl = vecLayers[+$('#i-p').value], gk = $('#i-g').value, box = $('#i-r');
        box.innerHTML = '<div class="empty">Menghitung...</div>'; resSrc.clear();
        setTimeout(function () {
            var polys = pl.getSource().getFeatures().filter(hasG), lines = ll.getSource().getFeatures().filter(hasG), groups = {}, rows = polys.map(function (p) { return { name: fname(p), tot: 0, g: {} }; }), all = 0, pieces = [];
            lines.forEach(function (lf) {
                all += lenOf(lf); var grp = String(lf.get(gk) == null || lf.get(gk) === '' ? '(kosong)' : lf.get(gk)); groups[grp] = 1;
                polys.forEach(function (pf, i) {
                    if (bd(parts(lf.getGeometry()).box, parts(pf.getGeometry()).box) > 0) return;
                    var out = [], m = clip(lf.getGeometry(), pf.getGeometry(), out); if (!m) return;
                    rows[i].tot += m; rows[i].g[grp] = (rows[i].g[grp] || 0) + m; out.forEach(function (o) { pieces.push(o); });
                });
            });
            var gn = Object.keys(groups).sort(), inside = rows.reduce(function (s, r) { return s + r.tot; }, 0);
            ix = { rows: rows, gn: gn, all: all, pl: pl, ll: ll, gk: gk, pieces: pieces };
            var html = '<div class="cnt">Panjang ' + esc(W.name(ll)) + ' per ' + esc(W.name(pl)) + ' (km)</div><table><tr><th>' + esc(W.name(pl)) + '</th>' + gn.map(function (g) { return '<th class="n">' + esc(g) + '</th>'; }).join('') + '<th class="n">Total</th></tr>';
            rows.forEach(function (r) { html += '<tr><td>' + esc(r.name) + '</td>' + gn.map(function (g) { return '<td class="n">' + fmtN((r.g[g] || 0) / 1000, 3) + '</td>'; }).join('') + '<td class="n"><b>' + fmtN(r.tot / 1000, 3) + '</b></td></tr>'; });
            html += '</table><div class="cnt">Total di dalam poligon ' + fmtN(inside / 1000, 3) + ' km dari ' + fmtN(all / 1000, 3) + ' km panjang layer garis (' + fmtN(Math.max(0, all - inside) / 1000, 3) + ' km di luar poligon).</div><button class="btn ghost" id="i-show" style="width:100%">Tampilkan potongan di peta</button>';
            box.innerHTML = html;
            $('#i-show').onclick = function () {
                resSrc.clear(); pieces.forEach(function (s) { resSrc.addFeature(new ol.Feature(new ol.geom.LineString(s))); }); toast('Potongan hasil ditampilkan', 'ok');
            };
        }, 30);
    };
    $('#i-csv').onclick = function () {
        if (!ix) { toast('Jalankan perhitungan intersection terlebih dahulu.', 'err'); return; }
        var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }, hd = [W.name(ix.pl)].concat(ix.gn.map(function (g) { return g + ' (m)'; }), ['Total (m)']);
        var csv = [hd.map(q).join(',')].concat(ix.rows.map(function (r) { return [q(r.name)].concat(ix.gn.map(function (g) { return (r.g[g] || 0).toFixed(2); }), [r.tot.toFixed(2)]).join(','); })).join('\r\n');
        var a = h('a'), u = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.href = u; a.download = 'intersection.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); toast('Hasil intersection diekspor ke CSV', 'ok');
    };
    $('#i-c').onclick = function () { resSrc.clear(); toast('Tampilan hasil dihapus'); };

    /* D. Jarak terdekat */
    $('#d-go').onclick = function () {
        var refs = W.selection().filter(function (x) { return hasG(x.f); }), box = $('#d-r');
        if (!refs.length) { toast('Pilih satu objek referensi terlebih dahulu.', 'err'); return; }
        var r = refs[0], tl = vecLayers[+$('#d-l').value], list = [];
        box.innerHTML = '<div class="empty">Menghitung...</div>';
        setTimeout(function () {
            tl.getSource().getFeatures().forEach(function (f) { if (f !== r.f && hasG(f)) list.push({ f: f, layer: tl, d: minDist(r.f.getGeometry(), f.getGeometry(), 0) * K }); });
            list.sort(function (a, b) { return a.d - b.d; }); list = list.slice(0, 5); box.innerHTML = '';
            box.appendChild(h('div', 'cnt', '5 objek ' + esc(W.name(tl)) + ' terdekat dari ' + esc(fname(r.f)) + ' (jarak minimum antar geometri)'));
            if (!list.length) { box.appendChild(h('div', 'empty', 'Layer target tidak memiliki objek lain.')); return; }
            resultList(box, list, function (it) { return it.d === 0 ? 'Bersinggungan atau berpotongan (0 m)' : fmtN(it.d, 1) + ' m'; });
        }, 30);
    };
    $('#a-clear').onclick = function () {
        if (!bufSrc.getFeatures().length && !resSrc.getFeatures().length && !filt.size) { toast('Tidak ada hasil analisis untuk dihapus.'); return; }
        W.confirmBox('Hapus buffer, hasil intersection, dan filter tampilan?').then(function (ok) { if (!ok) return; bufSrc.clear(); resSrc.clear(); filt.clear(); filtDesc.clear(); vecLayers.forEach(function (l) { l.changed(); }); lastSet = null; ix = null; ['#q-r', '#b-r', '#i-r', '#d-r'].forEach(function (s) { $(s).innerHTML = ''; }); toast('Hasil analisis dihapus', 'ok'); if (W.kind() === 'dash') dash(); });
    };

    /* ---------- Dashboard ---------- */
    var PAL = ['#1e5bd8', '#4c8dff', '#86b3ff', '#2a3f6b', '#9db4d8', '#5b6f95', '#c4d6f5', '#0f3a8a'];
    var D = { layer: 0, field: '' };
    function feats(l) { var s = filt.get(l); return l.getSource().getFeatures().filter(function (f) { return !s || s.has(f); }); }
    function catFields(l) {
        var fs = l.getSource().getFeatures();
        return keysOf(l).filter(function (k) {
            if (k === 'Foto' || hidden(l, k)) return false;
            var vals = fs.map(function (f) { return f.get(k); }).filter(function (v) { return v != null && v !== ''; });
            if (!vals.length || vals.every(function (v) { return typeof v === 'number'; })) return false;
            var n = Object.keys(vals.reduce(function (o, v) { o[v] = 1; return o; }, {})).length; return n >= 2 && n <= 12 && n < vals.length;
        });
    }
    function bars(items, fmt, title) {
        var max = Math.max.apply(null, items.map(function (i) { return i.v; })) || 1;
        return '<div class="chart"><h4>' + esc(title) + '</h4>' + items.map(function (it, i) { return '<div class="bar"><span class="bl" title="' + esc(it.l) + '">' + esc(it.l) + '</span><div class="bt"><i style="width:' + it.v / max * 100 + '%;background:' + PAL[i % PAL.length] + '"></i></div><b>' + fmt(it.v) + '</b></div>'; }).join('') + '</div>';
    }
    function donut(items) {
        var tot = items.reduce(function (s, i) { return s + i.v; }, 0), off = 0; if (!tot) return '';
        var seg = items.map(function (it, i) { var p = it.v / tot * 100, c = '<circle r="15.9155" cx="18" cy="18" fill="none" stroke="' + PAL[i % PAL.length] + '" stroke-width="7" stroke-dasharray="' + p + ' ' + (100 - p) + '" stroke-dashoffset="' + -off + '"/>'; off += p; return c; }).join('');
        return '<div class="donut"><svg viewBox="0 0 36 36" role="img" aria-label="Diagram proporsi">' + seg + '</svg><ul>' + items.map(function (it, i) { return '<li><i style="background:' + PAL[i % PAL.length] + '"></i>' + esc(it.l) + ' ' + fmtN(it.v / tot * 100, 1) + '%</li>'; }).join('') + '</ul></div>';
    }
    function dash() {
        var vis = vecLayers.filter(function (l) { return l.getVisible(); }), total = 0, shown = 0, area = 0, len = 0, banners = '';
        vecLayers.forEach(function (l) {
            total += l.getSource().getFeatures().length; feats(l).forEach(function (f) { if (l.getVisible()) shown++; });
            if (l.getVisible()) feats(l).filter(hasG).forEach(function (f) { var t = f.getGeometry().getType(); if (/Polygon/.test(t)) area += areaOf(f); else if (/Line/.test(t)) len += lenOf(f); });
        });
        filtDesc.forEach(function (d) { banners += '<div class="banner">Filter aktif: ' + esc(d) + '</div>'; });
        var html = banners + '<div class="kpis"><div class="kpi"><b>' + shown + (shown !== total ? ' / ' + total : '') + '</b><span>Objek (layer aktif)</span></div><div class="kpi"><b>' + vis.length + ' / ' + vecLayers.length + '</b><span>Layer data aktif</span></div>' +
            '<div class="kpi"><b>' + fmtN(area / 10000, 2) + ' ha</b><span>Luas wilayah</span></div><div class="kpi"><b>' + fmtN(len / 1000, 2) + ' km</b><span>Panjang garis</span></div></div>' +
            '<label style="display:grid;gap:3px;font-size:12px;color:var(--mut)">Layer<select id="d-sel" class="srch" style="margin:0">' + lopts() + '</select></label>';
        var l = vecLayers[D.layer], fs = feats(l), all = l.getSource().getFeatures().length, kind = gkind(l), cf = catFields(l);
        html += '<div class="cnt">' + fs.length + ' dari ' + all + ' objek ' + esc(W.name(l)) + (fs.length !== all ? ' (hasil filter)' : '') + '</div>';
        if (cf.length) {
            if (cf.indexOf(D.field) < 0) D.field = cf[0];
            html += '<label style="display:grid;gap:3px;font-size:12px;color:var(--mut)">Klasifikasi<select id="d-f" class="srch" style="margin:0">' + cf.map(function (k) { return '<option value="' + esc(k) + '"' + (k === D.field ? ' selected' : '') + '>' + esc(l.get('fieldAliases')[k]) + '</option>'; }).join('') + '</select></label>';
            var g = {}; fs.forEach(function (f) { var c = f.get(D.field) == null || f.get(D.field) === '' ? '(kosong)' : String(f.get(D.field)); g[c] = g[c] || { n: 0, m: 0 }; g[c].n++; if (hasG(f)) g[c].m += kind === 'poly' ? areaOf(f) : kind === 'line' ? lenOf(f) : 0; });
            var cats = Object.keys(g).sort(function (a, b) { return g[b].n - g[a].n; });
            html += donut(cats.map(function (c) { return { l: c, v: g[c].n }; })) + bars(cats.map(function (c) { return { l: c, v: g[c].n }; }), function (v) { return v; }, 'Jumlah objek per ' + l.get('fieldAliases')[D.field]);
            if (kind === 'line') html += bars(cats.map(function (c) { return { l: c, v: g[c].m / 1000 }; }), function (v) { return fmtN(v, 2) + ' km'; }, 'Panjang per ' + l.get('fieldAliases')[D.field]);
            if (kind === 'poly') html += bars(cats.map(function (c) { return { l: c, v: g[c].m / 10000 }; }), function (v) { return fmtN(v, 1) + ' ha'; }, 'Luas per ' + l.get('fieldAliases')[D.field]);
        }
        if (kind === 'poly') html += bars(fs.filter(hasG).map(function (f) { return { l: fname(f), v: areaOf(f) / 10000 }; }).sort(function (a, b) { return b.v - a.v; }), function (v) { return fmtN(v, 1) + ' ha'; }, 'Luas per objek (dihitung dari geometri)');
        var q = [], nogeo = fs.filter(function (f) { return !hasG(f); }).length;
        keysOf(l).forEach(function (k) { if (hidden(l, k)) return; var e = fs.filter(function (f) { return f.get(k) == null || f.get(k) === ''; }).length; if (e) q.push(l.get('fieldAliases')[k] + ': ' + e + ' kosong'); });
        if (nogeo) q.push(nogeo + ' objek tanpa geometri');
        html += '<div class="chart"><h4>Catatan kualitas data</h4><div class="hint">' + (q.length ? esc(q.join('; ')) : 'Tidak ada nilai kosong.') + '</div></div>';
        var b = W.panel('dash', 'Dashboard informasi', html);
        $('#d-sel', b).value = D.layer; $('#d-sel', b).onchange = function () { D.layer = +this.value; D.field = ''; dash(); };
        if ($('#d-f', b)) $('#d-f', b).onchange = function () { D.field = this.value; dash(); };
    }
    /* ---------- Toolbar ---------- */
    var tb = $('#toolbar'), hr = h('hr'); tb.appendChild(hr);
    function btn(ic, t, fn) { var b = h('button', 'tbtn', '<i class="fas fa-' + ic + '"></i>'); b.title = t; b.setAttribute('aria-label', t); b.onclick = fn; tb.appendChild(b); }
    btn('flask', 'Analisis spasial', function () {
        document.body.classList.remove('sb-collapsed'); document.body.classList.add('sb-open'); document.querySelector('.tabs [data-tab="analysis"]').click(); setTimeout(function () { map.updateSize(); }, 280);
    });
    btn('chart-bar', 'Dashboard informasi', dash);
})();
