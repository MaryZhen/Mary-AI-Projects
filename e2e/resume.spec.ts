import { expect, test } from '@playwright/test';

test('review source structure before tailoring and retain the uploaded text', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`source-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  const fixture = await request.get('http://127.0.0.1:18080/fixture.docx');
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({ name: '原始.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await fixture.body() });
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await expect(page.getByLabel('工作经历1主要业绩', { exact: true })).toHaveValue('');
  await page.getByLabel('工作经历1公司', { exact: true }).fill('本人核对后的公司');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.experience[0]?.organization).toBe('本人核对后的公司');
  expect(await (await page.request.get('/api/resumes?confirmed_only=true')).json()).toHaveLength(0);
  await page.reload();
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('本人核对后的公司');
  await page.getByRole('button', { name: '保存为正式版本', exact: true }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeVisible();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);
  await page.getByText('查看上传原文 / 粘贴原文', { exact: true }).click();
  await expect(page.getByLabel('确认简历文本（也可直接粘贴）')).toHaveValue(/2020年加入示例公司/);
  await page.getByLabel('岗位描述 JD').fill('招聘熟悉React和TypeScript的前端开发工程师，负责业务交付。');
  await page.getByRole('checkbox', { name: /^我已确认原文/ }).check();
  await page.getByRole('button', { name: '生成定制简历', exact: true }).click();
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText('草稿已生成', { exact: true })).toBeVisible();
  await expect(page.locator('.source-text')).toContainText('本人核对后的公司');
});

test('register, upload, generate, edit, export, history and logout', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(8, 9, 10)');
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
  await page.screenshot({ path: 'test-results/login-dark.png' });
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`e2e-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();

  const fixture = await request.get('http://127.0.0.1:18080/fixture.docx');
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({
    name: '测试简历.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await fixture.body(),
  });
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await page.getByRole('button', { name: '保存为正式版本', exact: true }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeVisible();
  await page.getByLabel('岗位描述 JD').fill('招聘前端工程师：熟悉React和TypeScript，可以独立交付产品、编写自动化测试。');
  await page.getByRole('checkbox', { name: /^我已确认原文/ }).check();
  await page.getByRole('button', { name: '生成定制简历' }).click();
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText('草稿已生成', { exact: true })).toBeVisible();
  await expect(page.getByText('核对，然后让它成为你的简历', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '定制简历', exact: true })).toHaveCount(0);
  await expect(page.locator('.announcement-bar')).toHaveCount(0);
  await page.getByLabel('姓名', { exact: true }).fill('示例求职者');
  await page.getByLabel('工作经历1公司', { exact: true }).fill('示例公司');
  await page.getByLabel('工作经历1职位', { exact: true }).fill('前端工程师');
  await page.getByLabel('工作经历1年限', { exact: true }).fill('2020—2023');
  const description = page.getByLabel('工作经历1工作内容', { exact: true });
  await description.fill((await description.inputValue()) + '\n本人确认的新增内容');
  await page.getByLabel('工作经历1主要业绩', { exact: true }).fill('经本人确认的业绩说明。');
  await page.getByLabel('求职意向', { exact: true }).fill('高级前端工程师');
  await page.getByLabel('工作年限', { exact: true }).fill('10年');
  await page.getByLabel('最高学历', { exact: true }).fill('硕士');
  await page.getByRole('button', { name: '添加工作经历', exact: true }).click();
  await page.getByLabel('工作经历2公司', { exact: true }).fill('临时演示公司');
  await page.getByRole('button', { name: '工作经历2上移', exact: true }).click();
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('临时演示公司');
  await page.getByRole('button', { name: '工作经历1下移', exact: true }).click();
  await page.getByRole('button', { name: '工作经历2删除', exact: true }).click();
  await expect(page.getByLabel('工作经历2公司', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '添加工作经历', exact: true }).click();
  await page.getByLabel('工作经历2公司', { exact: true }).fill('另一示例公司');
  await page.getByLabel('工作经历2职位', { exact: true }).fill('工程师');
  await page.getByLabel('工作经历2年限', { exact: true }).fill('2023—至今');
  await page.getByLabel('工作经历2工作内容', { exact: true }).fill('另一段独立的工作说明。');
  await page.getByRole('button', { name: '添加资格证书条目', exact: true }).click();
  await page.getByLabel('资格证书条目1', { exact: true }).fill('示例资格证书A');
  await page.getByRole('button', { name: '添加资格证书条目', exact: true }).click();
  await page.getByLabel('资格证书条目2', { exact: true }).fill('示例资格证书B');
  const scrollRegion = page.getByRole('region', { name: '简历编辑区域' });
  const editorCard = page.locator('.resume-editor-card');
  const cardHeight = await editorCard.evaluate((node) => node.getBoundingClientRect().height);
  expect(cardHeight).toBeLessThanOrEqual(680);
  expect(await scrollRegion.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await scrollRegion.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  expect(await scrollRegion.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await editorCard.evaluate((node) => node.getBoundingClientRect().height)).toBeCloseTo(cardHeight, 0);
  const actions = await page.locator('.resume-editor-actions').boundingBox();
  const cardBounds = await editorCard.boundingBox();
  expect(actions!.y + actions!.height).toBeLessThanOrEqual(cardBounds!.y + cardBounds!.height);
  await editorCard.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/structured-editor-scroll.png' });
  await page.getByRole('button', { name: '保存编辑' }).click();
  await expect(page.getByText('编辑已保存')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('示例求职者');
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await expect(page.getByLabel('工作经历1工作内容', { exact: true })).toHaveValue(/本人确认的新增内容/);
  await expect(page.getByLabel('工作经历1主要业绩', { exact: true })).toHaveValue('经本人确认的业绩说明。');
  await expect(page.getByLabel('资格证书条目2', { exact: true })).toHaveValue('示例资格证书B');
  const templates = [
    ['简洁专业', 'professional'], ['技术工程师', 'engineer'],
    ['经典商务', 'business'], ['现代简约', 'modern'], ['紧凑高效', 'compact'],
  ];
  for (const [name, id] of templates) {
    const option = page.getByRole('button', { name: new RegExp(name) });
    await option.click();
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel(`${name}样式示意`)).toContainText('本人确认的新增内容');
    const preview = page.getByLabel(`${name}样式示意`);
    await expect(preview).toHaveClass(/resume-a4-paper/);
    await expect(preview).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(preview).toHaveCSS('color', 'rgb(17, 24, 39)');
    await expect(preview.locator('strong').filter({ hasText: '工作内容：' })).toHaveCount(2);
    await expect(preview.locator('.resume-item-marker')).toHaveCount(2);
    const entry = preview.locator('p').filter({ hasText: '另一示例公司 | 工程师 | 2023—至今' });
    expect(await entry.evaluate((node) => parseFloat(getComputedStyle(node).marginTop))).toBeGreaterThanOrEqual(20);
    await expect(page.getByRole('link', { name: '下载 DOCX' })).toHaveAttribute('href', new RegExp(`template=${id}$`));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('紧凑高效样式示意').scrollIntoViewIfNeeded();
  await expect(page.getByLabel('紧凑高效样式示意')).toBeVisible();
  expect(await page.locator('main').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(await page.locator('.linear-paper-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/resume-templates-mobile.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText('原始确认文本', { exact: true })).toBeVisible();
  expect(await page.locator('.linear-paper-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.getByRole('group', { name: '简历模板' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/resume-editor.png', fullPage: true });
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 DOCX' }).click();
  expect((await download).suggestedFilename()).toBe('tailored-resume.docx');
  await page.getByRole('link', { name: '历史记录', exact: true }).click();
  await expect(page.getByText('已生成', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^退\s*出$/ }).click();
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
});

test('unverified numeric claims use source text and show a visible warning', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`numeric-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();
  const headers = { 'X-Requested-With': 'JobResume' };
  const source = '前端工程师，使用React与TypeScript开发业务系统。';
  const resumeResponse = await page.request.post('/api/resumes', { headers, data: { title: '合成数字校验样本', content: source } });
  expect(resumeResponse.status()).toBe(201);
  const resume = await resumeResponse.json();
  const response = await page.request.post('/api/generations', { headers, data: {
    resume_id: resume.id, job_description: 'TEST_NUMERIC_REPAIR 招聘前端工程师，负责React业务开发。', consent: true,
  } });
  expect(response.status()).toBe(201);
  const record = await response.json();
  expect(record.status).toBe('succeeded');
  await page.goto(`/results/${record.id}`);
  await expect(page.getByText('部分条目已使用原文保留', { exact: true })).toBeVisible();
  await expect(page.getByLabel('工作经历1工作内容', { exact: true })).toHaveValue(source);
  await expect(page.getByRole('link', { name: '下载 DOCX' })).toBeEnabled();
});

test('job link and screenshot extraction fill an editable JD and support appending', async ({ page }) => {
  await page.route('**/api/jobs/from-link', (route) => route.fulfill({ json: { content: '岗位职责：开发React业务产品；任职要求：熟悉TypeScript、SQL和自动化测试。' } }));
  await page.route('**/api/jobs/from-screenshot', (route) => route.fulfill({ json: { content: '截图要求：能独立开发Python API并参与团队协作。' } }));
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`job-input-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await page.getByRole('tab', { name: '链接提取', exact: true }).click();
  await page.getByLabel('岗位链接', { exact: true }).fill('https://example.com/job');
  await page.getByRole('button', { name: '提取链接', exact: true }).click();
  const jd = page.getByLabel('岗位描述 JD');
  await expect(jd).toHaveValue(/React/);
  await page.getByRole('checkbox', { name: '提取结果追加到已有岗位要求' }).check();
  await page.getByRole('tab', { name: '截图提取', exact: true }).click();
  await page.locator('input[type=file]').last().setInputFiles({ name: 'job.png', mimeType: 'image/png', buffer: Buffer.from('synthetic image payload') });
  await expect(jd).toHaveValue(/React[\s\S]*Python/);
  await jd.fill('本人核对后的岗位要求：使用React和Python开发产品、测试并部署。');
  await page.reload();
  await expect(jd).toHaveValue(/本人核对后的岗位要求/);
});

test('invalid file shows actionable error', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`bad-file-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') });
  await expect(page.getByText('无法解析文件，请检查格式或改为粘贴文本')).toBeVisible();
});

test('manual form autosaves without a model, publishes and keeps formal edits private', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({ json: {
    registration_enabled: true, invite_required: false, model_configured: false,
    provider_notice: '未配置模型', daily_limit: 5,
  } }));
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`draft-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await page.getByLabel('姓名', { exact: true }).fill('示例求职者');
  await page.getByLabel('求职意向', { exact: true }).fill('高级前端工程师');
  await page.getByLabel('工作年限', { exact: true }).fill('10年');
  await page.getByLabel('岗位描述 JD').fill('目标岗位的JD也应随当前标签页草稿保留。');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.personal?.name).toBe('示例求职者');
  await page.getByRole('link', { name: '历史记录', exact: true }).click();
  await expect(page.getByRole('link', { name: '继续编辑草稿', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: '继续编辑草稿', exact: true }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('示例求职者');
  await expect(page.getByLabel('岗位描述 JD')).toHaveValue('目标岗位的JD也应随当前标签页草稿保留。');
  await page.getByRole('button', { name: '保存为正式版本', exact: true }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeVisible();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);
  await page.getByLabel('姓名', { exact: true }).fill('修改中的姓名');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.personal?.name).toBe('修改中的姓名');
  const formal = await (await page.request.get('/api/resumes?confirmed_only=true')).json();
  expect(formal[0].source_document.personal.name).toBe('示例求职者');
  await page.reload();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('修改中的姓名');
  await page.getByRole('button', { name: '保存为正式版本', exact: true }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeVisible();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);
  const saved = await (await page.request.get('/api/resumes?confirmed_only=true')).json();
  expect(saved).toHaveLength(1);
  expect(saved[0].source_document.personal.name).toBe('修改中的姓名');
  await page.getByRole('button', { name: /^退\s*出$/ }).click();
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('job-resume:workspace:')))).toHaveLength(0);
});

test('temporary session refresh failure can be retried without losing input', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`refresh-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  const text = page.getByLabel('姓名', { exact: true });
  const draft = '这是一份尚未保存的合成简历，刷新和接口临时错误不应该导致输入丢失。';
  await text.fill(draft);
  let fail = true;
  await page.route('**/api/auth/me', (route) => {
    if (fail) { fail = false; return route.fulfill({ status: 503, json: { detail: '测试：服务暂时不可用' } }); }
    return route.continue();
  });
  await page.reload();
  await expect(page.getByText('测试：服务暂时不可用')).toBeVisible();
  await page.getByRole('button', { name: '重新连接' }).click();
  await expect(text).toHaveValue(draft);
});

test('responsive sidebar supports route selection, drawer navigation and resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`sidebar-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  const sidebar = page.getByRole('complementary', { name: '工作区侧边栏' });
  const toggle = page.getByRole('button', { name: '打开导航菜单' });
  await expect(sidebar).toBeVisible();
  await expect(toggle).not.toBeVisible();
  await expect(sidebar.getByRole('link', { name: '创建简历' })).toHaveAttribute('aria-current', 'page');
  const text = page.getByLabel('姓名', { exact: true });
  const draft = '这是用于侧边栏测试的合成简历，切换导航不应清空当前草稿。';
  await text.fill(draft);
  await sidebar.getByRole('link', { name: '历史记录' }).click();
  await expect(sidebar.getByRole('link', { name: '历史记录' })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'test-results/sidebar-desktop.png', fullPage: true, animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).not.toBeVisible();
  await expect(toggle).toBeVisible();
  await toggle.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // Wait for the entrance transition before taking an animation-disabled screenshot.
  await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);
  await page.screenshot({ path: 'test-results/sidebar-mobile.png', fullPage: true, animations: 'disabled' });
  await drawer.getByRole('link', { name: '创建简历' }).click();
  await expect(drawer).not.toBeVisible();
  await expect(text).toHaveValue(draft);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await toggle.click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await toggle.click();
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(drawer).not.toBeVisible();
  await expect(sidebar).toBeVisible();
  await expect(text).toHaveValue(draft);
});

test('fixed header and footer leave an independently scrolling content area', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`layout-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();
  const head = page.getByRole('banner');
  const content = page.getByRole('main');
  const foot = page.getByRole('contentinfo');
  await expect(head).toBeVisible();
  await expect(foot).toBeVisible();
  expect(await head.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
  expect(await foot.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
  const headBefore = await head.boundingBox();
  const footBefore = await foot.boundingBox();
  await content.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await head.boundingBox()).toEqual(headBefore);
  expect(await foot.boundingBox()).toEqual(footBefore);
  const generate = page.getByRole('button', { name: '生成定制简历' });
  await generate.scrollIntoViewIfNeeded();
  const generateBox = await generate.boundingBox();
  expect(generateBox!.y + generateBox!.height).toBeLessThanOrEqual(footBefore!.y);
  await expect(page.locator('.announcement-bar')).toHaveCount(0);
  expect(headBefore!.height).toBe(56);
  await page.getByRole('link', { name: '历史记录', exact: true }).click();
  await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBe(0);
  await page.getByRole('link', { name: '创建简历', exact: true }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();
  await page.screenshot({ path: 'test-results/fixed-layout-desktop.png', animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  const mainBox = await content.boundingBox();
  const mobileHead = await head.boundingBox();
  const mobileFoot = await foot.boundingBox();
  expect(mobileHead!.height).toBe(52);
  expect(mainBox!.y).toBeGreaterThanOrEqual(mobileHead!.y + mobileHead!.height);
  expect(mainBox!.y + mainBox!.height).toBeLessThanOrEqual(mobileFoot!.y);
  await generate.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({ path: 'test-results/fixed-layout-mobile.png', animations: 'disabled' });
});
