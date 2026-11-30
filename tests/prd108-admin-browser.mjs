import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import { checkTemplateDraftEditor } from "./prd108-template-drafts.mjs";

const site = "http://127.0.0.1:5273";
const runtime = dirname(process.env.HOME || "");
assert.equal(process.env.KB_BASE_URL, "http://127.0.0.1:28086");
assert(runtime.endsWith("/.runtime/development/v1"));
const evidence = join(runtime, "evidence");
const output = join(evidence, "prd108-admin-" + randomUUID());
await mkdir(output, { mode: 0o700 });
const read = async path => JSON.parse(await readFile(path, "utf8"));
const accounts = await read(join(runtime, "private/test-accounts.json"));
const instance = await read(join(runtime, "manifest.json"));
const samplePath = join(evidence, "prd108-pilot-ui.json");
assert.equal((await stat(samplePath)).mode & 0o777, 0o600, "Private pilot fixture manifest required");
const samples = await read(samplePath);
assert.equal(accounts.owner.username, "admin-test");
assert.equal(accounts.instanceId, instance.instanceId);
if (samples.instanceId) assert.equal(samples.instanceId, instance.instanceId);
const checks = [];
const errors = [];
const external = [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1536, height: 1030 } });
await context.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin === site || ["data:", "blob:"].includes(url.protocol)) return route.continue();
  external.push(url.origin);
  return route.abort();
});
const page = await context.newPage();
page.setDefaultTimeout(15_000);
page.on("pageerror", error => errors.push(error.message));
let signedIn = false;

function withResponse(method, pattern, act) {
  return Promise.all([
    page.waitForResponse(response => method === response.request().method()
      && pattern.test(new URL(response.url()).pathname)),
    act()
  ]).then(async ([response]) => {
    assert.equal(response.status(), 200);
    const payload = await response.json();
    assert.equal(payload.code, 200, String(payload.msg || "Business response failed"));
    return payload;
  });
}

const path = route => site + "/knowledge/" + route;
const titles = {
  question: "题库",
  product: "成品库",
  source: "来源资料",
  material: "历史题单",
  kp: "考点管理",
  outline: "大纲管理",
  experience: "资料模板",
  compositions: "卷库"
};
const filePrefix = {
  question: "01-题库",
  product: "02-成品库",
  kp: "03-考点",
  outline: "04-大纲",
  experience: "05-资料模板",
  compositions: "06-卷库"
};

async function screen(name) {
  await page.locator(".el-loading-mask:visible").first().waitFor({ state: "hidden" });
  const filename = name + ".png";
  await page.screenshot({ path: join(output, filename), animations: "disabled" });
  return filename;
}

async function onPage(route) {
  await page.goto(path(route), { waitUntil: "domcontentloaded" });
  await page.locator(".sidebar-container").getByRole("link", { name: titles[route], exact: true, includeHidden: true }).first().waitFor({ state: "attached" });
  assert.equal(await page.getByRole("navigation", { name: "知识库查询页" }).count(), 0);
}

async function search(title, { placeholder = /请输入(资料名称|名称|标题)|在题干中搜索|输入卷名或组合名/, inputValue = title, scope = page } = {}) {
  const input = scope.getByPlaceholder(placeholder).first();
  await input.fill(inputValue);
  const form = input.locator("xpath=ancestor::form[1]");
  await form.getByRole("button", { name: /^(搜索|查询)$/ }).first().click();
  const match = scope.getByRole("row").filter({ hasText: title }).first();
  await match.waitFor({ state: "visible" });
  return match;
}

async function checkQuestion(token) {
  const target = samples.question;
  const listEndpoint = /\/dev-api\/knowledge\/question\/list$/;
  const all = await withResponse("GET", listEndpoint, () => onPage("question"));
  const cleanup = await read(join(evidence, "prd108-confirmed-fixture-cleanup.json"));
  assert.equal(Number(all.total), cleanup.verified.defaultQuestionCount);
  const math = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "170", exact: true }) });
  await math.locator(".question-list-title .katex-html").first().waitFor({ state: "visible" });
  await math.getByText("选择题", { exact: true }).waitFor({ state: "visible" });
  assert.equal(await math.getByText(/历史值/).count(), 0);
  const mathScreenshot = await screen(filePrefix.question + "-列表公式与题型");
  const auth = { Authorization: "Bearer " + token };
  const dictSizes = {};
  for (const [dict, minimum] of [["kb_question_type", 9], ["kb_exam_type", 11], ["kb_difficulty", 3], ["kb_subject", 2]]) {
    const result = await page.request.get(site + "/dev-api/system/dict/data/type/" + dict, { headers: auth });
    const view = await result.json();
    assert.equal(view.code, 200);
    dictSizes[dict] = view.data.length;
    assert(dictSizes[dict] >= minimum, dict + " 下拉选项缺失");
    if (dict === "kb_subject") assert.deepEqual(view.data.map(value => value.dictValue).sort(), ["MATH", "SCIENCE"]);
  }
  const regions = await read(join(evidence, "prd108-region-catalogue.json"));
  assert.equal(regions.instanceId, instance.instanceId);
  for (const place of regions.verifiedLocation) {
    const result = await page.request.get(site + "/dev-api/knowledge/region/" + place.code, { headers: auth });
    const view = await result.json();
    assert.equal(view.code, 200);
    assert.equal(view.data.name, place.name);
    assert.equal(view.data.parentCode ?? null, place.parent);
  }
  const bin = await withResponse("GET", listEndpoint, () => page.getByText("已删除 / 回收站", { exact: true }).first().click());
  assert(Number(bin.total) >= cleanup.verified.recycleBinCount, "已回收的验收样本应仍在回收站");
  assert(bin.rows.every(row => row.status === "DELETED"), "回收站只显示已删除题目");
  const approved = await withResponse("GET", listEndpoint, () => page.getByText("已批准", { exact: true }).first().click());
  assert(approved.total > 0 && approved.total < all.total);
  const restored = await withResponse("GET", listEndpoint, () => page.getByText("全部记录", { exact: true }).first().click());
  assert.equal(restored.total, all.total);
  const found = await search(target.title, { placeholder: "在题干中搜索", inputValue: target.query || "公园小河边" });
  const listScreenshot = await screen(filePrefix.question + "-列表");
  const detailResponse = await withResponse("GET", new RegExp("/dev-api/knowledge/question/" + target.id + "$"), () =>
    found.getByRole("button", { name: /详情|查看/, exact: false }).first().click());
  const value = detailResponse.data;
  assert.equal(String(value.id), String(target.id));
  assert.equal(value.questionV2.items.length, 2);
  assert.equal(await page.getByText(/请拆为独立选择题/).count(), 0);
  await page.getByRole("region", { name: "题目类型", exact: true }).waitFor({ state: "visible" });
  const reading = page.getByRole("region", { name: "题目内容", exact: true });
  await reading.getByRole("heading", { name: "解析", exact: true }).waitFor({ state: "visible" });
  await reading.getByRole("heading", { name: "答案", exact: true }).waitFor({ state: "visible" });
  assert.equal(await page.getByRole("dialog", { name: "题目检查", exact: true }).count(), 0);
  await page.getByRole("heading", { name: /q29-2/ }).waitFor({ state: "visible" });
  const panel = page.getByRole("region", { name: "题元 v2" });
  const clips = await panel.locator("iframe").elementHandles();
  let imageCount = 0;
  for (let attempt = 0; attempt < 40 && imageCount < target.assets; attempt++) {
    const sizes = await Promise.all(clips.map(async clip => {
      const frame = await clip.contentFrame();
      if (!frame) return 0;
      try {
        return await frame.locator("img").evaluateAll(images => images.filter(image => image.complete && image.naturalWidth > 0).length);
      } catch (error) {
        if (/Execution context was destroyed|Frame was detached/.test(error.message)) return 0;
        throw error;
      }
    }));
    imageCount = sizes.reduce((sum, count) => sum + count, 0);
    if (imageCount < target.assets) await page.waitForTimeout(350);
  }
  assert.equal(imageCount, target.assets, "题元预览须显示所有原图");
  const options = await panel.locator(".option-grid iframe").elementHandles();
  assert.equal(options.length, 3);
  for (const option of options) {
    const frame = await option.contentFrame();
    assert(frame);
    await frame.waitForFunction(() => [...globalThis.document.images].some(image => image.naturalWidth > 0
      && image.getBoundingClientRect().bottom <= globalThis.innerHeight));
  }
  await page.getByRole("heading", { name: /q29-1/ }).evaluate(heading => heading.scrollIntoView({ block: "start" }));
  const screenshot = await screen(filePrefix.question);
  await page.getByText("关联资料", { exact: true }).first().click();
  await page.getByText(/q29-2.*3/).first().waitFor({ state: "visible" });
  await screen(filePrefix.question + "-原卷分项");
  checks.push({ page: "题库", id: String(value.id), itemCount: 2, imageCount, localTotal: all.total, approvedTotal: approved.total, listScreenshot, mathScreenshot, dictSizes, screenshot });
}

async function visiblePdf(region, pageNumber = 1) {
  const canvas = region.locator('canvas[aria-label="PDF 第 ' + pageNumber + ' 页"]');
  await canvas.waitFor({ state: "visible" });
  const handle = await canvas.elementHandle();
  await page.waitForFunction(node => {
    if (!node.style.width || node.closest(".el-loading-parent--relative")?.querySelector(".el-loading-mask:not([style*=none])")) return false;
    const pixels = node.getContext("2d").getImageData(0, 0, node.width, node.height).data;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] && pixels[index] < 220) return true;
    }
    return false;
  }, handle);
  return canvas;
}

function pdfResponse(pathname) {
  return page.waitForResponse(async response => {
    if (response.request().method() !== "GET" || new URL(response.url()).pathname !== pathname) return false;
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    assert(bytes.subarray(0, 5).equals(Buffer.from("%PDF-")));
    return true;
  });
}

async function checkSource() {
  const title = "小学科学五年级上册期中学业品质调研（温州）";
  await onPage("source");
  const row = await search(title);
  const bytes = pdfResponse("/dev-api/knowledge/asset/143/content");
  const detail = await withResponse("GET", /\/dev-api\/knowledge\/source\/14$/,
    () => row.getByRole("button", { name: "详情", exact: true }).click());
  await bytes;
  assert.equal(String(detail.data.id), "14");
  const dialog = page.getByRole("dialog", { name: "查看来源" });
  const preview = dialog.getByRole("region", { name: "原件与附件" });
  await dialog.getByRole("heading", { name: title }).waitFor({ state: "visible" });
  await preview.getByText("wenzhou-原题.pdf", { exact: true }).waitFor({ state: "visible" });
  const firstPage = await visiblePdf(preview);
  assert((await firstPage.boundingBox()).y < 400, "来源原件应从首屏开始显示");
  const info = dialog.locator("details.source-details");
  assert.equal(await info.evaluate(node => node.open), false);
  const screenshot = await screen("07-来源-原件预览");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    preview.getByRole("button", { name: "下载", exact: true }).click()
  ]);
  assert.equal(download.suggestedFilename(), "wenzhou-原题.pdf");
  assert.equal(await download.failure(), null);
  await dialog.getByText("来源信息", { exact: true }).click();
  assert.equal(await info.evaluate(node => node.open), true);
  checks.push({ page: "来源资料", id: "14", assetId: "143", screenshot });
}

async function checkProduct(token) {
  const target = samples.product;
  await onPage("product");
  const found = await search(target.title, { placeholder: "请输入资料名称" });
  const listScreenshot = await screen(filePrefix.product + "-列表");
  const detail = await withResponse("GET", new RegExp("/dev-api/knowledge/product-library/" + target.id + "$"),
    () => found.getByRole("button", { name: "查看成品", exact: true }).first().click());
  assert.equal(String(detail.data.id), String(target.id));
  await page.getByRole("button", { name: "历史版本", exact: true }).click();
  const history = page.getByRole("region", { name: "成品历史版本" });
  const selected = await withResponse("GET", new RegExp("/dev-api/knowledge/product-library/" + target.id
    + "/versions/" + target.currentVersion.id + "$"),
    () => history.getByRole("button", { name: "查看此版", exact: true }).first().click());
  assert.equal(String(selected.data.id), String(target.currentVersion.id));
  const historyPreview = page.getByRole("region", { name: "成品预览" });
  const historyMain = selected.data.files.find(file => file.role === "MAIN");
  assert(historyMain);
  await historyPreview.getByText(historyMain.fileName, { exact: true }).waitFor({ state: "visible" });
  await visiblePdf(historyPreview);
  await page.getByRole("button", { name: "返回当前版", exact: true }).click();
  const response = await page.request.get(site + "/dev-api/knowledge/asset/" + target.assetId + "/content", {
    headers: { Authorization: "Bearer " + token }, maxRedirects: 0
  });
  assert(response.ok());
  const bytes = await response.body();
  assert(bytes.subarray(0, 5).equals(Buffer.from("%PDF-")));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha256, target.sha256);
  const screenshot = await screen(filePrefix.product);
  checks.push({ page: "成品库", id: String(target.id), assetId: String(target.assetId), sha256, listScreenshot, screenshot });
  const files = detail.data.currentVersion.files;
  const expectedFiles = target.currentVersion.files;
  const productIds = files.map(file => String(file.productId)).sort();
  assert.deepEqual(productIds, expectedFiles.map(file => String(file.productId)).sort());
  const preview = page.getByRole("region", { name: "成品预览" });
  const main = files.find(file => file.role === "MAIN");
  const answer = files.find(file => file.role === "ANSWER_INLINE");
  assert(main && answer);
  await preview.getByText(main.fileName, { exact: true }).waitFor({ state: "visible" });
  const canvas = await visiblePdf(preview);
  assert((await canvas.boundingBox()).y < 400, "成品预览应从首屏开始显示");
  const first = await screen(filePrefix.product + "-成品预览");
  const answerRequest = pdfResponse("/dev-api/knowledge/product-library/" + detail.data.id + "/files/" + answer.id);
  await preview.getByRole("button", { name: "解析卷", exact: true }).click();
  const savedAnswer = expectedFiles.find(file => file.role === "ANSWER_INLINE");
  assert(savedAnswer);
  assert.equal(createHash("sha256").update(await (await answerRequest).body()).digest("hex"), savedAnswer.sha256);
  await preview.getByText(answer.fileName, { exact: true }).waitFor({ state: "visible" });
  await visiblePdf(preview);
  await preview.getByRole("button", { name: "下一页", exact: true }).click();
  await visiblePdf(preview, 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await visiblePdf(preview, 2);
  assert(await preview.evaluate(node => node.scrollWidth <= node.clientWidth + 1), "窄屏预览不应横向溢出");
  const second = await screen(filePrefix.product + "-教师版窄屏");
  await page.setViewportSize({ width: 1536, height: 1030 });
  checks.push({ page: "成品库", id: String(detail.data.id), source: "参照物练习原件", productIds, mainMember: main.id, answerMember: answer.id, screenshot: first, narrowScreenshot: second });
}

async function checkMaterialPreview() {
  await onPage("material");
  const archive = await search(samples.product.title);
  const oldPdf = pdfResponse("/dev-api/knowledge/asset/" + samples.product.assetId + "/content");
  await archive.getByRole("button", { name: "详情", exact: true }).click();
  assert.equal(createHash("sha256").update(await (await oldPdf).body()).digest("hex"), samples.product.sha256);
  const oldPreview = page.getByRole("region", { name: "资料内容预览" });
  await oldPreview.getByText(/归档成品 · 空白卷/).waitFor({ state: "visible" });
  await visiblePdf(oldPreview);
  const archiveScreenshot = await screen("08-历史题单-归档成品");
  await onPage("material");
  const fallback = await search(samples.compositions[0].title);
  await fallback.getByRole("button", { name: "详情", exact: true }).click();
  const sheet = page.getByRole("article", { name: "按题位预览" });
  await sheet.waitFor({ state: "visible" });
  const displayed = sheet.locator("iframe").first();
  await displayed.waitFor({ state: "visible" });
  const content = await (await displayed.elementHandle()).contentFrame();
  await content.waitForFunction(() => !!globalThis.document.body.textContent.trim());
  const fallbackScreenshot = await screen("08-历史题单-实际题目");
  const previewPager = page.locator('[aria-label="预览题位分页"]');
  await previewPager.getByText("3", { exact: true }).click();
  await sheet.getByRole("heading", { name: "四、填空题", exact: true }).waitFor({ state: "visible" });
  assert.equal(await sheet.getByText(/（续）/).count(), 0);
  assert.equal(await sheet.locator(".preview-score").count(), 0);
  const blankScoreScreenshot = await screen("08-历史题单-分值留空");
  checks.push({ page: "历史题单", archivedCompositionId: "6", archiveAssetId: samples.product.assetId, fallbackCompositionId: samples.compositions[0].id, archiveScreenshot, fallbackScreenshot, blankScoreScreenshot });
}

async function checkTemplateSample() {
  const oldPdf = pdfResponse("/dev-api/knowledge/asset/" + samples.product.assetId + "/content");
  await page.goto(path("experience") + "?templateId=26&templateVersionId=29", { waitUntil: "domcontentloaded" });
  assert.equal(createHash("sha256").update(await (await oldPdf).body()).digest("hex"), samples.product.sha256);
  const archive = page.getByRole("region", { name: "模板成品预览" });
  await archive.getByText("模板第 3 版", { exact: true }).waitFor({ state: "visible" });
  await archive.getByText(/参照物练习5份/).waitFor({ state: "visible" });
  await visiblePdf(archive);
  const archiveScreenshot = await screen("05-资料模板-归档成品");
  checks.push({ page: "资料模板成品", archiveVersionId: "29", archiveAssetId: samples.product.assetId, archiveScreenshot });
}

async function checkRealProductPilot() {
  const samples = ["yumi", "misiai-corrected"];
  for (const type of samples) {
    const fixture = await read(join(evidence, "prd108-real-product-pilot-v1-" + type + ".json"));
    assert.equal(fixture.instanceId, instance.instanceId);
    const downloaded = pdfResponse("/dev-api/knowledge/asset/" + fixture.assetId + "/content");
    await page.goto(path("product") + "?productId=" + fixture.productId, { waitUntil: "domcontentloaded" });
    const pdf = await downloaded;
    assert.equal(createHash("sha256").update(await pdf.body()).digest("hex"), fixture.sha256);
    const preview = page.getByRole("region", { name: "冻结原件预览" });
    await visiblePdf(preview);
    await preview.getByText(new RegExp("第 1 / " + fixture.pages + " 页")).waitFor({ state: "visible" });
    const screenshot = await screen(type === "yumi" ? "02-成品库-玉米发售原件" : "02-成品库-幂思重排样卷");
    checks.push({ page: "真实成品试迁", sample: type, productId: fixture.productId, screenshot });
  }
  await onPage("material");
  const match = await search("四上数学第四单元｜加法模型和乘法模型三类专项");
  const materialPdf = pdfResponse("/dev-api/knowledge/asset/144/content");
  await match.getByRole("button", { name: "详情", exact: true }).click();
  await materialPdf;
  const material = page.getByRole("region", { name: "资料内容预览" });
  await material.getByText(/归档成品 · 题目与解析/).waitFor({ state: "visible" });
  await visiblePdf(material);
  const templatePdf = pdfResponse("/dev-api/knowledge/asset/144/content");
  await page.goto(path("experience") + "?templateId=27&templateVersionId=31", { waitUntil: "domcontentloaded" });
  await templatePdf;
  const template = page.getByRole("region", { name: "模板成品预览" });
  await template.getByText(/已归档 · 题目与解析/).waitFor({ state: "visible" });
  await visiblePdf(template);
  const screenshot = await screen("05-资料模板-玉米发售样例");
  checks.push({ page: "合订原件预览", assetId: "144", compositionId: "4", templateVersionId: "31", screenshot });
}

async function checkKp() {
  const target = samples.kp;
  await onPage("kp");
  const found = await search(target.title);
  const listScreenshot = await screen(filePrefix.kp + "-列表");
  const response = await withResponse("GET", new RegExp("/dev-api/knowledge/kp/" + target.id + "$"),
    () => found.getByRole("button", { name: /^(详情|查看)$/ }).first().click());
  assert.equal(String(response.data.id), String(target.id));
  await page.getByText("查看考点", { exact: true }).waitFor({ state: "visible" });
  const screenshot = await screen(filePrefix.kp);
  checks.push({ page: "考点管理", id: String(target.id), listScreenshot, screenshot });
}

async function checkOutline(token) {
  const target = samples.outline;
  const detailRequests = [];
  const trackDetail = request => {
    const match = new URL(request.url()).pathname.match(/^\/dev-api\/knowledge\/outline\/(\d+|undefined|null)$/);
    if (match) detailRequests.push(match[1]);
  };
  page.on("request", trackDetail);
  await onPage("outline");
  const root = page.getByRole("region", { name: "统一课程大纲" });
  const branches = root.getByRole("region", { name: "课程大纲教材分支" });
  await branches.waitFor({ state: "visible" });
  assert.equal(await root.getByRole("heading", { name: "统一课程大纲", exact: true }).count(), 1);
  assert.equal(await root.getByRole("button", { name: "新增大纲", exact: true }).count(), 0);
  const merged = await read(join(evidence, "prd108-outline-merge.json"));
  assert.equal(merged.instanceId, instance.instanceId);
  const auth = { Authorization: "Bearer " + token };
  const summary = await page.request.get(site + "/dev-api/knowledge/outline/list", {
    params: { catalogKind: "TEXTBOOK", pageNum: 1, pageSize: 20 }, headers: auth
  });
  const listed = await summary.json();
  assert.equal(listed.code, 200);
  const migrated = Object.values(merged.mapped.kb_outline).map(String);
  const allIds = listed.rows.map(row => String(row.id));
  assert(migrated.every(id => allIds.includes(id)), "统一大纲应包含幂思与玉米全部试迁分支");
  const imported = listed.rows.find(row => String(row.id) === String(merged.mapped.kb_outline["4"]));
  const branch = await page.request.get(site + "/dev-api/knowledge/outline/" + imported.id, { headers: auth });
  const branchData = (await branch.json()).data;
  assert.equal(branchData.nodes.length, imported.nodeCount);
  assert(branchData.nodes.length > 4, "幂思九下应补录同源章节");
  const duplicate = await page.request.post(site + "/dev-api/knowledge/outline", {
    headers: auth, data: {
      title: "验收检查：重复教材分支", subject: imported.subject, catalogKind: imported.catalogKind,
      textbookVersion: "浙教版", grade: imported.grade, term: imported.term, edition: "浙教版（2024）",
      status: "DRAFT"
    }
  });
  const dupResult = await duplicate.json();
  if (dupResult.code === 200 && dupResult.data?.id) {
    await page.request.delete(site + "/dev-api/knowledge/outline/" + dupResult.data.id, { headers: auth });
  }
  assert.equal(dupResult.code, 409, "服务端应拦截同一教材修订的重复目录");
  assert.match(dupResult.msg, /相同教材分支/);
  const name = "浙教版七年级上册数学";
  const ninth = "浙教版九年级下册数学";
  const branchName = branches.getByRole("button", { name: ninth, exact: true });
  await branchName.waitFor({ state: "visible" });
  const branchRow = branches.getByRole("row").filter({ has: page.getByRole("button", { name: ninth, exact: true }) });
  await branchRow.getByText("2024版", { exact: true }).waitFor({ state: "visible" });
  assert.equal(await branches.getByText(/幂思|核实节选|官方电子版未列版次/).count(), 0);
  const listScreenshot = await screen(filePrefix.outline + "-统一入口");
  await search(name, { inputValue: target.title });
  const lookup = page.waitForResponse(response => {
    const url = new URL(response.url());
    const params = url.searchParams;
    return url.pathname === "/dev-api/knowledge/outline/list"
      && params.get("textbookVersion") === "ZHEJIAO" && params.get("subject") === "MATH"
      && params.get("grade") === "G7" && params.get("term") === "FIRST";
  });
  const found = await search(name);
  assert.equal((await (await lookup).json()).rows.some(row => String(row.id) === String(target.id)), true);
  const resultsScreenshot = await screen(filePrefix.outline + "-列表");
  assert.equal(await branches.getByText("目录类型", { exact: true }).count(), 0);
  assert.equal(detailRequests.length, 0, "未展开教材分册时不读取章节");
  const panel = branches.getByRole("region", { name: name + "章节" });
  const expanded = await withResponse("GET", new RegExp("/dev-api/knowledge/outline/" + target.id + "$"),
    () => found.locator(".el-table__expand-icon[aria-expanded=false]").click());
  assert.deepEqual(detailRequests, [String(target.id)]);
  page.off("request", trackDetail);
  const nodes = expanded.data.nodes;
  const index = new Map(nodes.map(node => [String(node.id), node]));
  const child = index.get(String(target.nodeId));
  assert(child?.parentId, "试迁样本须包含子章节");
  const ancestors = [];
  for (let parent = index.get(String(child.parentId)); parent; parent = index.get(String(parent.parentId))) {
    ancestors.unshift(parent.title);
  }
  const childTitle = panel.getByText(child.title, { exact: true });
  await panel.getByText(ancestors[0], { exact: true }).waitFor({ state: "visible" });
  assert.equal(await childTitle.isVisible(), false);
  for (const title of ancestors) {
    await panel.getByText(title, { exact: true }).click();
  }
  await childTitle.waitFor({ state: "visible" });
  await panel.evaluate(async tree => {
    await new Promise(resolve => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)));
    await Promise.allSettled(tree.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
  const branchTreeScreenshot = await screen(filePrefix.outline + "-展开章节");
  await found.locator(".el-table__expand-icon[aria-expanded=true]").click();
  await panel.waitFor({ state: "hidden" });
  const tree = found.getByRole("button", { name: "详情", exact: true });
  await tree.click();
  const help = page.getByRole("button", { name: "按此分支查内容", exact: true });
  await help.waitFor({ state: "visible" });
  await page.getByRole("dialog", { name, exact: true }).waitFor({ state: "visible" });
  if (target.nodeTitle) await page.getByText(target.nodeTitle, { exact: true }).first().waitFor({ state: "visible" });
  const screenshot = await screen(filePrefix.outline);
  if (target.nodeId && target.nodeTitle) {
    const node = page.getByRole("row").filter({ hasText: target.nodeTitle }).first();
    await Promise.all([
      page.waitForURL(url => url.pathname === "/knowledge/question" && url.searchParams.get("outlineNodeId") === String(target.nodeId)),
      node.getByRole("button", { name: "查内容", exact: true }).click()
    ]);
    await page.getByPlaceholder("在题干中搜索").waitFor({ state: "visible" });
  }
  checks.push({ page: "大纲管理", id: String(target.id), nodeId: target.nodeId, migrated: migrated.length, duplicateCode: dupResult.code, listScreenshot, resultsScreenshot, branchTreeScreenshot, screenshot });
}

async function checkOutlineCoverage(authToken) {
  await onPage("outline");
  const branches = page.getByRole("region", { name: "课程大纲教材分支" });
  const rowFor = id => branches.getByRole("row").filter({
    has: page.getByRole("cell", { name: id, exact: true })
  });
  await rowFor("11").getByText("全册已核对", { exact: true }).waitFor({ state: "visible" });
  const partial = rowFor("19");
  await partial.getByText("部分录入", { exact: true }).waitFor({ state: "visible" });
  await rowFor("10").getByText("待核对全册", { exact: true }).waitFor({ state: "visible" });
  const listScreenshot = await screen("04-大纲-覆盖概览");

  async function filterCoverage(code, label) {
    await branches.getByRole("combobox", { name: "目录覆盖", exact: true }).press("Enter");
    await page.getByRole("option", { name: label, exact: true }).click();
    const filtered = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === "/dev-api/knowledge/outline/list"
        && url.searchParams.get("coverageStatus") === code
        && url.searchParams.get("pageNum") === "1";
    });
    await branches.getByRole("button", { name: "搜索", exact: true }).click();
    const result = await (await filtered).json();
    assert.equal(result.code, 200);
    assert(result.rows.every(row => row.coverageStatus === code));
    return result;
  }
  const empty = await filterCoverage("EMPTY", "未录入");
  assert(empty.rows.every(row => row.nodeCount === 0));
  await rowFor("10").waitFor({ state: "hidden" });
  await filterCoverage("PARTIAL", "部分录入");

  const detail = await withResponse("GET", /\/dev-api\/knowledge\/outline\/19$/,
    () => partial.getByRole("button", { name: "查看待补", exact: true }).click());
  assert.equal(detail.data.coverageStatus, "PARTIAL");
  assert(detail.data.coverageNote?.trim());
  const panel = page.getByRole("region", { name: "目录覆盖与待补" });
  await panel.getByText(detail.data.coverageNote, { exact: true }).waitFor({ state: "visible" });
  const pendingScreenshot = await screen("04-大纲-待补详情");
  await panel.getByRole("button", { name: "更新覆盖说明", exact: true }).click();
  const editCoverage = page.getByRole("dialog", { name: "更新目录覆盖", exact: true });
  await editCoverage.getByPlaceholder("记录已录范围、还缺哪些章，或全册目录的核对证据")
    .waitFor({ state: "visible" });
  await editCoverage.getByRole("button", { name: "取消", exact: true }).click();

  const fullCheck = await page.request.get(site + "/dev-api/knowledge/outline/11", {
    headers: { Authorization: "Bearer " + authToken }
  }).then(response => response.json());
  assert.equal(fullCheck.code, 200);
  assert.equal(fullCheck.data.coverageStatus, "COMPLETE");
  assert(fullCheck.data.nodes.some(node => node.title.includes("机械运动")), "补录后应保留原已核章节");

  const waitForKp = pending => page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === "/dev-api/knowledge/kp/list"
      && url.searchParams.get("outlineId") === "11"
      && (pending ? url.searchParams.get("missingChapter") === "true" : !url.searchParams.has("missingChapter"));
  });
  const pendingRequest = waitForKp(true);
  await page.goto(path("kp") + "?outlineId=11&missingChapter=true", { waitUntil: "domcontentloaded" });
  const pending = await (await pendingRequest).json();
  assert.equal(pending.code, 200);
  assert.equal(Number(pending.total), Number(fullCheck.data.pendingKpCount));
  const onlyMissing = page.getByRole("checkbox", { name: "只看待挂章", exact: true });
  assert(await onlyMissing.isChecked());
  const filterScreenshot = await screen("03-考点-待挂章");
  const allRequest = waitForKp(false);
  await page.getByText("只看待挂章", { exact: true }).click();
  const all = await (await allRequest).json();
  assert.equal(all.code, 200);
  assert(!(await onlyMissing.isChecked()));
  assert(Number(all.total) > Number(pending.total), "取消待挂章筛选后应恢复已挂章考点");
  checks.push({ page: "大纲覆盖与待挂章", full: "11", partial: "19", migrated: "10", emptyCount: empty.total,
    pendingCount: pending.total, restoredCount: all.total, listScreenshot, pendingScreenshot, filterScreenshot });
}

async function checkExperience() {
  const target = samples.experience;
  await onPage("experience");
  const found = await search(target.title, { placeholder: "请输入名称" });
  const listScreenshot = await screen(filePrefix.experience + "-列表");
  const versions = await withResponse("GET", new RegExp("/dev-api/knowledge/experiences/" + target.id + "/versions$"),
    () => found.getByRole("button", { name: "版本与预览", exact: true }).click());
  const number = target.versionNo || versions.rows[0]?.versionNo;
  assert(number);
  const versionRow = page.getByRole("row").filter({ hasText: new RegExp("第\\s*" + number + "\\s*版") }).first();
  await versionRow.waitFor({ state: "visible" });
  const detailAction = versionRow.getByRole("button", { name: /查看版式|查看 v2 定义|查看详情|查看与取源/ }).first();
  const version = versions.rows.find(item => Number(item.versionNo) === Number(number));
  await withResponse("GET", new RegExp("/dev-api/knowledge/experience-versions/" + version.id + "$"),
    () => detailAction.click());
  const screenshot = await screen(filePrefix.experience);
  if (target.historyVersionNo) {
    await page.keyboard.press("Escape");
    const old = versions.rows.find(item => Number(item.versionNo) === Number(target.historyVersionNo));
    assert(old, "Historical template version missing");
    const oldRow = page.getByRole("row").filter({ hasText: new RegExp("第\\s*" + old.versionNo + "\\s*版") }).first();
    await withResponse("GET", new RegExp("/dev-api/knowledge/experience-versions/" + old.id + "$"),
      () => oldRow.getByRole("button", { name: /查看版式|查看 v2 定义|查看与取源/ }).first().click());
    await screen(filePrefix.experience + "-历史版");
  }
  checks.push({ page: "资料模板", id: String(target.id), versionNo: Number(number), versionId: String(version.id), versions: versions.rows.map(item => item.versionNo), listScreenshot, screenshot });
}

async function checkCompositions() {
  const visibleIds = new Set(["3", "4", "6"]);
  const rows = samples.compositions.filter(sample => visibleIds.has(String(sample.id)));
  assert.equal(rows.length, visibleIds.size, "试迁回执应覆盖三个真实卷和题单");
  for (const [index, target] of rows.entries()) {
    await onPage("compositions");
    const found = await search(target.title, { placeholder: "输入卷名或组合名" });
    const listScreenshot = index === 0 ? await screen(filePrefix.compositions + "-列表") : null;
    const version = String(target.id) === "3" ? 2 : target.structureVersion || 1;
    const detailResponse = await withResponse("GET", new RegExp("/dev-api/knowledge/material/" + target.id + "/versions/" + version + "$"),
      () => found.getByRole("button", { name: "详情与版本", exact: true }).first().click());
    const value = detailResponse.data;
    assert.equal(value.type, target.type);
    assert.equal(Number(value.structureVersion), Number(version));
    assert(value.nodes.length && value.slots.length);
    if (String(target.id) === "3") {
      assert.equal(value.slots.filter(slot => slot.score != null).length, 0);
      assert(value.nodes.some(node => node.title === "四、填空题"));
    }
    await page.getByText("组合结构", { exact: true }).first().waitFor({ state: "visible" });
    assert.equal(value.slots.length, target.positionCount ?? value.slots.length);
    const screenshot = await screen(filePrefix.compositions + (index ? "-" + target.type + "-" + target.id : ""));
    if (String(target.id) === "6") {
      const id = String(value.slots[0].questionId);
      await Promise.all([
        page.waitForURL(url => url.pathname === "/knowledge/question" && url.searchParams.get("questionId") === id),
        page.getByRole("button", { name: id, exact: true }).first().click()
      ]);
      await page.getByRole("region", { name: "题目内容", exact: true }).waitFor({ state: "visible" });
    }
    checks.push({ page: "卷库", id: String(target.id), source: "真实试迁", type: value.type, structureVersion: Number(version), positionCount: value.slots.length, listScreenshot, screenshot });
  }
}

async function checkReviewAndResponsive() {
  const button = () => page.getByRole("button", { name: "检查", exact: true });
  const dialogue = () => page.getByRole("dialog", { name: "题目检查", exact: true });
  for (const [id, expected] of [["46", 0], ["77", 3]]) {
    await page.goto(path("question") + "?questionId=" + id, { waitUntil: "domcontentloaded" });
    await page.getByRole("region", { name: "题目内容", exact: true }).waitFor({ state: "visible" });
    const readiness = await withResponse("GET", new RegExp("/dev-api/knowledge/question/" + id + "/readiness$"),
      () => button().click());
    assert.equal(readiness.data.checks.filter(check => check.passed !== true).length, expected);
    if (expected === 0) {
      await page.getByText("检查无异常", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await dialogue().count(), 0);
    } else {
      const anomalies = dialogue().getByRole("list", { name: "异常检查项", exact: true });
      await anomalies.waitFor({ state: "visible" });
      assert.equal(await anomalies.getByRole("listitem").count(), expected);
      assert.equal(await dialogue().getByText("通过", { exact: true }).count(), 0);
      await screen("01-题库-仅异常");
    }
  }
  await onPage("question");
  const sidebar = page.locator(".sidebar-container");
  const rollLink = sidebar.getByRole("link", { name: "卷库", exact: true });
  if (!await rollLink.isVisible()) {
    await sidebar.getByText("开发测试知识库", { exact: true }).first().click();
  }
  await Promise.all([page.waitForURL(url => url.pathname === "/knowledge/compositions"), rollLink.click()]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path("question") + "?questionId=" + samples.question.id, { waitUntil: "domcontentloaded" });
  const content = page.getByRole("region", { name: "题目内容", exact: true });
  await content.waitFor({ state: "visible" });
  await page.getByRole("heading", { name: /q29-1/ }).waitFor({ state: "visible" });
  assert(await content.evaluate(element => element.scrollWidth <= element.clientWidth + 1),
    "窄屏应换行，避免题目内容横向溢出");
  await screen("01-题库-窄屏");
  checks.push({ page: "题库补充", approvedId: "46", exceptionId: "77", exceptionCount: 3, viewport: 390 });
}

async function checkRetiredNavigation(token) {
  await page.setViewportSize({ width: 1536, height: 1030 });
  await onPage("question");
  const sidebar = page.locator(".sidebar-container");
  for (const name of ["历史题单", "资料模板", "卷库"]) {
    await sidebar.getByRole("link", { name, exact: true, includeHidden: true }).waitFor({ state: "attached" });
  }
  for (const name of ["扫描设备", "制作任务", "专项资料", "经验模板"]) {
    assert.equal(await sidebar.getByRole("link", { name, exact: true, includeHidden: true }).count(), 0);
  }
  assert.equal(await page.getByRole("button", { name: "制作任务", exact: true }).count(), 0);
  for (const route of ["scanner", "pipeline"]) {
    await page.goto(path(route), { waitUntil: "domcontentloaded" });
    await page.getByText("404错误!", { exact: true }).waitFor({ state: "visible" });
  }
  const auth = { headers: { Authorization: "Bearer " + token } };
  const legacy = await page.request.get(site + "/dev-api/knowledge/pipeline/jobs", auth);
  assert.equal((await legacy.json()).code, 410);
  const claim = await page.request.post(site + "/dev-api/knowledge/pipeline/claim", { ...auth, data: { workerId: "prd108-retirement-check" } });
  assert.equal((await claim.json()).code, 410);
  checks.push({ page: "入口退役", removed: ["扫描设备", "制作任务"], legacyCode: 410 });

  const catalogues = [
    { url: "experiences", expected: ["26", "27"],
      retired: ["1", "2", "20", "24", "25", "28", "43"] },
    { url: "material/compositions", expected: ["3", "4", "6"],
      retired: ["1", "2", "5", "7", "22"] }
  ];
  for (const { url, expected, retired } of catalogues) {
    const response = await page.request.get(site + "/dev-api/knowledge/" + url + "?pageNum=1&pageSize=100", auth);
    const list = await response.json();
    assert.equal(list.code, 200);
    const ids = new Set(list.rows.map(row => String(row.id)));
    assert(expected.every(id => ids.has(id)), "真实试迁记录仍应出现在常用目录");
    assert(retired.every(id => !ids.has(id)), "已归档验收记录不得出现在常用目录");
    checks.push({ page: "真实试迁目录", resource: url, total: list.total, verifiedIds: expected });
  }
}

const failures = [];
try {
  await page.goto(site + "/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("账号").fill("admin-test");
  await page.getByPlaceholder("密码").fill(accounts.owner.password);
  const infoPromise = page.waitForResponse(response => response.request().method() === "GET"
    && new URL(response.url()).pathname === "/dev-api/getInfo");
  await page.getByRole("button", { name: /登\s*录/ }).click();
  const info = await (await infoPromise).json();
  assert.equal(info.code, 200);
  assert.equal(info.user.userName, "admin-test");
  signedIn = true;
  const token = (await context.cookies(site)).find(cookie => cookie.name === "Admin-Token")?.value;
  assert(token);
  for (const [name, check] of [["题库", () => checkQuestion(token)], ["成品库", () => checkProduct(token)], ["来源资料", checkSource],
    ["考点管理", checkKp], ["大纲管理", () => checkOutline(token)], ["大纲覆盖与待挂章", () => checkOutlineCoverage(token)], ["资料模板", checkExperience], ["资料模板草稿", async () => checks.push(await checkTemplateDraftEditor(page, site, token))], ["卷库", checkCompositions], ["历史题单", checkMaterialPreview], ["资料模板成品", checkTemplateSample], ["真实成品试迁", checkRealProductPilot], ["题库补充", checkReviewAndResponsive], ["入口退役", () => checkRetiredNavigation(token)]]) {
    try {
      await check();
    } catch (error) {
      failures.push({ page: name, error: error.message.slice(0, 2200) });
      await screen("未通过-" + name);
    }
  }
} catch {
  failures.push({ page: "登录", error: "隔离浏览器未取得 admin-test 账号读回" });
} finally {
  const receipt = { account: signedIn ? "admin-test" : null, instanceId: instance.instanceId,
    jarSha256: instance.jarSha256, status: failures.length || errors.length || !signedIn ? "INCOMPLETE" : "PASSED",
    output, checks, failures, errors, blockedExternalOrigins: [...new Set(external)] };
  await writeFile(join(output, "browser-receipt.json"), JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
  await browser.close();
  console.log(JSON.stringify({ ...receipt, errors: errors.length }));
  if (receipt.status !== "PASSED") process.exitCode = 1;
}
