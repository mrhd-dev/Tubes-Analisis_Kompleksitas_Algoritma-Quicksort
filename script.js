"use strict";
// Data penduduk BPS (167 record: 33 provinsi x tahun sensus/SUPAS 1971-2010) dimuat dari data-bps.js
// sebagai `bpsData` = [{wilayah, tahun, populasi}, ...]. File itu harus dimuat sebelum script ini.
const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("id-ID");
let history = [];

function partition3(a, lo, hi, key, stats = null) {
  const pivot = a[hi][key];
  let lt = lo, i = lo, gt = hi;
  while (i <= gt) {
    if (stats) stats.comparisons++;
    if (a[i][key] < pivot) {
      [a[lt], a[i]] = [a[i], a[lt]];
      lt++;
      i++;
    } else {
      if (stats) stats.comparisons++;
      if (a[i][key] > pivot) {
        [a[i], a[gt]] = [a[gt], a[i]];
        gt--;
      } else {
        i++;
      }
    }
  }
  return [lt, gt];
}

function quickSortIterative(a, key = "populasi", stats = null) {
  const stack = [[0, a.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    if (lo >= hi) continue;
    const [lt, gt] = partition3(a, lo, hi, key, stats);
    // Push the larger side first so the smaller side is processed next.
    if (lt - lo > hi - gt) {
      if (lo < lt - 1) stack.push([lo, lt - 1]);
      if (gt + 1 < hi) stack.push([gt + 1, hi]);
    } else {
      if (gt + 1 < hi) stack.push([gt + 1, hi]);
      if (lo < lt - 1) stack.push([lo, lt - 1]);
    }
  }
  return a;
}

function quickSortRecursive(a, key = "populasi", stats = null, lo = 0, hi = a.length - 1) {
  if (lo >= hi) return a;
  const [lt, gt] = partition3(a, lo, hi, key, stats);
  quickSortRecursive(a, key, stats, lo, lt - 1);
  quickSortRecursive(a, key, stats, gt + 1, hi);
  return a;
}

function makeInput(n, scenario) {
  let seed = (n * 2654435761) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  // 1) Data asli BPS dulu, urutannya diacak agar tidak mengikuti urutan tabel.
  //    Jika n <= jumlah data asli, cukup ambil n record asli (tanpa pengulangan).
  const rows = shuffle(bpsData.map(d => ({...d, asli: true}))).slice(0, n);
  // 2) Jika n lebih besar, tambahkan record hasil augmentasi: ambil record asli secara acak,
  //    lalu kalikan populasinya dengan faktor acak 0,8-1,2 supaya nilainya bervariasi
  //    (bukan duplikat persis). Wilayah dan tahun tetap dari record asal.
  while (rows.length < n) {
    const base = bpsData[Math.floor(rand() * bpsData.length)];
    rows.push({
      wilayah: base.wilayah,
      tahun: base.tahun,
      populasi: Math.round(base.populasi * (0.8 + rand() * 0.4)),
      asli: false
    });
  }
  shuffle(rows);
  if (scenario === "sorted" || scenario === "nearly") {
    rows.sort((a, b) => a.populasi - b.populasi);
    if (scenario === "nearly") {
      const swaps = Math.max(1, Math.floor(n * .02));
      for (let j = 0; j < swaps; j++) {
        const x = Math.floor(rand() * n), y = Math.floor(rand() * n);
        [rows[x], rows[y]] = [rows[y], rows[x]];
      }
    }
  } else if (scenario === "equal") {
    for (const row of rows) row.populasi = 1000000;
  }
  return rows;
}

function measure(sorter, source) {
  // Warm-up first, and keep data preparation outside every timed interval.
  sorter(source.map(row => ({...row})), "populasi");
  // Pick a batch size from a pilot run so tiny inputs clear timer granularity
  // without repeating expensive worst-case sorts too many times.
  const pilot = source.map(row => ({...row}));
  const pilotStart = performance.now();
  sorter(pilot, "populasi");
  const pilotDuration = performance.now() - pilotStart;
  const repeats = Math.max(1, Math.min(1000, Math.ceil(8 / Math.max(pilotDuration, 0.001))));
  const durations = [];
  for (let i = 0; i < 7; i++) {
    const copies = Array.from({length: repeats}, () => source.map(row => ({...row})));
    const start = performance.now();
    for (const copy of copies) sorter(copy, "populasi");
    durations.push((performance.now() - start) / repeats);
  }
  durations.sort((a, b) => a - b);

  // Count comparisons separately so counter overhead is excluded from timing.
  const countInput = source.map(row => ({...row}));
  const stats = {comparisons: 0};
  sorter(countInput, "populasi", stats);
  return {time: durations[Math.floor(durations.length / 2)], comparisons: stats.comparisons};
}

function scenarioLabel(scenario) {
  return ({random:"acak", sorted:"sudah terurut", nearly:"hampir terurut", equal:"semua nilainya sama"})[scenario];
}

function scenarioComplexity(scenario) {
  return ({
    random: {main:"Rata-rata O(n log n)", detail:"terburuk O(n²)"},
    sorted: {main:"O(n²) pada pivot terakhir", detail:"kasus terburuk Quick Sort"},
    nearly: {main:"umumnya O(n log n)", detail:"dapat menjadi O(n²)"},
    equal: {main:"O(n)", detail:"partisi 3 arah · semua kunci sama"}
  })[scenario];
}

function renderSample() {
  $("sampleRows").innerHTML = bpsData.map(d => `<tr><td>${d.wilayah}</td><td class="num">${d.tahun}</td><td class="num">${fmt.format(d.populasi)}</td></tr>`).join("");
}

function renderRows(result) {
  const rows = [];
  if (result.iter) rows.push({name:"Iteratif", data:result.iter, dot:""});
  if (result.rec) rows.push({name:"Rekursif", data:result.rec, dot:" orange"});
  const complexity = scenarioComplexity(result.scenario);
  $("complexitySummary").textContent = complexity.main;
  $("results").innerHTML = rows.map(row => `<tr>
    <td><span class="alg"><i class="dot${row.dot}"></i>Quick Sort ${row.name}</span></td>
    <td class="num">${fmt.format(result.n)}</td>
    <td class="num">${row.data.time.toFixed(4)} ms</td>
    <td class="num">${fmt.format(row.data.comparisons)}</td>
    <td class="complexity-cell"><span>${complexity.main}</span><small>${complexity.detail}</small></td>
  </tr>`).join("");
}

function drawChart() {
  const scenario = $("scenario").value;
  const data = history.filter(row => row.scenario === scenario).sort((a, b) => a.n - b.n);
  const canvas = $("chart"), rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (!rect.width || !rect.height) return;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const c = canvas.getContext("2d");
  c.scale(dpr, dpr);
  const w = rect.width, h = rect.height, p = {l:49, r:15, t:14, b:36};
  const vals = data.flatMap(row => [row.iter?.time, row.rec?.time]).filter(Number.isFinite);
  const max = Math.max(...vals, 0.001) * 1.15;
  const nMax = Math.max(...data.map(row => row.n), 1);
  const y = value => h - p.b - (value / max) * (h - p.t - p.b);
  const x = n => p.l + (n / nMax) * (w - p.l - p.r);
  c.font = "11px system-ui";
  c.fillStyle = "#7a887f";
  c.strokeStyle = "#e5ebe6";
  c.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const yy = p.t + k * (h - p.t - p.b) / 3;
    c.beginPath(); c.moveTo(p.l, yy); c.lineTo(w - p.r, yy); c.stroke();
    const value = max * (1 - k / 3);
    c.fillText(value >= 10 ? value.toFixed(0) : value.toFixed(2), 3, yy + 4);
  }
  for (const [key, color] of [["iter", "#7165d6"], ["rec", "#eb765b"]]) {
    c.strokeStyle = color; c.lineWidth = 2.5; c.lineJoin = "round"; c.beginPath();
    const points = data.filter(row => Number.isFinite(row[key]?.time));
    points.forEach((row, i) => {
      const xx = x(row.n), yy = y(row[key].time);
      if (i === 0) c.moveTo(xx, yy); else c.lineTo(xx, yy);
    });
    if (points.length > 1) c.stroke();
    points.forEach(row => {
      c.fillStyle = color; c.beginPath(); c.arc(x(row.n), y(row[key].time), 3.5, 0, Math.PI * 2); c.fill();
    });
  }
  c.fillStyle = "#7a887f"; c.textAlign = "center";
  for (let k = 0; k <= 4; k++) c.fillText(fmt.format(Math.round(nMax * k / 4)), p.l + k * (w - p.l - p.r) / 4, h - 10);
  c.textAlign = "left";
  if (!data.length) {
    c.fillStyle = "#7a887f"; c.textAlign = "center";
    c.fillText("Grafik muncul setelah eksperimen dijalankan", w / 2, h / 2);
  }
}

function sizeLimit() {
  return ["sorted", "nearly"].includes($("scenario").value) ? 1000 : 10000;
}

function syncSize(value) {
  const max = sizeLimit();
  const n = Math.max(10, Math.min(max, Math.round(Number(value) || 10)));
  $("size").value = n;
  $("sizeRange").value = n;
}

function updateSizeLimit() {
  const max = sizeLimit();
  $("size").max = max;
  $("sizeRange").max = max;
  $("sizeHint").textContent = `maks. ${fmt.format(max)} untuk skenario ini`;
  syncSize($("size").value);
}

function runOne(n, scenario) {
  const source = makeInput(n, scenario);
  const selected = $("version").value;
  const iter = selected !== "recursive" ? measure(quickSortIterative, source) : null;
  const rec = selected !== "iterative" ? measure(quickSortRecursive, source) : null;
  const checks = [];
  if (iter) checks.push(quickSortIterative(source.map(row => ({...row})), "populasi"));
  if (rec) checks.push(quickSortRecursive(source.map(row => ({...row})), "populasi"));
  const valid = checks.every(sorted => sorted.every((row, i) => i === 0 || sorted[i - 1].populasi <= row.populasi));
  const asli = source.filter(row => row.asli).length;
  return {n, iter, rec, scenario, valid, asli};
}

function showResult(result) {
  renderRows(result);
  $("iterMetric").textContent = result.iter ? result.iter.time.toFixed(4) + " ms" : "—";
  $("recMetric").textContent = result.rec ? result.rec.time.toFixed(4) + " ms" : "—";
  $("sortedMetric").textContent = result.valid ? fmt.format(result.n) : "Gagal";
  $("summary").textContent = `${fmt.format(result.n)} elemen (${fmt.format(result.asli)} data asli BPS + ${fmt.format(result.n - result.asli)} augmentasi) · data ${scenarioLabel(result.scenario)} · hasil urut naik`;
  $("scenarioPill").textContent = scenarioLabel(result.scenario).toUpperCase();
  drawChart();
}

$("size").addEventListener("input", event => syncSize(event.target.value));
$("sizeRange").addEventListener("input", event => syncSize(event.target.value));
$("scenario").addEventListener("change", updateSizeLimit);
$("scenario").addEventListener("change", () => {
  const scenario = $("scenario").value;
  $("scenarioPill").textContent = scenarioLabel(scenario).toUpperCase();
  $("summary").textContent = "Jalankan eksperimen untuk melihat hasil.";
  $("complexitySummary").textContent = scenarioComplexity(scenario).main;
  $("results").innerHTML = '<tr><td colspan="5" class="empty">Jalankan eksperimen pada skenario ini untuk melihat hasil.</td></tr>';
  $("iterMetric").textContent = "—";
  $("recMetric").textContent = "—";
  $("sortedMetric").textContent = "—";
  drawChart();
});

$("run").addEventListener("click", () => {
  const btn = $("run"), n = Number($("size").value), scenario = $("scenario").value;
  if (!Number.isFinite(n) || n < 10 || n > sizeLimit()) { syncSize(n); return; }
  btn.disabled = true;
  $("runSeries").disabled = true;
  $("status").textContent = $("version").value === "both"
    ? "Pemanasan dan pengukuran kedua algoritma…"
    : "Pemanasan dan pengukuran algoritma terpilih…";
  setTimeout(() => {
    try {
      const result = runOne(n, scenario);
      history = history.filter(row => row.n !== n || row.scenario !== scenario);
      history.push(result);
      if (history.length > 12) history.shift();
      showResult(result);
      $("status").textContent = result.valid ? "Selesai. Urutan hasil sudah diperiksa." : "Hasil belum terurut dengan benar.";
    } catch (error) {
      $("status").textContent = "Terjadi kendala saat mengukur: " + error.message;
    } finally {
      btn.disabled = false;
      $("runSeries").disabled = false;
    }
  }, 20);
});

$("runSeries").addEventListener("click", () => {
  const btn = $("runSeries"), scenario = $("scenario").value;
  const sizes = ["sorted", "nearly"].includes(scenario)
    ? [10, 100, 200, 400, 600, 800, 1000]
    : [10, 100, 500, 1000, 2500, 5000, 10000];
  btn.disabled = true;
  $("run").disabled = true;
  $("status").textContent = "Pemanasan lalu mengukur 7 ukuran input…";
  setTimeout(() => {
    try {
      let latest;
      for (const n of sizes) {
        latest = runOne(n, scenario);
        history = history.filter(row => row.n !== n || row.scenario !== scenario);
        history.push(latest);
      }
      showResult(latest);
      $("size").value = latest.n;
      $("sizeRange").value = latest.n;
      $("status").textContent = "Selesai. Grafik menampilkan tujuh ukuran input.";
    } catch (error) {
      $("status").textContent = "Terjadi kendala saat mengukur: " + error.message;
    } finally {
      btn.disabled = false;
      $("run").disabled = false;
    }
  }, 20);
});

renderSample();
updateSizeLimit();
drawChart();
window.addEventListener("resize", drawChart);