/* 使い方ガイドの台本（michisuji）。初めて開いた人には自動で再生する。 */
window.addEventListener("load", function () {
  Tour.init({ key: "michisuji-v2", steps: [
    { title: "稟議の承認ルートを、規程から出します", text: "決裁権限規程の表と稟議の一覧を貼ると、1 件ずつ「誰の決裁と合議が要るか」を出します。\nデータはこの端末の中だけで扱い、どこにも送りません。", ms: 5200 },
    { sel: "#sample", title: "見本で試してみます", text: "「見本を入れる」を押すと、規程と稟議の例が入り、すぐ結果が出ます。", act: "click", real: true, ms: 4200 },
    { sel: "#tbody tr:nth-child(4) td:nth-child(6)", title: "決裁ルート", text: "稟議ごとに、決裁を回す順番（部長 → 本部長 など）が出ます。合議する部署も、となりの列に出ます。", ms: 5200 },
    { sel: "#issues", title: "規程の穴を見つけます", text: "どの決裁者にも当てはまらない金額帯があると、ここに出ます。", ms: 4600 },
    { sel: "#tbody tr:nth-child(1) td:nth-child(8)", title: "分割発注の疑い", text: "同じ取引先に近い日付で分けた稟議は、合計すると上の決裁者が要ることを知らせます。", ms: 5400 },
    { sel: "main > section:nth-of-type(1) .row + .row", title: "会社に合わせる", text: "予算外の扱い、分割を見る期間（日数）、合議先を変えられます。", ms: 4600 },
    { sel: "#rules", title: "次は自社の規程で", text: "Excel から規程と稟議をコピーして貼り、「ルートを出す」を押します。", ms: 4800 }
  ]});
});
