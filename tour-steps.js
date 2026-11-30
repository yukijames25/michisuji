/* 使い方ガイドの手順（michisuji） */
window.addEventListener("load", function () {
  Tour.init({ key: "michisuji", steps: [
    { title: "michisuji へようこそ", text: "決裁権限規程を表で貼ると、稟議ごとに「誰の決裁が要るか」「どの部署の合議が要るか」を出します。データは送信しません。" },
    { sel: "#rules", title: "1. 決裁権限規程", text: "種別・以上・未満・決裁者（→ で順番）・合議 の表を貼ります。金額帯の抜けや重なりも見つけます。" },
    { sel: "#reqs", title: "2. 稟議の一覧", text: "件名・種別・金額（または月額と月数）を貼ります。取引先と申請日があると、分割発注の疑いも調べます。" },
    { sel: "#sample", title: "見本で試せます", text: "「見本を入れる」で、規程の穴と分割発注の例が見られます。" },
    { sel: "#out", title: "3. 結果", text: "決裁者の順番と合議先、その理由が出ます。", onEnter: function () { if (document.getElementById("out").hidden) document.getElementById("sample").click(); } }
  ]});
});
