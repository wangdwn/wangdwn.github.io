(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LIB_KEY = "flywheel-workbench-library-v1";
  const MODULES = [
    { id: "chat", name: "智能对话", on: true },
    { id: "data", name: "数据分析", on: true },
    { id: "lib", name: "成果库", on: true },
    { id: "video", name: "视频生成", on: false },
    { id: "image", name: "图片生成", on: false },
    { id: "tts", name: "语音合成", on: false },
    { id: "ppt", name: "PPT 制作", on: false },
    { id: "merge", name: "资料整合", on: false },
    { id: "paper", name: "论文写作", on: false },
    { id: "theory", name: "理论写作", on: false },
    { id: "spatial", name: "空间分析", on: false },
  ];
  const DISCONNECTED = "本机模型未连接。工作台不会改去调用网上接口，也不会把输入发到外部。";
  const state = {
    view: "chat", mode: "stats", table: null, source: null, analysis: null,
    chat: [], library: [], tables: [],
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function notice(el, text, kind) {
    el.textContent = text || "";
    el.className = "notice" + (text ? " show" : "") + (kind ? " " + kind : "");
  }
  function nowStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  function uid() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + "-" + Math.random().toString(16).slice(2, 8);
  }

  function toNumber(s) {
    if (s == null) return null;
    s = String(s).trim().replace(/,/g, "");
    if (s.endsWith("%")) {
      const n = Number(s.slice(0, -1));
      return Number.isFinite(n) ? n / 100 : null;
    }
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  function fmt(n) {
    if (n == null) return null;
    if (Number.isInteger(n) && Math.abs(n) < 1e15) return n;
    if (typeof n === "number" && Number.isInteger(n)) return n;
    const r = Math.round(n * 10000) / 10000;
    return Number.isInteger(r) ? r : r;
  }
  function mean(nums) {
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  }
  function median(nums) {
    const a = nums.slice().sort((x, y) => x - y);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function stdev(nums) {
    if (nums.length < 2) return 0;
    const m = mean(nums);
    const v = nums.reduce((s, x) => s + (x - m) * (x - m), 0) / (nums.length - 1);
    return Math.sqrt(v);
  }
  function profileColumns(header, body) {
    return header.map((name, i) => {
      const vals = body.map((r) => r[i]);
      const nonempty = vals.filter((v) => v !== "");
      const numeric = nonempty.length > 0 && nonempty.every((v) => toNumber(v) != null);
      return { name: name, type: numeric ? "数值" : "文本", missing: vals.length - nonempty.length, unique: new Set(nonempty).size };
    });
  }
  function compare(header, body, groupCol, valueCol, agg) {
    const gi = header.indexOf(groupCol);
    const vi = header.indexOf(valueCol);
    const groups = {};
    const order = [];
    body.forEach((r) => {
      const key = r[gi] !== "" ? r[gi] : "（空）";
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(r);
    });
    const out = order.map((key) => {
      const rows = groups[key];
      let val;
      if (agg === "count") val = rows.length;
      else {
        const nums = rows.map((r) => toNumber(r[vi])).filter((n) => n != null);
        if (!nums.length) val = null;
        else if (agg === "sum") val = fmt(nums.reduce((a, b) => a + b, 0));
        else if (agg === "mean") val = fmt(mean(nums));
        else if (agg === "min") val = fmt(Math.min.apply(null, nums));
        else if (agg === "max") val = fmt(Math.max.apply(null, nums));
        else throw new Error("不支持的汇总方式");
      }
      return { group: key, value: val, count: rows.length };
    });
    out.sort((a, b) => (a.value == null) - (b.value == null) || -((a.value || 0) - (b.value || 0)));
    return out.slice(0, 50);
  }
  function analyze(header, body, mode, groupCol, valueCol, agg) {
    const cols = profileColumns(header, body);
    const result = { rows: body.length, columns: header.length, profile: cols };
    if (mode === "stats") {
      const statsRows = [];
      cols.forEach((c, i) => {
        if (c.type !== "数值") return;
        const nums = body.map((r) => toNumber(r[i])).filter((n) => n != null);
        if (!nums.length) return;
        statsRows.push({
          column: c.name, count: nums.length, missing: c.missing,
          sum: fmt(nums.reduce((a, b) => a + b, 0)), mean: fmt(mean(nums)),
          median: fmt(median(nums)), std: fmt(stdev(nums)), min: fmt(Math.min.apply(null, nums)), max: fmt(Math.max.apply(null, nums)),
        });
      });
      const textRows = [];
      cols.forEach((c, i) => {
        if (c.type === "数值") return;
        const counts = {};
        body.forEach((r) => { if (r[i] !== "") counts[r[i]] = (counts[r[i]] || 0) + 1; });
        const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, "zh")).slice(0, 5);
        textRows.push({ column: c.name, unique: c.unique, missing: c.missing, top: top.map((k) => ({ value: k, count: counts[k] })) });
      });
      result.stats = statsRows;
      result.text_stats = textRows;
      const cat = cols.find((c) => c.type !== "数值" && c.unique > 1 && c.unique <= 30);
      if (cat && statsRows.length) {
        const g = compare(header, body, cat.name, statsRows[0].column, "sum");
        result.chart = { title: "按「" + cat.name + "」汇总「" + statsRows[0].column + "」（求和）", labels: g.map((x) => x.group), values: g.map((x) => x.value) };
      } else if (statsRows.length) {
        result.chart = { title: "各数值列平均值", labels: statsRows.map((s) => s.column), values: statsRows.map((s) => s.mean) };
      } else result.chart = null;
      const lines = ["基本统计：共 " + body.length + " 行，" + header.length + " 列。"];
      statsRows.forEach((s) => {
        lines.push("- " + s.column + "：计数 " + s.count + "，合计 " + s.sum + "，平均 " + s.mean + "，中位数 " + s.median + "，标准差 " + s.std + "，最小 " + s.min + "，最大 " + s.max);
      });
      textRows.forEach((t) => {
        const tops = t.top.map((x) => x.value + "(" + x.count + ")").join("、");
        lines.push("- " + t.column + "（文本）：不同取值 " + t.unique + " 个，常见：" + tops);
      });
      result.summary = lines.join("\n");
    } else if (mode === "compare") {
      if (!groupCol || header.indexOf(groupCol) < 0) throw new Error("请选择分组列");
      if (agg !== "count" && (!valueCol || header.indexOf(valueCol) < 0)) throw new Error("请选择数值列");
      const g = compare(header, body, groupCol, valueCol, agg);
      const aggName = { sum: "求和", mean: "平均", count: "计数", min: "最小", max: "最大" }[agg];
      result.compare = g;
      result.group_col = groupCol;
      result.value_col = valueCol;
      result.agg = agg;
      const label = agg === "count" ? "行数" : valueCol;
      result.chart = { title: "按「" + groupCol + "」对比「" + label + "」（" + aggName + "）", labels: g.map((x) => x.group), values: g.map((x) => x.value) };
      const lines = ["分组对比：按「" + groupCol + "」对「" + label + "」做" + aggName + "。"];
      g.forEach((x) => lines.push("- " + x.group + "：" + x.value + "（" + x.count + " 行）"));
      if (g.length >= 2) {
        const hi = g.reduce((a, b) => ((b.value == null ? -Infinity : b.value) > (a.value == null ? -Infinity : a.value) ? b : a));
        const lo = g.reduce((a, b) => ((b.value == null ? Infinity : b.value) < (a.value == null ? Infinity : a.value) ? b : a));
        lines.push("最高：" + hi.group + "（" + hi.value + "）；最低：" + lo.group + "（" + lo.value + "）。");
      }
      result.summary = lines.join("\n");
    } else throw new Error("不支持的分析方式");
    return result;
  }
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = "", i = 0, q = false;
    const s = String(text || "").replace(/^\uFEFF/, "");
    while (i < s.length) {
      const ch = s[i];
      if (q) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        cell += ch; i++; continue;
      }
      if (ch === '"') { q = true; i++; continue; }
      if (ch === "," || ch === "\t" || ch === ";") { row.push(cell); cell = ""; i++; continue; }
      if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && s[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = ""; i++; continue;
      }
      cell += ch; i++;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function normalizeTable(rows) {
    rows = rows.filter((r) => r.some((x) => String(x).trim()));
    if (!rows.length) throw new Error("表格是空的");
    const header = rows[0].map((h, i) => String(h).trim() || ("列" + (i + 1)));
    const seen = {};
    header.forEach((h, i) => {
      if (seen[h]) { seen[h] += 1; header[i] = h + "_" + seen[h]; }
      else seen[h] = 1;
    });
    const body = rows.slice(1).map((r) => {
      const line = r.map((x) => String(x).trim());
      while (line.length < header.length) line.push("");
      return line.slice(0, header.length);
    });
    return { header: header, body: body };
  }
  function makeTable(name, header, body) {
    return {
      name: name, header: header, rows: body.length, preview: body.slice(0, 50),
      profile: profileColumns(header, body), body: body,
    };
  }

  function readLibrary() {
    try {
      const raw = localStorage.getItem(LIB_KEY);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (e) { return []; }
  }
  function writeLibrary(items) {
    localStorage.setItem(LIB_KEY, JSON.stringify(items));
  }
  function librarySave(name, source, purpose, kind, content, payload) {
    name = String(name || "").trim();
    if (!name) throw new Error("请填写成果名称");
    if (source !== "智能对话" && source !== "数据分析") throw new Error("来源模块不正确");
    const item = {
      id: uid(), name: name.slice(0, 120), source: source, created_at: nowStr(),
      purpose: String(purpose || "").trim().slice(0, 300), kind: kind || "text",
      has_table: !!(payload && payload.table), content: content || "", payload: payload || null,
    };
    const items = readLibrary();
    items.unshift(item);
    writeLibrary(items);
    return item;
  }

  function buildNav() {
    const nav = $("nav");
    let html = "";
    MODULES.forEach((m, i) => {
      if (i === 3) html += '<div class="nav-sep">以下模块尚未接入</div>';
      html += '<button class="nav-item' + (m.on ? "" : " pending") + '" data-id="' + m.id + '" type="button">' +
        "<span>" + esc(m.name) + "</span>" + (m.on ? "" : '<span class="tag">尚未接入</span>') + "</button>";
    });
    nav.innerHTML = html;
    nav.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => {
      show(b.dataset.id);
      document.querySelector(".side").classList.remove("nav-open");
      $("nav-toggle").setAttribute("aria-expanded", "false");
    }));
  }
  function show(id) {
    const m = MODULES.find((x) => x.id === id) || MODULES[0];
    state.view = m.id;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.id === m.id));
    ["chat", "data", "lib"].forEach((v) => { $("view-" + v).hidden = true; });
    $("view-pending").hidden = true;
    if (m.on) {
      $("view-" + m.id).hidden = false;
      if (m.id === "lib") loadLibrary();
    } else {
      $("view-pending").hidden = false;
      $("pending-title").textContent = m.name;
    }
    location.hash = m.id;
  }

  function refreshStatus() {
    $("lib-line").textContent = "成果库：" + state.library.length + " 份";
    $("model-pill").textContent = "模型：未连接";
    $("model-pill").className = "pill off";
    notice($("chat-status"), DISCONNECTED);
  }
  function loadLibrary() {
    state.library = readLibrary();
    $("lib-line").textContent = "成果库：" + state.library.length + " 份";
    renderLibList();
    fillLibSelects();
  }
  function fillLibSelects() {
    const opts = state.library.map((it) => '<option value="' + esc(it.id) + '">' + esc(it.name) + "（" + esc(it.source) + "）</option>").join("");
    const a = $("chat-lib").value, b = $("data-lib").value;
    $("chat-lib").innerHTML = '<option value="">不引用成果</option>' + opts;
    $("data-lib").innerHTML = '<option value="">不选用</option>' +
      state.library.filter((it) => it.has_table).map((it) => '<option value="' + esc(it.id) + '">' + esc(it.name) + "（" + esc(it.source) + "）</option>").join("");
    $("chat-lib").value = a;
    $("data-lib").value = b;
  }
  function renderLibList() {
    const kw = $("lib-search").value.trim();
    const items = state.library.filter((it) => !kw || (it.name + it.source + (it.purpose || "")).includes(kw));
    if (!items.length) {
      $("lib-list").innerHTML = '<div class="empty">' + (state.library.length ? "没有符合的成果" : "成果库还是空的") + "</div>";
      return;
    }
    $("lib-list").innerHTML = items.map((it) =>
      '<div class="lib-item" data-id="' + esc(it.id) + '"><div class="lib-name">' + esc(it.name) + "</div>" +
      '<div class="lib-meta">' + esc(it.source) + " · " + esc(it.created_at) + "</div>" +
      '<div class="lib-meta">用途：' + esc(it.purpose || "未填写") + "</div></div>").join("");
    $("lib-list").querySelectorAll(".lib-item").forEach((el) => el.addEventListener("click", () => openItem(el.dataset.id)));
  }
  function tableHtml(header, rows, limit) {
    const body = rows.slice(0, limit || 50);
    return '<div class="table-wrap"><table><thead><tr>' + header.map((h) => "<th>" + esc(h) + "</th>").join("") +
      "</tr></thead><tbody>" + body.map((r) => "<tr>" + r.map((c) => "<td>" + esc(c) + "</td>").join("") + "</tr>").join("") +
      "</tbody></table></div>";
  }
  function openItem(id) {
    const it = state.library.find((x) => x.id === id);
    if (!it) return;
    document.querySelectorAll(".lib-item").forEach((el) => el.classList.toggle("active", el.dataset.id === id));
    let html = '<div class="meta-grid">' +
      '<div class="k">名称</div><div id="detail-name">' + esc(it.name) + "</div>" +
      '<div class="k">来源模块</div><div id="detail-source">' + esc(it.source) + "</div>" +
      '<div class="k">时间</div><div id="detail-time">' + esc(it.created_at) + "</div>" +
      '<div class="k">用途</div><div id="detail-purpose">' + esc(it.purpose || "未填写") + "</div>" +
      '<div class="k">本机位置</div><div>浏览器 localStorage</div></div>';
    html += '<div class="block-title">内容</div><div class="summary" id="detail-content">' + esc(it.content) + "</div>";
    const p = it.payload || {};
    if (p.chart) html += '<div class="block-title">图表</div>' + chartSvg(p.chart);
    if (p.table) html += '<div class="block-title">表格（' + p.table.rows.length + " 行）</div>" + tableHtml(p.table.header, p.table.rows, 50);
    html += '<div class="row"><button class="btn" id="btn-use-chat" type="button">在智能对话中选用</button>' +
      (p.table ? '<button class="btn" id="btn-use-data" type="button">在数据分析中选用</button>' : "") + "</div>";
    $("lib-detail").innerHTML = html;
    $("btn-use-chat").addEventListener("click", () => { show("chat"); $("chat-lib").value = id; previewChatLib(); });
    if (p.table) $("btn-use-data").addEventListener("click", () => { show("data"); $("data-lib").value = id; useLibraryTable(id); });
  }

  function chartSvg(chart) {
    const labels = chart.labels || [], values = chart.values || [];
    if (!labels.length) return "";
    const W = 720, H = 320, left = 60, right = 20, top = 40, bottom = 70;
    const nums = values.map((v) => (v == null ? 0 : Number(v)));
    const max = Math.max.apply(null, nums.concat([0])), min = Math.min.apply(null, nums.concat([0]));
    const span = max - min || 1;
    const y = (v) => top + (max - v) / span * (H - top - bottom);
    const bw = (W - left - right) / labels.length;
    let s = '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg">';
    s += '<text x="' + left + '" y="24" fill="#e6e8ec" font-size="15">' + esc(chart.title || "") + "</text>";
    for (let i = 0; i <= 4; i++) {
      const v = min + span * i / 4, yy = y(v);
      s += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + yy + '" y2="' + yy + '" stroke="#2a303b"/>';
      s += '<text x="' + (left - 8) + '" y="' + (yy + 4) + '" fill="#8b93a1" font-size="11" text-anchor="end">' + (Math.round(v * 100) / 100) + "</text>";
    }
    nums.forEach((v, i) => {
      const x = left + i * bw + bw * 0.18, w = bw * 0.64;
      const y0 = y(Math.max(v, 0)), y1 = y(Math.min(v, 0));
      s += '<rect x="' + x + '" y="' + y0 + '" width="' + w + '" height="' + Math.max(y1 - y0, 1) + '" rx="3" fill="#4f8cff"/>';
      const tall = (y1 - y0) > 28;
      s += '<text x="' + (x + w / 2) + '" y="' + (tall ? y0 + 16 : y0 - 6) + '" fill="' + (tall ? "#ffffff" : "#cfd4dc") + '" font-size="11" text-anchor="middle">' + esc(values[i]) + "</text>";
      const lab = String(labels[i]);
      s += '<text x="' + (x + w / 2) + '" y="' + (H - bottom + 20) + '" fill="#aab1bd" font-size="12" text-anchor="middle">' + esc(lab.length > 8 ? lab.slice(0, 8) + "…" : lab) + "</text>";
    });
    s += "</svg></div>";
    return s;
  }

  function fillTables() {
    const cur = $("table-select").value;
    $("table-select").innerHTML = '<option value="">请选择</option>' + state.tables.map((t) => '<option value="' + esc(t.name) + '">' + esc(t.name) + "</option>").join("");
    if (state.tables.some((t) => t.name === cur)) $("table-select").value = cur;
  }
  function setTable(t, source) {
    state.table = t;
    state.source = source;
    state.analysis = null;
    $("save-box").hidden = true;
    $("data-result").innerHTML = '<div class="empty">点击「开始分析」，结果显示在这里。</div>';
    $("table-info").textContent = t.name + "：" + t.rows + " 行，" + t.header.length + " 列";
    const cols = t.profile;
    $("group-col").innerHTML = cols.map((c) => '<option value="' + esc(c.name) + '">' + esc(c.name) + "（" + c.type + "）</option>").join("");
    const nums = cols.filter((c) => c.type === "数值");
    $("value-col").innerHTML = (nums.length ? nums : cols).map((c) => '<option value="' + esc(c.name) + '">' + esc(c.name) + "</option>").join("");
    const cat = cols.find((c) => c.type !== "数值");
    if (cat) $("group-col").value = cat.name;
    if (cols.some((c) => c.name === "金额")) $("value-col").value = "金额";
    $("agg").value = "sum";
    $("data-preview").innerHTML = '<div class="block-title">表格预览：' + esc(t.name) + "（前 " + Math.min(t.preview.length, 50) + " 行）</div>" + tableHtml(t.header, t.preview, 50);
    notice($("data-msg"), "");
  }
  function loadTable(name) {
    if (!name) return;
    const t = state.tables.find((x) => x.name === name);
    if (!t) { notice($("data-msg"), "找不到这个表格", "err"); return; }
    $("table-select").value = name;
    $("data-lib").value = "";
    setTable(t, { type: "file", name: name });
  }
  function useLibraryTable(id) {
    if (!id) return;
    const it = state.library.find((x) => x.id === id);
    const tb = it && it.payload && it.payload.table;
    if (!tb) { notice($("data-msg"), "这份成果里没有表格", "err"); return; }
    $("table-select").value = "";
    setTable(makeTable("成果库：" + it.name, tb.header, tb.rows), { type: "library", id: id });
  }
  function runAnalysis() {
    if (!state.table) { notice($("data-msg"), "请先选择一个表格", "err"); return; }
    try {
      const res = analyze(state.table.header, state.table.body, state.mode, $("group-col").value, $("value-col").value, $("agg").value);
      res.table_name = state.table.name;
      res.table = { header: state.table.header, rows: state.table.body };
      state.analysis = res;
      renderAnalysis(res);
      notice($("data-msg"), "分析完成，计算在本机浏览器完成。", "ok");
    } catch (e) { notice($("data-msg"), e.message, "err"); }
  }
  function renderAnalysis(res) {
    let html = '<div class="block-title">分析说明</div><div class="summary" id="analysis-summary">' + esc(res.summary) + "</div>";
    if (res.stats) {
      html += '<div class="block-title">数值列统计</div>';
      if (res.stats.length) {
        html += '<div class="table-wrap"><table><thead><tr><th>列</th><th>计数</th><th>缺失</th><th>合计</th><th>平均</th><th>中位数</th><th>标准差</th><th>最小</th><th>最大</th></tr></thead><tbody>' +
          res.stats.map((s) => "<tr><td>" + esc(s.column) + "</td><td>" + s.count + "</td><td>" + s.missing + "</td><td>" + s.sum + "</td><td>" + s.mean + "</td><td>" + s.median + "</td><td>" + s.std + "</td><td>" + s.min + "</td><td>" + s.max + "</td></tr>").join("") +
          "</tbody></table></div>";
      } else html += '<div class="mini">没有数值列。</div>';
      if (res.text_stats && res.text_stats.length) {
        html += '<div class="block-title">文本列</div><div class="table-wrap"><table><thead><tr><th>列</th><th>不同取值</th><th>缺失</th><th>常见取值</th></tr></thead><tbody>' +
          res.text_stats.map((t) => "<tr><td>" + esc(t.column) + "</td><td>" + t.unique + "</td><td>" + t.missing + "</td><td>" + esc(t.top.map((x) => x.value + "(" + x.count + ")").join("、")) + "</td></tr>").join("") +
          "</tbody></table></div>";
      }
    }
    if (res.compare) {
      html += '<div class="block-title">分组对比</div><div class="table-wrap"><table><thead><tr><th>' + esc(res.group_col) + "</th><th>结果</th><th>行数</th></tr></thead><tbody>" +
        res.compare.map((g) => "<tr><td>" + esc(g.group) + "</td><td>" + esc(g.value) + "</td><td>" + g.count + "</td></tr>").join("") + "</tbody></table></div>";
    }
    if (res.chart) html += '<div class="block-title">图表</div>' + chartSvg(res.chart);
    $("data-result").innerHTML = html;
    $("save-box").hidden = false;
    const modeName = res.compare ? "分组对比" : "基本统计";
    $("save-name").value = (res.table_name || "表格").replace(/^成果库：/, "") + " " + modeName;
    $("save-msg").textContent = "";
  }
  function saveAnalysis() {
    const a = state.analysis;
    if (!a) return;
    try {
      const item = librarySave($("save-name").value, "数据分析", $("save-purpose").value, "analysis",
        "表格：" + a.table_name + "\n\n" + a.summary,
        { chart: a.chart, table: a.table, stats: a.stats || null, compare: a.compare || null });
      $("save-msg").textContent = "已保存：" + item.name + "（" + item.created_at + "）";
      loadLibrary();
    } catch (e) { $("save-msg").textContent = e.message; }
  }

  function renderChat() {
    const log = $("chat-log");
    if (!state.chat.length) log.innerHTML = '<div class="empty">还没有对话。</div>';
    else log.innerHTML = state.chat.map((m) => '<div class="msg ' + m.role + '">' + esc(m.content) + "</div>").join("");
    log.scrollTop = log.scrollHeight;
    $("btn-chat-save").disabled = !state.chat.some((m) => m.role !== "system");
  }
  function sendChat() {
    const text = $("chat-input").value.trim();
    if (!text) return;
    state.chat.push({ role: "user", content: text });
    $("chat-input").value = "";
    state.chat.push({ role: "system", content: DISCONNECTED });
    renderChat();
    refreshStatus();
  }
  function previewChatLib() {
    const id = $("chat-lib").value;
    if (!id) { $("chat-lib-preview").textContent = ""; return; }
    const it = state.library.find((x) => x.id === id);
    if (!it) { $("chat-lib-preview").textContent = ""; return; }
    const c = it.content || "";
    $("chat-lib-preview").textContent = "已选用「" + it.name + "」。当前没有本机模型，内容只显示在本页，不会发给任何接口：\n" + (c.length > 300 ? c.slice(0, 300) + "……" : c);
  }
  function checkModel() {
    refreshStatus();
    notice($("chat-status"), DISCONNECTED);
  }

  function bind() {
    $("nav-toggle").addEventListener("click", () => {
      const side = document.querySelector(".side");
      const open = side.classList.toggle("nav-open");
      $("nav-toggle").setAttribute("aria-expanded", open ? "true" : "false");
    });
    $("btn-model-save").addEventListener("click", checkModel);
    $("btn-model-check").addEventListener("click", checkModel);
    $("btn-chat-send").addEventListener("click", sendChat);
    $("chat-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendChat(); });
    $("btn-chat-clear").addEventListener("click", () => { state.chat = []; renderChat(); });
    $("chat-lib").addEventListener("change", previewChatLib);
    $("btn-chat-save").addEventListener("click", () => {
      $("modal").hidden = false;
      $("chat-save-name").value = "对话 " + new Date().toLocaleString("zh-CN", { hour12: false });
      $("chat-save-msg").textContent = "";
    });
    $("btn-chat-save-cancel").addEventListener("click", () => { $("modal").hidden = true; });
    $("btn-chat-save-ok").addEventListener("click", () => {
      const lib = state.library.find((x) => x.id === $("chat-lib").value);
      const lines = state.chat.map((m) => (m.role === "user" ? "我：" : m.role === "assistant" ? "模型：" : "提示：") + m.content);
      if (lib) lines.unshift("引用成果：" + lib.name + "\n");
      try {
        const item = librarySave($("chat-save-name").value, "智能对话", $("chat-save-purpose").value, "chat", lines.join("\n\n"));
        $("chat-save-msg").textContent = "已保存：" + item.name;
        loadLibrary();
        setTimeout(() => { $("modal").hidden = true; }, 700);
      } catch (e) { $("chat-save-msg").textContent = e.message; }
    });

    $("table-select").addEventListener("change", () => loadTable($("table-select").value));
    $("table-file").addEventListener("change", () => {
      const f = $("table-file").files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = normalizeTable(parseCsv(String(reader.result || "")));
          const t = makeTable(f.name, parsed.header, parsed.body);
          state.tables = state.tables.filter((x) => x.name !== t.name).concat([t]);
          fillTables();
          $("table-select").value = t.name;
          $("data-lib").value = "";
          setTable(t, { type: "file", name: t.name });
        } catch (e) { notice($("data-msg"), e.message, "err"); }
      };
      reader.onerror = () => notice($("data-msg"), "读取文件失败", "err");
      reader.readAsText(f);
    });
    $("data-lib").addEventListener("change", () => useLibraryTable($("data-lib").value));
    document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => {
      state.mode = b.dataset.mode;
      document.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      $("compare-opts").hidden = state.mode !== "compare";
    }));
    $("btn-analyze").addEventListener("click", runAnalysis);
    $("btn-save-analysis").addEventListener("click", saveAnalysis);
    $("lib-search").addEventListener("input", renderLibList);
  }

  const sample = window.WORKBENCH_SAMPLE;
  state.tables = [makeTable(sample.name, sample.header, sample.rows)];
  buildNav();
  bind();
  fillTables();
  loadLibrary();
  refreshStatus();
  function showFromHash() {
    const h = location.hash.replace("#", "");
    show(MODULES.some((m) => m.id === h) ? h : "chat");
  }
  window.addEventListener("hashchange", showFromHash);
  showFromHash();
})();
