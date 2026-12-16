# e采供应商推荐与画像 Demo

在本目录运行 `python3 -m http.server 8765 --bind 127.0.0.1`，访问 http://127.0.0.1:8765/ 即可进入华东重工的供应商画像。点击左侧“供应商智能推荐”进入推荐页，也可直接打开 `recommend.html`。

推荐页内置默认库。更新 data/供应商推荐库.xlsx 后运行 `node scripts/prepare-default.cjs` 同步页面。默认库为 v4 六张表，共 2,682 家脱敏供应商。新需求先交给 DeepSeek，通过平台分类路径和历史中标品类识别采购对象；浏览器在当前库内检索并合并最多 20 家候选，再由模型按匹配度推荐最多 5 家。相同查询在当前数据源内复用已识别的品类。点击“下载样例”可获取同版工作簿。“上传 Excel”仅替换当前页面内存中的数据，刷新恢复默认文件；导入失败时保留当前数据。

选择快捷需求，勾选至少两家查看横向对比，在对比表操作行点击“查看详细画像”，可在当前页弹窗查看公共示例画像。GitHub Pages 默认使用 DeepSeek 推荐。首次提交时输入专用 Key 或解锁已保存的 Key，随后自动继续该次推荐。可选择用演示密码加密保存在本浏览器，解锁后同一浏览器可使用 24 小时。带后端的版本可选 DeepSeek 推荐，将需求和当前工作簿的候选摘要交给模型，并展示其推荐理由与引用的原始依据。左侧“供应商画像”可查看华东重工 iAgent 样例。

## 实时推荐

本地在 zsh 中运行以下命令，粘贴密钥后按回车，访问 http://127.0.0.1:8766/ 。

```zsh
read -rs 'DEEPSEEK_API_KEY?DeepSeek API Key: '; echo
DEEPSEEK_API_KEY="$DEEPSEEK_API_KEY" node server.mjs
```

公网可在 Vercel 导入本仓库（Other、根目录、无需构建），在 Environment Variables 添加 DEEPSEEK_API_KEY，部署后从该项目地址进入 Demo。默认使用 deepseek-flash，可通过 DEEPSEEK_MODEL 指定其他兼容模型。

## 界面文案

行标题或按钮已说明操作时，单元格只保留控件。复选框通过无障碍名称标明操作对象。
