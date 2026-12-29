# 发布安全与回归检查

默认 Astro 构建是**发布候选**，并非本地素材副本。构建只使用暂存的 public 目录，以下本地资源从进入构建开始就被排除，不会改动源目录：`_reference-aemeath/`、`assets/music/local-default/`、`assets/shirone-examples/`。末尾扫描只检查产物路径；发现禁用目录或符号链接立即停止发布。Docker 同样排除这些目录，并在完整构建后再次验证。

本地开发 `pnpm dev` 保持原状；Windows 原启动脚本只在本地构建期间设置 `BLOG_LOCAL_ASSETS=1` 并在结束恢复。自行构建用于本地私有预览时才使用该变量，不应上传这类 dist。发布镜像固定关闭本地模式。

从仓库根目录运行：

- `node scripts/ci-node-tests.mjs web`：递归运行前台既有 `.test.mjs`、`.test.cjs`。
- `node scripts/ci-node-tests.mjs admin`：后台相同规则。
- 正式发布工作流在以上两个套件以及隔离 SQLite 公共阅读 API 回归全部成功后才构建镜像。Pull request 仅验证，不推镜像、不部署。

本地 `.local*`、候选 `dist-*`、测试报告、上传与数据库文件不作为发布源。生产配置中如果引用仅本地存在的素材路径，需要改为有发布许可的自有资源，而非取消安全保护。

此规则仅保证明确列出的本地目录被阻止进入发布产物；增加新的仅本地目录时，须同步更新忽略规则和 `web/scripts/release-assets.mjs` 的目录清单并补测试。


A local-mode build also writes a non-public .blog-local-assets marker at the output root; the release assertion rejects this marker, and the local launcher only reuses output bearing the marker.
