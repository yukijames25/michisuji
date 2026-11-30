// app.js — 画面の配線だけ。判定は core/michisuji.js。通信はしない。
(function () {
  "use strict";
  var M = window.Michisuji;
  var $ = function (id) { return document.getElementById(id); };
  var last = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function showMsg(s) { $("msg").textContent = s; $("msg").hidden = !s; }

  function run() {
    showMsg("");
    var pr = M.parseRules($("rules").value);
    var rq = M.parseRequests($("reqs").value);
    var msgs = [];
    if (!pr.rules.length) msgs.push("決裁権限規程がありません（1 行目に列名、2 行目から規程）");
    if (pr.missing.length) msgs.push("規程の列が足りません: " + pr.missing.map(function (k) { return { kind: "種別", lower: "以上", approvers: "決裁者" }[k]; }).join("・"));
    pr.problems.forEach(function (p) { msgs.push("規程 " + p); });
    if (!rq.rows.length) msgs.push("稟議がありません");
    if (rq.missing.length) msgs.push("稟議の列が足りません: " + rq.missing.map(function (k) { return { kind: "種別", amount: "金額" }[k]; }).join("・"));
    showMsg(msgs.join(" ／ "));
    if (!pr.rules.length || !rq.rows.length) { $("out").hidden = true; return; }

    var issues = M.validateRules(pr.rules);
    var box = $("issues");
    box.textContent = "";
    if (issues.length) {
      box.appendChild(el("b", null, "規程の穴・重なり（" + issues.length + " 件）"));
      var ul = el("ul");
      issues.forEach(function (i) { ul.appendChild(el("li", null, i.msg)); });
      box.appendChild(ul);
    }
    box.hidden = !issues.length;

    last = M.routeAll(rq.rows, pr.rules, {
      overBudgetUp: $("up").checked,
      splitWindowDays: Number($("win").value) || 0,
      privacyDept: $("privacy").value.trim() || "情報システム部",
      legalDept: $("legal").value.trim() || "法務部"
    });
    render(last);
  }

  function render(res) {
    var L = { ok: "OK", warn: "要確認", error: "判定できない" };
    var sum = $("summary");
    sum.textContent = "";
    sum.appendChild(el("span", null, res.summary.total + " 件："));
    [["error", "判定できない"], ["warn", "要確認"], ["ok", "OK"]].forEach(function (x) {
      sum.appendChild(el("span", "badge b-" + x[0], x[1] + " " + res.summary[x[0]]));
    });
    var dl = el("button", null, "結果を CSV で保存");
    dl.addEventListener("click", download);
    sum.appendChild(dl);

    var tb = $("tbody");
    tb.textContent = "";
    res.results.forEach(function (x) {
      var tr = el("tr", "s-" + x.status);
      tr.appendChild(el("td", null, String(x.line)));
      var b = el("td"); b.appendChild(el("span", "badge b-" + x.status, L[x.status])); tr.appendChild(b);
      tr.appendChild(el("td", null, x.req.title || ""));
      tr.appendChild(el("td", null, x.req.kind || ""));
      tr.appendChild(el("td", "num", x.amount == null ? "" : x.amount.toLocaleString("ja-JP") + "円"));
      var r = el("td"), rd = el("div", "route");
      x.approvers.forEach(function (a, i) {
        if (i) rd.appendChild(el("span", "arrow", "→"));
        rd.appendChild(el("span", "step", a));
      });
      r.appendChild(rd); tr.appendChild(r);
      tr.appendChild(el("td", null, x.consult.join("・")));
      var n = el("td");
      if (x.problems.length || x.notes.length) {
        var ul = el("ul");
        x.problems.forEach(function (p) { ul.appendChild(el("li", "p", p)); });
        x.notes.forEach(function (p) { ul.appendChild(el("li", "n", p)); });
        n.appendChild(ul);
      }
      tr.appendChild(n);
      tb.appendChild(tr);
    });
    $("out").hidden = false;
  }

  function download() {
    if (!last) return;
    var blob = new Blob(["﻿" + M.toCSV(last.results)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "michisuji_結果.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  $("run").addEventListener("click", run);
  $("sample").addEventListener("click", function () { $("rules").value = M.SAMPLE_RULES; $("reqs").value = M.SAMPLE_REQS; run(); });
  $("clear").addEventListener("click", function () { $("rules").value = ""; $("reqs").value = ""; $("out").hidden = true; showMsg(""); last = null; });
  ["up", "win", "privacy", "legal"].forEach(function (id) { $(id).addEventListener("change", function () { if (last) run(); }); });
})();
