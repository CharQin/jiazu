# 家族 Jiazu

一个以安卓手机为核心场景、完全离线运行的亲属称呼与家庭关系速查 App。使用 React、TypeScript 和 Capacitor，所有资料保存在本机 IndexedDB，兼容旧版 JSON 备份。

## 核心设计

- **焦点关系图（默认视图）**：不再把上百位亲戚平铺在超宽画布上。以任意一位家人为中心，一屏清晰呈现「父母 → 中心人物与伴侣 → 同辈兄弟姐妹 → 子女小家」，点击任意亲属平滑跳转，支持「上一位」返回历史与一键「回到我」。查看亲戚时顶部突出显示称呼与 `我 → 爸爸 → 哥哥 → 儿子` 可点击关系链。
- **脉络家谱树**：支持按「全部 / 爸爸这边 / 妈妈这边 / 我的小家」筛选的竖向可折叠家谱，自动展开并定位当前焦点人物，人数多时自动折叠深层晚辈并显示 `+N人`，无横向溢出、无交叉乱线。
- **自动推算称呼 + 极速认亲搜索**：通过单源 BFS 结合 `relationship.js` 与出生先后，自动推算精确称呼（区分 `堂哥`/`堂弟`、`堂嫂`/`堂弟媳`、`堂伯`/`堂叔`、`大舅` 等）与带称呼的关系说明（如「伯父（张建军）的儿子」）；手填日常称呼优先显示。搜索支持姓名、手填称呼、推算称呼、父母/伴侣姓名、家庭名称、住址、标签与备注。
- **快捷录人与关系同步**：支持一键添加「父亲 / 母亲 / 伴侣 / 兄弟姐妹 / 子女」，自动建立双向关系、同步辈分并实时推荐称呼；保存或编辑时具备未保存草稿防误关保护。
- **离线隐私与备份**：无服务器、无账号、禁止对外联网请求；支持明文 JSON 导出、导入恢复、单步本机还原点撤销与双标签页并发保护。农历换算按需懒加载。

## 本地开发与验证

需要 Node.js 24+。

```powershell
npm ci
npm run dev
```

```powershell
npm test
npm run lint
npm run build
node scripts/check-local-app.mjs
```

## 构建安卓安装包

需要 Java 21、Android SDK Platform 36 与 Gradle 8.13。

```powershell
npm run android:build
```

输出签名 APK 至 `releases/家族-v<version>.apk`。

## 目录结构

- `src/model.ts`、`src/kinship.ts`、`src/automaticKinship.ts`、`src/households.ts`：数据模型、校验、双向亲属同步、支系识别与自动分家。
- `src/kinshipTitle.ts`：单源 BFS 亲属路径、自动称呼推算、长幼消歧与关系说明引擎。
- `src/focusGraph.ts`、`src/FocusView.tsx`：焦点关系图模型与视图。
- `src/clanOutline.ts`、`src/ClanTreeView.tsx`：竖向可折叠家谱模型与视图。
- `src/directory.ts`：全局搜索与名册筛选索引。
- `src/birthdayDate.ts`、`src/birthday.ts`、`src/useLunarBirthday.ts`：轻量公历校验与按需懒加载农历换算。
- `src/MainApp.tsx`、`src/components.tsx`、`src/forms.tsx`：页面导航、原生 `<dialog>` 弹窗、成员资料与编辑表单。
- `src/storage.ts`、`src/backup.ts`、`src/useFamilyWorkspace.ts`、`src/exportBackup.ts`：IndexedDB 事务、并发保护与 JSON 备份恢复。
- `tests/`：核心逻辑、数据完整性、称呼推算与存储并发单元测试。
- `scripts/check-local-app.mjs`：无头 Chromium 端到端离线回归脚本。
