// core/michisuji.js — 決裁権限規程（表）から、稟議ごとの承認ルートを出す。純関数・通信なし。
// 規程は会社ごとに違うので、ルールはすべて利用者が貼る表から読む。法令の判定はしない。
(function (root) {
  "use strict";

  var INF = Infinity;

  function nfkc(s) { return String(s == null ? "" : s).normalize("NFKC"); }
  function blank(v) { return v == null || nfkc(v).trim() === ""; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // "100万" "1,000万円" "1億" "50000" → 数値。空は null、読めなければ NaN。
  function parseYen(v) {
    if (v == null) return null;
    if (typeof v === "number") return v;
    var s = nfkc(v).replace(/[,\s円¥]/g, "");
    if (s === "") return null;
    var m = /^(\d+(?:\.\d+)?)(億|万|千)?$/.exec(s);
    if (!m) return NaN;
    var mul = { "億": 1e8, "万": 1e4, "千": 1e3 }[m[2]] || 1;
    return Math.round(parseFloat(m[1]) * mul);
  }
  function yen(n) {
    if (n === INF) return "上限なし";
    if (n >= 1e8 && n % 1e8 === 0) return (n / 1e8) + "億円";
    if (n >= 1e4 && n % 1e4 === 0) return (n / 1e4).toLocaleString("ja-JP") + "万円";
    return Number(n).toLocaleString("ja-JP") + "円";
  }
  function parseDate(v) {
    var m = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/.exec(nfkc(v).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return y + "-" + pad(mo) + "-" + pad(d);
  }
  function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function parseBool(v) {
    if (typeof v === "boolean") return v;
    return /^(あり|有|○|〇|◯|はい|yes|y|true|1|対象|含む)$/i.test(nfkc(v).trim());
  }
  function splitList(v) {
    return nfkc(v).split(/\s*(?:→|>|＞|、|,|\/|・)\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function kindKey(s) { return nfkc(s).replace(/\s/g, "").toLowerCase(); }

  // ---- 表の読み取り（1 行目は列名、列の順番は自由）----
  function splitLine(line, sep) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (c === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === sep) { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  function readTable(text, cols) {
    var lines = String(text || "").replace(/^﻿/, "").split(/\r\n|\r|\n/).filter(function (l) { return l.trim() !== ""; });
    if (!lines.length) return { rows: [], missing: [] };
    var sep = lines[0].indexOf("\t") >= 0 ? "\t" : ",";
    var head = splitLine(lines[0], sep).map(function (c) { return nfkc(c).trim(); });
    var map = {};
    head.forEach(function (h, i) {
      for (var j = 0; j < cols.length; j++) {
        if (map[cols[j][0]] == null && cols[j][1].test(h)) { map[cols[j][0]] = i; return; }
      }
    });
    var rows = lines.slice(1).map(function (l, n) {
      var c = splitLine(l, sep).map(function (x) { return x.trim(); });
      var row = { line: n + 2 };
      Object.keys(map).forEach(function (k) { row[k] = c[map[k]] == null ? "" : c[map[k]]; });
      return row;
    });
    return { rows: rows, map: map };
  }

  var RULE_COLS = [
    ["kind", /^(種別|区分|案件|費目|種類)/],
    ["lower", /(以上|下限|から)/],
    ["upper", /(未満|上限|まで)/],
    ["approvers", /(決裁|承認)/],
    ["consult", /(合議|協議|確認部署)/]
  ];

  // 規程の表 → [{kind, lower, upper, approvers[], consult[], line}]
  function parseRules(text) {
    var t = readTable(text, RULE_COLS);
    var missing = ["kind", "lower", "approvers"].filter(function (k) { return t.map == null || t.map[k] == null; });
    var problems = [];
    var rules = [];
    t.rows.forEach(function (r) {
      var lo = parseYen(r.lower), up = blank(r.upper) ? INF : parseYen(r.upper);
      if (lo === null) lo = 0;
      if (isNaN(lo) || isNaN(up)) { problems.push(r.line + " 行目: 金額「" + (r.lower || "") + "」「" + (r.upper || "") + "」が読めません"); return; }
      if (up <= lo) { problems.push(r.line + " 行目: 上限 " + yen(up) + " が下限 " + yen(lo) + " 以下です"); return; }
      var ap = splitList(r.approvers);
      if (!ap.length) { problems.push(r.line + " 行目: 決裁者が空です"); return; }
      rules.push({ kind: nfkc(r.kind).trim() || "*", lower: lo, upper: up, approvers: ap, consult: splitList(r.consult), line: r.line });
    });
    return { rules: rules, missing: missing, problems: problems };
  }

  // 規程の穴（金額帯の抜け・重なり・0 円から始まらない・上限がある）を探す。
  function validateRules(rules) {
    var issues = [], byKind = {};
    rules.forEach(function (r) { (byKind[kindKey(r.kind)] = byKind[kindKey(r.kind)] || []).push(r); });
    Object.keys(byKind).forEach(function (k) {
      var list = byKind[k].slice().sort(function (a, b) { return a.lower - b.lower; });
      var name = list[0].kind;
      if (list[0].lower > 0) issues.push({ kind: name, type: "gap", msg: "「" + name + "」は 0 円〜" + yen(list[0].lower) + " の決裁者が決まっていません" });
      for (var i = 1; i < list.length; i++) {
        var a = list[i - 1], b = list[i];
        if (a.upper < b.lower) issues.push({ kind: name, type: "gap", msg: "「" + name + "」は " + yen(a.upper) + "〜" + yen(b.lower) + " の決裁者が決まっていません（" + a.line + " 行目と " + b.line + " 行目の間）" });
        else if (a.upper > b.lower) issues.push({ kind: name, type: "overlap", msg: "「" + name + "」は " + yen(b.lower) + "〜" + yen(Math.min(a.upper, b.upper)) + " が 2 つの行（" + a.line + "・" + b.line + " 行目）に当てはまります" });
      }
      var last = list[list.length - 1];
      if (last.upper !== INF) issues.push({ kind: name, type: "gap", msg: "「" + name + "」は " + yen(last.upper) + " 以上の決裁者が決まっていません" });
    });
    return issues;
  }

  function findRule(rules, kind, amount) {
    var k = kindKey(kind);
    var own = rules.filter(function (r) { return kindKey(r.kind) === k; });
    var pool = own.length ? own : rules.filter(function (r) { return r.kind === "*" || /^(その他|共通|全般)$/.test(r.kind); });
    var hit = pool.filter(function (r) { return amount >= r.lower && amount < r.upper; });
    return { rule: hit[0] || null, band: pool.slice().sort(function (a, b) { return a.lower - b.lower; }), fallback: !own.length && pool.length > 0, overlap: hit.length > 1 };
  }

  var REQ_COLS = [
    ["id", /^(番号|No|ID|稟議番号)/i],
    ["title", /(件名|タイトル|名称)/],
    ["kind", /^(種別|区分|案件|費目|種類)/],
    ["vendor", /(取引先|発注先|相手先|業者|ベンダー)/],
    ["months", /(月数|期間|契約期間)/],
    ["monthly", /(月額)/],
    ["amount", /(金額|総額|見積|税込|税抜)/],
    ["budget", /(予算)/],
    ["personal", /(個人情報)/],
    ["contract", /(契約書|契約)/],
    ["date", /(申請日|起案日|日付)/]
  ];
  function parseRequests(text) {
    var t = readTable(text, REQ_COLS);
    var missing = ["kind", "amount"].filter(function (k) { return t.map == null || t.map[k] == null; })
      .filter(function (k) { return !(k === "amount" && t.map && t.map.monthly != null); });
    return { rows: t.rows, missing: missing };
  }

  // 1 件の稟議の承認ルート。
  // opts: { overBudgetUp(既定 true), privacyDept, legalDept, nearRatio(既定 0.05) }
  function route(req, rules, opts) {
    opts = opts || {};
    var notes = [], problems = [];
    var monthly = parseYen(req.monthly), months = parseYen(req.months), amount = parseYen(req.amount);
    var basisNote = "";
    if (typeof monthly === "number" && !isNaN(monthly) && typeof months === "number" && !isNaN(months) && months > 0) {
      var total = monthly * months;
      if (amount === null || isNaN(amount) || amount < total) {
        basisNote = "継続契約は総額（月額 " + yen(monthly) + " × " + months + " か月 ＝ " + yen(total) + "）で判定しました";
        amount = total;
      }
    }
    if (amount === null || isNaN(amount)) {
      problems.push("金額が読めません");
      return { status: "error", problems: problems, notes: notes, approvers: [], consult: [] };
    }
    if (basisNote) notes.push(basisNote);

    var f = findRule(rules, req.kind, amount);
    if (!f.rule) {
      problems.push(f.band.length
        ? "「" + nfkc(req.kind).trim() + "」の " + yen(amount) + " に当てはまる決裁者が規程にありません（規程の穴）"
        : "種別「" + nfkc(req.kind).trim() + "」が規程にありません");
      return { status: "error", amount: amount, problems: problems, notes: notes, approvers: [], consult: [] };
    }
    if (f.fallback) notes.push("種別「" + nfkc(req.kind).trim() + "」は規程にないので「" + f.rule.kind + "」の行で判定しました");
    if (f.overlap) notes.push("規程の 2 つの行に当てはまるので、上の行（" + f.rule.line + " 行目）を使いました");

    var rule = f.rule, approvers = rule.approvers.slice();
    var budget = nfkc(req.budget).trim();
    if (/外|超|なし|無/.test(budget) && opts.overBudgetUp !== false) {
      var idx = f.band.indexOf(rule), up = f.band[idx + 1];
      if (up) { approvers = up.approvers.slice(); notes.push("予算外なので 1 段上（" + yen(up.lower) + " 以上の行）の決裁者にしました"); }
      else notes.push("予算外ですが、すでに最上位の決裁者です");
    }

    var consult = rule.consult.slice();
    function addC(d, why) { if (d && consult.indexOf(d) < 0) { consult.push(d); notes.push(why); } }
    if (parseBool(req.personal)) addC(opts.privacyDept || "情報システム部", "個人情報を扱うので " + (opts.privacyDept || "情報システム部") + " の合議を足しました");
    if (parseBool(req.contract)) addC(opts.legalDept || "法務部", "契約書を結ぶので " + (opts.legalDept || "法務部") + " の合議を足しました");

    var ratio = opts.nearRatio == null ? 0.05 : opts.nearRatio;
    if (rule.upper !== INF && amount >= rule.upper * (1 - ratio)) {
      notes.push("次の金額帯（" + yen(rule.upper) + " 以上）まであと " + yen(rule.upper - amount) + " です。追加費用が出ると決裁者が変わります");
    }
    return { status: "ok", amount: amount, rule: rule, approvers: approvers, consult: consult, problems: problems, notes: notes };
  }

  function vendorKey(s) { return nfkc(s).replace(/\s/g, "").replace(/(株式会社|\(株\)|有限会社|合同会社)/g, "").toLowerCase(); }

  // まとめて判定。同じ取引先・同じ種別で、近い日付の稟議を足すと上の金額帯になるものを「分割の疑い」にする。
  function routeAll(reqs, rules, opts) {
    opts = opts || {};
    var win = opts.splitWindowDays == null ? 30 : opts.splitWindowDays;
    var results = reqs.map(function (r, i) {
      var x = route(r, rules, opts);
      x.line = r.line || i + 1; x.req = r; x.date = parseDate(r.date);
      return x;
    });
    var groups = {};
    results.forEach(function (x) {
      if (x.status !== "ok" || blank(x.req.vendor) || !x.date) return;
      var k = vendorKey(x.req.vendor) + "|" + kindKey(x.req.kind);
      (groups[k] = groups[k] || []).push(x);
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k].sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      g.forEach(function (x, i) {
        var near = g.filter(function (y) { return Math.abs(daysBetween(x.date, y.date)) <= win; });
        if (near.length < 2) return;
        var sum = near.reduce(function (s, y) { return s + y.amount; }, 0);
        var f = findRule(rules, x.req.kind, sum);
        if (f.rule && f.rule !== x.rule && f.rule.approvers.join() !== x.approvers.join() && near.every(function (y) { return y.amount < f.rule.lower; })) {
          var others = near.filter(function (y) { return y !== x; }).map(function (y) { return y.line; });
          x.split = { sum: sum, approvers: f.rule.approvers, with: others };
          x.problems.push("分割の疑い: " + others.join("・") + " 行目と同じ取引先・種別で " + win + " 日以内です。合計 " + yen(sum) + " なら決裁者は " + f.rule.approvers.join(" → ") + " です");
          x.status = "warn";
        }
      });
    });
    var summary = { total: results.length, ok: 0, warn: 0, error: 0 };
    results.forEach(function (x) { summary[x.status]++; });
    return { results: results, summary: summary };
  }

  function csvCell(v) {
    var s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(results) {
    var L = { ok: "OK", warn: "要確認", error: "判定できない" };
    var lines = [["行", "件名", "種別", "判定金額", "決裁ルート", "合議", "判定", "指摘", "メモ"].map(csvCell).join(",")];
    results.forEach(function (x) {
      lines.push([x.line, x.req.title, x.req.kind, x.amount == null ? "" : x.amount, x.approvers.join(" → "), x.consult.join("・"), L[x.status], x.problems.join(" / "), x.notes.join(" / ")].map(csvCell).join(","));
    });
    return lines.join("\r\n") + "\r\n";
  }

  var SAMPLE_RULES = [
    "種別,以上,未満,決裁者,合議",
    "物品購入,0,10万,課長,",
    "物品購入,10万,100万,課長→部長,",
    "物品購入,100万,1000万,課長→部長→本部長,経理部",
    "物品購入,1000万,,課長→部長→本部長→社長,経理部",
    "業務委託,0,50万,部長,",
    "業務委託,50万,500万,部長→本部長,法務部",
    "業務委託,500万,,部長→本部長→社長,法務部",
    "SaaS契約,0,30万,課長→部長,情報システム部",
    "SaaS契約,30万,,部長→本部長,情報システム部",
    "接待交際費,0,5万,課長,",
    "接待交際費,10万,,部長,"
  ].join("\n");
  var SAMPLE_REQS = [
    "件名,種別,取引先,金額,月額,月数,予算,個人情報,契約書,申請日",
    "会議室用モニター,物品購入,架空電機,98000,,,予算内,,,2026-11-04",
    "会議室用モニター（追加）,物品購入,架空電機株式会社,95000,,,予算内,,,2026-11-18",
    "採用サイト改修,業務委託,ダミー制作,1200000,,,予算内,,あり,2026-11-10",
    "勤怠管理SaaS,SaaS契約,サンプルクラウド,,28000,12,予算内,あり,あり,2026-11-12",
    "展示会ブース備品,物品購入,テスト商会,450000,,,予算外,,,2026-11-20",
    "取引先との会食,接待交際費,,72000,,,予算内,,,2026-11-25",
    "倉庫の棚,物品購入,テスト商会,960000,,,予算内,,,2026-11-26"
  ].join("\n");

  var api = {
    parseYen: parseYen, yen: yen, parseRules: parseRules, validateRules: validateRules,
    parseRequests: parseRequests, route: route, routeAll: routeAll, toCSV: toCSV,
    SAMPLE_RULES: SAMPLE_RULES, SAMPLE_REQS: SAMPLE_REQS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Michisuji = api;
})(this);
