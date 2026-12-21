/**
 * 每日抓取时政 → 生成 public/news.json（GitHub Actions 方案）
 * 放置位置：仓库根目录 jobs/fetch-news.mjs
 * 运行：node jobs/fetch-news.mjs
 * 说明：抓取权威媒体 RSS，输出工作台可解析的 JSON；抓不到就保留旧文件，避免把页面刷成空。
 */
import fs from "node:fs";
import path from "node:path";

/* 实测可用且当天更新的源：中国新闻网（综合/国内/国际）。
   新华网、人民网旧 RSS 仍在返回陈旧内容，中国政府网 RSS 已 404，故不默认启用；
   要加源时按同样格式塞进数组即可，单源失败不影响其它源。 */
const FEEDS = [
  { name: "中新网·要闻", url: "https://www.chinanews.com.cn/rss/scroll-news.xml" },
  { name: "中新网·国内", url: "https://www.chinanews.com.cn/rss/china.xml" },
  { name: "中新网·国际", url: "https://www.chinanews.com.cn/rss/world.xml" }
];

const KP = [
  ["卫星|发射|航天|空间站|探月|火箭", "航天 · 科技自立自强"],
  ["博物馆|文物|非遗|古籍|遗址|传承", "文化传承 · 文化自信"],
  ["旅游|景区|游客|文旅", "文旅融合 · 文旅消费"],
  ["诈骗|案件|警方|违法|判决", "社会治理 · 法治"],
  ["人工智能|大模型|算法|机器人|芯片", "人工智能 · 新质生产力"],
  ["乡村|三农|农业|粮食", "三农 · 乡村振兴 · 粮食安全"],
  ["经济|消费|投资|财政|货币", "经济工作 · 宏观政策"],
  ["医保|医疗|卫生|药品", "医疗保障 · 健康中国"],
  ["生态|污染|碳|绿色|环保", "生态文明 · 双碳"],
  ["就业|毕业生|招聘|技能", "就业优先 · 民生保障"],
  ["教育|学校|学位|教师", "教育 · 人才"],
  ["科技|人工智能|机器人|航天|芯片", "科技创新 · 新质生产力"],
  ["改革|营商|市场|民营", "改革开放 · 营商环境"],
  ["安全|应急|防灾|救灾", "公共安全 · 应急管理"],
  ["文化|非遗|文物|旅游", "文化自信 · 文旅融合"],
  ["外交|访问|国际|联合国", "外交 · 国际形势"],
  ["党建|巡视|从严|纪检", "党的建设 · 全面从严治党"]
];

const pick = (xml, tag) => {
  const m = xml.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">", "i"));
  return m ? m[1] : "";
};
const strip = (s) => String(s || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/\s+/g, " ")
  .trim();
const toDate = (s) => {
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  const m = String(s || "").match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
  if (!m) return new Date().toISOString().slice(0, 10);
  return m[1] + "-" + String(m[2]).padStart(2, "0") + "-" + String(m[3]).padStart(2, "0");
};
const guessK = (title) => {
  for (const [re, tag] of KP) if (new RegExp(re).test(title)) return tag;
  return "时政热点";
};

async function fetchFeed(feed) {
  try {
    const r = await fetch(feed.url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; NewsBot/1.0)" },
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) { console.warn(`[skip] ${feed.name} HTTP ${r.status}`); return []; }
    const xml = await r.text();
    const blocks = xml.split(/<item[\s>]/i).slice(1);
    const items = [];
    for (const b of blocks.slice(0, 8)) {
      const t = strip(pick(b, "title"));
      const u = strip(pick(b, "link"));
      if (!t || !u) continue;
      items.push({
        t,
        s: strip(pick(b, "description")).slice(0, 140),
        k: guessK(t),
        d: toDate(strip(pick(b, "pubDate"))),
        src: feed.name,
        u
      });
    }
    console.log(`[ok] ${feed.name} ${items.length} 条`);
    return items;
  } catch (e) {
    console.warn(`[skip] ${feed.name} ${e.message}`);
    return [];
  }
}

const all = (await Promise.all(FEEDS.map(fetchFeed))).flat();
const seen = new Set();
const items = all
  .filter((x) => (seen.has(x.t) ? false : (seen.add(x.t), true)))
  .sort((a, b) => b.d.localeCompare(a.d))
  .slice(0, 40);

const outDir = path.resolve("public");
const outFile = path.join(outDir, "news.json");
fs.mkdirSync(outDir, { recursive: true });

if (!items.length) {
  console.warn("本次没有抓取到条目，保留旧文件不动。");
  process.exit(0);
}

fs.writeFileSync(
  outFile,
  JSON.stringify({ updated: new Date().toISOString(), count: items.length, items }, null, 2)
);
console.log(`已写入 ${outFile}，共 ${items.length} 条`);
