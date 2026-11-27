/* webgis-export.js - Tahap 3b: ekspor PNG dan cetak peta (judul, legenda, skala grafis, arah utara, sumber, tanggal).
   Peta dirender ulang pada ukuran lembar kertas, digabung di canvas, lalu ukuran peta dikembalikan. */
(function () {
    'use strict';
    var W = window.WebGIS, $ = W.$, h = W.h, esc = W.esc, toast = W.toast, view = W.view, vecLayers = W.vecLayers;
    var PAPER = { A5: [148, 210], A4: [210, 297], A3: [297, 420] }, DPI = 150, S = DPI / 96;
    var O = { title: '', paper: 'A4', orient: 'landscape', legend: true, scale: true, north: true, source: true };

    function swatch(l, label) { // warna legenda diambil dari style layer, bukan dari gambar (aman dari canvas tainted)
        var st = l.get('origStyle') || l.getStyle(), f = l.getSource().getFeatures().filter(function (x) {
            return x.getGeometry() && Object.keys(x.getProperties()).some(function (k) { return k !== 'geometry' && String(x.get(k)) === label; });
        })[0], col = '#9aa7b8', line = false;
        try {
            var s = typeof st === 'function' ? st(f || l.getSource().getFeatures()[0], 1) : st; s = [].concat(s)[0];
            var fl = s && s.getFill && s.getFill(), sk = s && s.getStroke && s.getStroke();
            if (fl && fl.getColor()) col = fl.getColor(); else if (sk) { col = sk.getColor(); line = true; }
            if (typeof col !== 'string') col = ol.color.asString ? ol.color.asString(col) : '#9aa7b8';
        } catch (e) { }
        return { col: col, line: line };
    }
    function trunc(ctx, t, w) { if (ctx.measureText(t).width <= w) return t; while (t.length > 1 && ctx.measureText(t + '\u2026').width > w) t = t.slice(0, -1); return t + '\u2026'; }
    function rrect(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function nice(m) { var p = Math.pow(10, Math.floor(Math.log10(m))), n = m / p; return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * p; }
    var busy = function (on) { var b = $('#busy'); if (on && !b) document.body.appendChild(h('div', '', 'Menyiapkan peta...')).id = 'busy'; if (!on && b) b.remove(); };

    function drawOverlays(ctx, o, fx, fy, fw, fh, resolution) {
        var fs = 12 * S, pad = 10 * S;
        ctx.textBaseline = 'middle';
        W.tips().forEach(function (t) { // label hasil pengukuran
            var px = map.getPixelFromCoordinate(t.coord); if (!px) return;
            ctx.font = 'bold ' + 11 * S + 'px Arial'; var w = ctx.measureText(t.text).width + 12 * S, x = fx + px[0] * S - w / 2, y = fy + px[1] * S - 30 * S;
            ctx.fillStyle = '#17233a'; rrect(ctx, x, y, w, 20 * S, 5 * S); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(t.text, x + 6 * S, y + 10 * S);
        });
        if (o.north) { // arah utara mengikuti rotasi peta
            var cx = fx + fw - 34 * S, cy = fy + 52 * S, r = 20 * S;
            ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(0, 0, r + 8 * S, 0, 7); ctx.fill();
            ctx.rotate(view.getRotation()); ctx.fillStyle = '#17233a'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * .55, r * .7); ctx.lineTo(0, r * .3); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#9aa7b8'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(-r * .55, r * .7); ctx.lineTo(0, r * .3); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#17233a'; ctx.font = 'bold ' + 13 * S + 'px Arial'; ctx.textAlign = 'center'; ctx.fillText('U', 0, -r - 9 * S); ctx.restore(); ctx.textAlign = 'left';
        }
        if (o.scale) { // skala grafis
            var mpp = ol.proj.getPointResolution('EPSG:3857', resolution, view.getCenter(), 'm'), m = nice(mpp * 130), len = m / mpp * S, x0 = fx + fw - len - 20 * S, y0 = fy + fh - 22 * S;
            ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(x0 - 8 * S, y0 - 20 * S, len + 16 * S, 36 * S);
            [0, 1].forEach(function (i) { ctx.fillStyle = i ? '#fff' : '#17233a'; ctx.fillRect(x0 + len / 2 * i, y0, len / 2, 6 * S); });
            ctx.strokeStyle = '#17233a'; ctx.lineWidth = S; ctx.strokeRect(x0, y0, len, 6 * S); ctx.fillStyle = '#17233a'; ctx.font = 11 * S + 'px Arial'; ctx.textAlign = 'center';
            var lab = function (v) { return v >= 1000 ? v / 1000 + ' km' : v + ' m'; };
            ctx.fillText('0', x0, y0 - 8 * S); ctx.fillText(lab(m / 2), x0 + len / 2, y0 - 8 * S); ctx.fillText(lab(m), x0 + len, y0 - 8 * S); ctx.textAlign = 'left';
        }
        if (o.legend) { // legenda layer yang sedang tampil
            var rows = [];
            vecLayers.filter(function (l) { return l.getVisible(); }).forEach(function (l) { rows.push({ t: W.name(l), b: 1 }); W.legend(l).forEach(function (e) { rows.push({ t: e.text, s: swatch(l, e.text) }); }); });
            if (rows.length) {
                var lh = 18 * S, mw = 0; ctx.font = fs + 'px Arial'; rows.forEach(function (r) { mw = Math.max(mw, ctx.measureText(r.t).width); });
                var bw = Math.min(mw + 40 * S + pad * 2, fw * .45), bh = rows.length * lh + pad * 2 + lh, bx = fx + pad, by = fy + fh - bh - pad;
                ctx.fillStyle = 'rgba(255,255,255,.92)'; rrect(ctx, bx, by, bw, bh, 8 * S); ctx.fill(); ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
                ctx.fillStyle = '#17233a'; ctx.font = 'bold ' + fs + 'px Arial'; ctx.fillText('Legenda', bx + pad, by + pad + lh / 2);
                rows.forEach(function (r, i) {
                    var y = by + pad + lh * (i + 1) + lh / 2;
                    if (r.b) { ctx.font = 'bold ' + fs + 'px Arial'; ctx.fillStyle = '#1647ad'; ctx.fillText(trunc(ctx, r.t, bw - pad * 2), bx + pad, y); return; }
                    ctx.fillStyle = r.s.col; if (r.s.line) ctx.fillRect(bx + pad, y - 2 * S, 22 * S, 4 * S); else { ctx.fillRect(bx + pad, y - 6 * S, 22 * S, 12 * S); ctx.strokeStyle = '#8a97a8'; ctx.lineWidth = S * .5; ctx.strokeRect(bx + pad, y - 6 * S, 22 * S, 12 * S); }
                    ctx.fillStyle = '#17233a'; ctx.font = fs + 'px Arial'; ctx.fillText(trunc(ctx, r.t, bw - pad * 2 - 30 * S), bx + pad + 28 * S, y);
                });
            }
        }
    }
    function compose(o, noBase) {
        return new Promise(function (resolve, reject) {
            var d = PAPER[o.paper], pw = o.orient === 'landscape' ? d[1] : d[0], ph = o.orient === 'landscape' ? d[0] : d[1];
            var CW = Math.round(pw * DPI / 25.4), CH = Math.round(ph * DPI / 25.4), headH = Math.round((o.title ? 56 : 12) * S), footH = Math.round(28 * S);
            var fw = CW, fh = CH - headH - footH, size = [Math.round(fw / S), Math.round(fh / S)];
            var view0 = { c: view.getCenter(), r: view.getResolution(), rot: view.getRotation() }, oldSize = map.getSize(), ext0 = view.calculateExtent(oldSize), oldPR = map.pixelRatio_;
            var base = W.baseInfo(), hid = noBase && base.layer && base.layer.getVisible();
            if (hid) base.layer.setVisible(false);
            var done = false, finish = function (err, cv) {
                if (done) return; done = true;
                if (typeof oldPR === 'number') map.pixelRatio_ = oldPR; map.setSize(oldSize);
                view.setCenter(view0.c); view.setResolution(view0.r); view.setRotation(view0.rot); if (hid) base.layer.setVisible(true); map.updateSize(); map.renderSync();
                err ? reject(err) : resolve(cv);
            };
            if (typeof oldPR === 'number') map.pixelRatio_ = S;
            map.setSize(size); view.fit(ext0, { size: size, constrainResolution: false }); view.setRotation(view0.rot);
            var timer = setTimeout(function () { toast('Sebagian tile belum selesai dimuat; hasil ekspor bisa belum lengkap.', 'err'); render(); }, 20000);
            map.once('rendercomplete', function () { clearTimeout(timer); render(); });
            map.renderSync();
            function render() {
                if (done) return;
                try {
                    var cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; var ctx = cv.getContext('2d');
                    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CW, CH);
                    if (o.title) { ctx.fillStyle = '#1e5bd8'; ctx.fillRect(0, 0, CW, headH); ctx.fillStyle = '#fff'; ctx.font = 'bold ' + 24 * S + 'px Arial'; ctx.textBaseline = 'middle'; ctx.fillText(trunc(ctx, o.title, CW - 40 * S), 20 * S, headH / 2); }
                    ctx.save(); ctx.beginPath(); ctx.rect(0, headH, fw, fh); ctx.clip();
                    Array.prototype.forEach.call(map.getViewport().querySelectorAll('.ol-layer canvas, canvas.ol-layer'), function (c) {
                        if (!c.width || c.closest('.ol-overviewmap')) return;
                        ctx.globalAlpha = Number((c.parentNode.style.opacity || c.style.opacity) === '' ? 1 : (c.parentNode.style.opacity || c.style.opacity));
                        var m = c.style.transform && c.style.transform.match(/^matrix\(([^\(]*)\)$/);
                        m = m ? m[1].split(',').map(Number) : [parseFloat(c.style.width) / c.width, 0, 0, parseFloat(c.style.height) / c.height, 0, 0];
                        ctx.setTransform(m[0] * S, m[1] * S, m[2] * S, m[3] * S, m[4] * S, m[5] * S + headH); ctx.drawImage(c, 0, 0);
                    });
                    ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
                    ctx.save(); ctx.beginPath(); ctx.rect(0, headH, fw, fh); ctx.clip(); drawOverlays(ctx, o, 0, headH, fw, fh, view.getResolution()); ctx.restore();
                    ctx.strokeStyle = '#1e5bd8'; ctx.lineWidth = 2 * S; ctx.strokeRect(1, headH, CW - 2, fh);
                    var date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), names = vecLayers.filter(function (l) { return l.getVisible(); }).map(W.name).join(', ');
                    ctx.fillStyle = '#66758c'; ctx.font = 10 * S + 'px Arial'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; var right = 'Dibuat ' + date + ' | EPSG:3857'; ctx.fillText(right, CW - 12 * S, CH - footH / 2); ctx.textAlign = 'left';
                    if (o.source) ctx.fillText(trunc(ctx, 'Sumber: ' + (names ? 'data ' + names + '; ' : '') + base.name + (base.attr ? ' - ' + base.attr : ''), CW - ctx.measureText(right).width - 40 * S), 12 * S, CH - footH / 2);
                    ctx.getImageData(0, 0, 1, 1); // melempar SecurityError bila canvas tainted (CORS)
                    finish(null, cv);
                } catch (e) { finish(e); }
            }
        });
    }
    function build(action) {
        var base = W.baseInfo(), risky = base.layer && base.layer.getSource().crossOrigin == null, go = function (noBase) {
            busy(true);
            compose(O, noBase).then(function (cv) { busy(false); action(cv); }, function (e) {
                busy(false);
                if (!noBase && e && e.name === 'SecurityError') { W.confirmBox('Peta dasar "' + base.name + '" menolak ekspor gambar (CORS). Ekspor tanpa peta dasar?', 'Ekspor tanpa peta dasar').then(function (ok) { if (ok) go(true); }); }
                else toast('Ekspor gagal: ' + (e && e.message ? e.message : 'kesalahan tidak dikenal') + '. Coba ukuran kertas lebih kecil.', 'err');
            });
        };
        if (risky) W.confirmBox('Peta dasar "' + base.name + '" tidak mengizinkan ekspor gambar (batasan CORS). Ekspor tanpa peta dasar? Alternatif: pilih OpenStreetMap, Esri, atau CARTO di tab Peta dasar.', 'Ekspor tanpa peta dasar').then(function (ok) { if (ok) go(true); });
        else go(false);
    }
    function savePng(cv) {
        cv.toBlob(function (b) {
            if (!b) { toast('Gagal membuat berkas PNG.', 'err'); return; }
            var a = h('a'), u = URL.createObjectURL(b), n = new Date(); a.href = u; a.download = 'peta_' + n.toISOString().slice(0, 10) + '.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
            toast('Peta diekspor ke PNG (' + cv.width + ' x ' + cv.height + ' px)', 'ok');
        }, 'image/png');
    }
    function printCv(cv) {
        var f = h('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
        var d = f.contentWindow.document; d.open(); d.write('<!doctype html><title>Cetak peta</title><style>@page{size:' + O.paper + ' ' + O.orient + ';margin:0}html,body{margin:0}img{width:100%;display:block}</style><img src="' + cv.toDataURL('image/png') + '">'); d.close();
        d.querySelector('img').onload = function () { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(function () { f.remove(); }, 3000); };
    }
    function openPanel() {
        if (!O.title) O.title = $('#app-name').textContent;
        var yn = function (id, t, v) { return '<label class="ck"><input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '>' + t + '</label>'; };
        var b = W.panel('export', 'Ekspor dan cetak peta', '<div class="fgrid"><label>Judul peta<input type="text" id="x-t" value="' + esc(O.title) + '"></label>' +
            '<label>Ukuran kertas<select id="x-p"><option>A5</option><option>A4</option><option>A3</option></select></label><label>Orientasi<select id="x-o"><option value="landscape">Lanskap</option><option value="portrait">Potret</option></select></label>' +
            yn('x-l', 'Legenda', O.legend) + yn('x-s', 'Skala grafis', O.scale) + yn('x-n', 'Arah utara', O.north) + yn('x-r', 'Sumber data dan tanggal', O.source) +
            '<button class="btn" id="x-png">Unduh PNG</button><button class="btn ghost" id="x-pr">Cetak peta</button><div class="hint">Cakupan peta mengikuti tampilan saat ini dan disesuaikan dengan ukuran kertas. Resolusi 150 dpi.</div></div>');
        $('#x-p', b).value = O.paper; $('#x-o', b).value = O.orient;
        var read = function () { O.title = $('#x-t', b).value.trim(); O.paper = $('#x-p', b).value; O.orient = $('#x-o', b).value; O.legend = $('#x-l', b).checked; O.scale = $('#x-s', b).checked; O.north = $('#x-n', b).checked; O.source = $('#x-r', b).checked; };
        $('#x-png', b).onclick = function () { read(); build(savePng); };
        $('#x-pr', b).onclick = function () { read(); build(printCv); };
    }
    var tb = $('#toolbar'); tb.appendChild(h('hr'));
    var bt = h('button', 'tbtn', '<i class="fas fa-print"></i>'); bt.title = 'Ekspor dan cetak peta'; bt.setAttribute('aria-label', 'Ekspor dan cetak peta'); bt.onclick = openPanel; tb.appendChild(bt);
})();
