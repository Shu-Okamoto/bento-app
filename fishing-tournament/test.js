// node fishing-tournament/test.js  — index.html のコア（採点ロジック）を取り出して検証する
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const core = html.split('/*CORE-START*/')[1].split('/*CORE-END*/')[0];
const C = new Function(core + '; return {fishPoints,calcMonth,calcYear,bigFish,otherFish,monthKeys,seasonOfDate,DEFAULT_RANK_POINTS};')();

const cases = [
  // チヌ
  ['chinu',24.9,0],['chinu',25,1],['chinu',29.9,1],['chinu',30,3],['chinu',32.9,3],['chinu',33,4],['chinu',35,5],
  ['chinu',38,7],['chinu',40,10],['chinu',40.9,10],['chinu',41,15],['chinu',43,20],['chinu',45,25],['chinu',49.9,25],
  ['chinu',50,30],['chinu',54.9,30],['chinu',55,35],['chinu',55.9,35],['chinu',56,36],['chinu',60,40],
  // クロ
  ['kuro',25.9,1],['kuro',26,2],['kuro',27,3],['kuro',29.9,5],['kuro',30,6],['kuro',31.9,7],['kuro',32,10],['kuro',34.9,10],
  ['kuro',35,15],['kuro',38,18],['kuro',40,20],['kuro',43,25],['kuro',44.5,25],['kuro',45,27],['kuro',48,30],['kuro',49.9,30],
  ['kuro',50,35],['kuro',55.3,40],
  // 真鯛
  ['madai',29.9,0],['madai',30,2],['madai',39.9,2],['madai',40,5],['madai',56.5,10],['madai',60,15],['madai',65,20],
  ['madai',70,25],['madai',75,30],['madai',79.9,30],['madai',80,35],['madai',85,40],
];
for (const [sp, len, exp] of cases) assert.strictEqual(C.fishPoints(sp, len), exp, `${sp} ${len}`);

// 月集計：5匹釣っても上位4匹のみ。他魚は対象外。
const members = ['A','B','C','D'];
let n = 0; const fish = (member, species, length, name='') => ({ id: String(++n), member, species, length, name });
const month = {
  participants: ['A','B','C','D'],
  catches: [
    fish('A','kuro',44.5), fish('A','chinu',46.2), fish('A','madai',56.5), fish('A','kuro',27), fish('A','kuro',26), // 25+25+10+3 =63 (26cm=2は5匹目)
    fish('B','chinu',50), fish('B','other',78.9,'スズキ'),                                                         // 30
    fish('C','chinu',50),                                                                                       // 30 同点
    // D は参加のみ
  ],
};
const rp = C.DEFAULT_RANK_POINTS;
const rows = C.calcMonth(month, members, rp);
assert.deepStrictEqual(rows.map(r => [r.member, r.total, r.rank, r.rankPt]), [['A',63,1,40],['B',30,2,30],['C',30,2,30],['D',0,4,0]]);
assert.strictEqual(rows[0].fish.filter(f => f.counted).length, 4);
assert.strictEqual(rows[0].fish.find(f => f.length === 26).counted, false);
assert.ok(rows[1].tied && rows[2].tied && !rows[0].tied);

// 年間
const sd = { months: { '2026-12': month, '2027-01': { participants: ['A','D'], catches: [fish('D','kuro',50)] } } };
const y = C.calcYear(sd, members, rp, 2027);
assert.strictEqual(y.held, 2);
const by = Object.fromEntries(y.rows.map(r => [r.member, r]));
assert.strictEqual(by.A.total, 40 + 0); // 1月: A は釣果0pt → 入賞ポイントなし
assert.strictEqual(by.D.total, 0 + 40);
assert.strictEqual(by.A.perfect, true); assert.strictEqual(by.B.perfect, false);
assert.strictEqual(by.B.total, 30);
assert.ok(by.A.tied && by.D.tied && by.A.rank === 1 && by.D.rank === 1); // 40点同士は同順位

// 大物
const big = C.bigFish([{member:'A',species:'kuro',length:47.5,month:'2027-01'},{member:'B',species:'kuro',length:47.5,month:'2027-02'},{member:'C',species:'chinu',length:48.9,month:'2027-03'}]);
assert.strictEqual(big.kuro.winners.length, 2); assert.strictEqual(big.madai, null);
const oth = C.otherFish([{member:'A',species:'other',name:'スズキ',length:78.9,month:'x'},{member:'B',species:'other',name:'スズキ',length:60,month:'x'}]);
assert.strictEqual(oth.length, 1); assert.strictEqual(oth[0].winners[0].member, 'A');

// 年度
assert.strictEqual(C.seasonOfDate(new Date(2026,11,4)), 2027); assert.strictEqual(C.seasonOfDate(new Date(2027,10,30)), 2027);
assert.deepStrictEqual(C.monthKeys(2027).slice(0,3), ['2026-12','2027-01','2027-02']); assert.strictEqual(C.monthKeys(2027).length, 12);
console.log('OK', cases.length, 'point cases + month/year/bigfish');
