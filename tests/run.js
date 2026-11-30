// node tests/run.js — 依存なし。期待値はサンプル規程から手で決めてある。
"use strict";
var M = require("../core/michisuji.js");
var pass = 0, fail = 0;
function t(name, got, want) {
  var ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "\n     got  " + JSON.stringify(got) + "\n     want " + JSON.stringify(want)));
}
function has(list, word) { return list.some(function (x) { return x.indexOf(word) >= 0; }); }
var R = M.parseRules(M.SAMPLE_RULES).rules;
function rt(req, opts) { return M.route(req, R, opts); }

// --- 金額の読み取り ---
t("01 金額の書き方いろいろ", ["100万", "1,000万円", "1億", "50000", "１０万", "2.5万"].map(M.parseYen), [1e6, 1e7, 1e8, 50000, 1e5, 25000]);
t("02 読めない金額は NaN", isNaN(M.parseYen("約10万")), true);

// --- 規程の読み取りと点検 ---
var p = M.parseRules(M.SAMPLE_RULES);
t("03 サンプル規程を 11 行読める", [p.rules.length, p.missing, p.problems], [11, [], []]);
t("04 決裁者を → で分ける", p.rules[2].approvers, ["課長", "部長", "本部長"]);
var iss = M.validateRules(R);
t("05 接待交際費の 5万〜10万 の穴を見つける", [iss.length, iss[0].type, has([iss[0].msg], "5万円〜10万円")], [1, "gap", true]);
iss = M.validateRules(M.parseRules("種別,以上,未満,決裁者\nA,0,100万,課長\nA,50万,,部長").rules);
t("06 金額帯の重なりを見つける", [iss.length, iss[0].type, has([iss[0].msg], "50万円〜100万円")], [1, "overlap", true]);
iss = M.validateRules(M.parseRules("種別,以上,未満,決裁者\nA,1万,100万,課長").rules);
t("07 0 円から始まらない・上限がある", iss.map(function (x) { return x.type; }), ["gap", "gap"]);
p = M.parseRules("種別,以上,未満,決裁者\nA,100万,10万,課長\nA,0,,");
t("08 上限が下限以下・決裁者なしは問題として返す", p.problems.length, 2);

// --- 1 件のルート ---
var r = rt({ kind: "物品購入", amount: 98000 });
t("09 9.8 万円の物品 → 課長", r.approvers, ["課長"]);
t("10 境界の直前は案内する", has(r.notes, "あと 2,000円"), true);
r = rt({ kind: "物品購入", amount: 100000 });
t("11 ちょうど 10 万円は上の帯（以上・未満）", r.approvers, ["課長", "部長"]);
r = rt({ kind: "物品購入", amount: "1500万" });
t("12 1,500 万円 → 社長まで・経理部合議", [r.approvers, r.consult], [["課長", "部長", "本部長", "社長"], ["経理部"]]);
r = rt({ kind: "物品購入", amount: 450000, budget: "予算外" });
t("13 予算外は 1 段上の決裁者", [r.approvers, has(r.notes, "予算外")], [["課長", "部長", "本部長"], true]);
r = rt({ kind: "物品購入", amount: 450000, budget: "予算外" }, { overBudgetUp: false });
t("14 予算外で上げない設定", r.approvers, ["課長", "部長"]);
r = rt({ kind: "物品購入", amount: 2e7, budget: "予算外" });
t("15 最上位で予算外 → そのまま", [r.approvers.length, has(r.notes, "最上位")], [4, true]);
r = rt({ kind: "SaaS契約", monthly: 28000, months: 12 });
t("16 継続契約は総額で判定（月 2.8 万 × 12 ＝ 33.6 万）", [r.amount, r.approvers], [336000, ["部長", "本部長"]]);
r = rt({ kind: "SaaS契約", monthly: 28000, months: 1 });
t("17 単月だと下の帯", r.approvers, ["課長", "部長"]);
r = rt({ kind: "業務委託", amount: 300000, personal: "あり", contract: "あり" });
t("18 個人情報・契約書で合議を足す", r.consult, ["情報システム部", "法務部"]);
r = rt({ kind: "業務委託", amount: 300000, contract: "あり" }, { legalDept: "総務部（法務）" });
t("19 合議先の部署名は設定で変えられる", r.consult, ["総務部（法務）"]);
r = rt({ kind: "業務委託", amount: 1200000, contract: "あり" });
t("20 規程に法務部がすでにあれば重ねない", r.consult, ["法務部"]);
r = rt({ kind: "接待交際費", amount: 72000 });
t("21 規程の穴に落ちる稟議は判定できない", [r.status, has(r.problems, "規程の穴")], ["error", true]);
r = rt({ kind: "研修費", amount: 1000 });
t("22 規程にない種別", [r.status, has(r.problems, "規程にありません")], ["error", true]);
r = M.route({ kind: "研修費", amount: 1000 }, M.parseRules("種別,以上,未満,決裁者\nその他,0,,部長").rules);
t("23 「その他」の行があれば使う", [r.approvers, has(r.notes, "その他")], [["部長"], true]);
r = rt({ kind: "物品購入", amount: "" });
t("24 金額なし", r.status, "error");

// --- まとめて（分割発注）---
var reqs = M.parseRequests(M.SAMPLE_REQS);
t("25 サンプル稟議を 7 件読める", [reqs.rows.length, reqs.missing], [7, []]);
var all = M.routeAll(reqs.rows, R);
var st = all.results.map(function (x) { return x.status; });
t("26 サンプルの判定", st, ["warn", "warn", "ok", "ok", "ok", "error", "warn"]);
t("27 9.8万＋9.5万（表記ゆれの同じ取引先）を分割の疑いに", [all.results[0].split.sum, all.results[0].split.approvers], [193000, ["課長", "部長"]]);
t("28 すでに予算外で上がっている稟議は分割扱いしない", all.results[4].status, "ok");
t("29 もう一方（96 万）は分割の疑い（合計 141 万 → 本部長）", all.results[6].split.approvers, ["課長", "部長", "本部長"]);
all = M.routeAll(reqs.rows, R, { splitWindowDays: 7 });
t("30 期間を 7 日にすると 14 日離れた 2 件は対象外", all.results[0].status, "ok");
var csv = M.toCSV(M.routeAll([{ title: "=cmd", kind: "物品購入", amount: 1000 }], R).results);
t("31 CSV で数式を無効化", csv.indexOf("'=cmd") > 0, true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
