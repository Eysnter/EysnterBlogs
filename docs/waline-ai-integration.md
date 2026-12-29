# Waline AI 评论扩展（本地试接）

原生评论系统及账号保留；AI 仅可选地处理本站 Waline 服务中的公开留言。默认关闭，不创建假评论、不冒充站主、不自动删评。模型生成的建议经过站主手动审核后才在原留言旁显示“AI 回复”与情绪/意图标签，评论计数不变。

## 配置

- FastAPI: WALINE_INTERNAL_ORIGIN=http://127.0.0.1:18390、WALINE_AI_HOOK_SECRET（至少 32 字符的随机共享密钥，只放服务器环境，不提交仓库）。
- Waline 服务：WALINE_AI_BACKEND_ORIGIN=http://127.0.0.1:18001、同一个 WALINE_AI_HOOK_SECRET。
- 仅允许显式配置的同机环回地址；代理及浏览器不转发内部 hook。AI 扩展的部署支持以实际本地连接测试为准。其他容器/域名部署需要显式、安全的服务间通信方案，不能直接公开内部接口。
- 使用现有站点 GLM / DeepSeek 模型服务的后端配置和凭据；后台只显示是否可用，绝不显示密钥。无配置不会生成回复。
- 评论后台 → AI 评论助手：开启「自动生成 AI 建议」，选择模型与每日上限，阅读并确认公开留言脱敏文本将提交模型服务商，保存。
- 提供用户可见的数据处理说明：AI 仅用于公开留言分类、建议回复，并非私聊。邮箱、昵称字段、账号 token、IP、UA、私信等不会发送给模型。正文中的典型邮箱、电话、URL、部分密钥会被遮蔽；自由文本仍有潜在敏感信息，故仍需要明确管理员启用和适当的用户提示。
- 关闭开关后将不再处理任务，前端立即不返回任何 AI 标签。已批准的注解可保留，重新打开时仅对仍公开且原文未经变更的留言展示。

## 处理边界

1. Waline 官方 postSave/postUpdate/postDelete 钩子，经过共享密钥验证发送 minimal id/path/content。仅已公开的留言可进入 AI 队列；隐藏、待审核、垃圾评论、已删除内容不发送模型。
2. FastAPI 单一持久队列避免重复、全局每日 1–100 次、最多 50 个待处理/审核任务、单任务 25 秒超时，失败也计入用量。原文会脱敏、最多 1000 字，原始文本只通过哈希校验变更（不写入 AI 表）；模型只收到脱敏文本。
3. 生成建议前/审核批准时/访客读取时，都重新核验 Waline 服务当前公开状态、路径及原文指纹。服务器不可达时访客读取返回空；即便删除钩子遗漏，过时的标签和回复也不会展示。
4. 审核员可批准展示、拒绝建议或撤回已展示的建议。不是实际 Waline 回复，不变更评论数量、点赞或审核状态。疑似垃圾或需要复核的风险仅作提示，站主在 Waline 评论管理中自行决定是否隐藏/删除。
5. AI 分类标签来自受控中文词表（各最多 3 个），回复是经过长度限制和脱敏的纯文本，不执行模型的命令，不解析 HTML/外部 URL。前端显示时须纯文本赋值。
6. 队列中的脱敏文本最多保留 24 小时，生成后的待审核建议及脱敏原文摘录最多保留 7 天；批准、拒绝或失败后清除原文摘录，失败/已删除/拒绝任务 30 天后清理。已批准的建议保留，原留言删除或修改则失效。

## 后端接口

- POST /internal/waline-ai/enqueue 只接收 Waline hook（x-eysnter-waline-hook），请求 {id,path,content}。
- POST /internal/waline-ai/remove 只接收 Waline hook，请求 {id}。
- POST Waline /internal/ai-check 仅同机授权访问，验证当前评论内容及公开状态；请求 {path,ids}，返回 {items:[{id,content}]}。
- GET /public/waline-ai/labels?path=/guestbook/ 返回 {items:[{id,emotions,intents,reply}]}；仅公开、已批准且未变更的项目，最多 100 项。无个人资料或原文，无缓存。
- GET/PATCH /api/v1/waline-ai/admin/settings、GET /api/v1/waline-ai/admin/tasks、POST /api/v1/waline-ai/admin/tasks/{task_id}/review 限站主账号。
- 对应两张独立的数据表 waline_ai_config / waline_ai_tasks，Alembic f1026ab2c9df（承接账号迁移），不改变原评论表。停用比清除数据回滚安全；存在任务时不会强行降级删除这两张表。

## 验证

backend/tests/test_waline_ai.py 使用隔离 SQLite、模拟的模型响应和 Waline 可见性接口，覆盖停用/启用、hook 鉴权、严格路径、AI 数据脱敏、日配额及去重、并发/中断、隐藏/已编辑留言、防止旧标签泄漏、人工批准。未使用真实模型密钥，未调用外部 AI。最终服务联调仍需通过本地实际 Waline 钩子确认。


2026-12-27 本地实测补充：

- 后端独立回归 5/5 通过；管理后台 TypeScript 检查退出 0。
- Chrome 1440×900、390×844 的真实评论管理路由（独立端口，全部 API 模拟）通过启用确认、人工批准及撤回；web/scripts/waline-ai-admin-smoke.mjs 可重复执行。
- 真实 Waline 18391 独立数据库 + FastAPI 18096 隔离 SQLite 测试：官方 postSave 自动入队→模拟 AI→人工批准→公开标签展示；postUpdate 隐藏立即撤回、重新审批重新入队、编辑及删除旧回复失效。两次模拟模型调用，零外部 AI 请求，测试留言已删除。
- 重跑实际 hook 测试：以 WALINE_AI_HOOK_FIXTURE=1、WALINE_INTERNAL_ORIGIN=http://127.0.0.1:18391、仅测试共享密钥运行 backend/tests/waline_ai_hook_fixture.py（固定端口 18096）；仅在独立 Waline fixture 配置 WALINE_AI_BACKEND_ORIGIN=http://127.0.0.1:18096，运行 web/scripts/waline-ai-hook-real-smoke.mjs（同样需 WALINE_AI_HOOK_FIXTURE=1）。测试后恢复 fixture 的原始配置并停止 18096；禁止使用正式数据库代替测试库。
