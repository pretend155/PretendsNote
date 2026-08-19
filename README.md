# Pretend’s Note

Pretend’s Note 是一款本地优先的 Windows 私人笔记软件，包含 Markdown 笔记、笔记本书架、Galgame 档案、学习打卡、本地音乐室和网址收藏。

## 主要功能

- Markdown 编辑、预览、全文搜索、收藏、置顶与时间归档
- 带封面与分类目录的笔记本书架
- Galgame 档案、角色、截图、评分和游玩状态管理
- 学习打卡、每日任务和月度热力图
- 本地 MP3/LRC 音乐室、歌单与跨路由迷你播放器
- 网址收藏、网站图标、自定义分类与背景
- 本地资料库、ZIP 备份恢复、回收站与 DIY 外观

## 本地开发

需要 Node.js、Rust、Microsoft C++ Build Tools 和 WebView2。

- 双击 `启动测试版.cmd` 启动 Tauri 开发测试版。
- `npm install`：安装前端依赖。
- `npm run desktop`：启动桌面开发版。
- `npm run test`：运行前端测试。
- `npm run typecheck`：运行 TypeScript 类型检查。
- `cargo test --manifest-path src-tauri/Cargo.toml`：运行 Rust 数据安全测试。
- `npm run tauri build`：构建 Windows NSIS 安装器。

## 数据安全

- 笔记正文保存在资料库可见的 Markdown 文件中。
- 图片、音乐、背景和网址图标保存在资料库对应目录中。
- 安装、升级或卸载应用不得删除用户选择的外部资料库。
- 本仓库不包含任何用户资料库、笔记、音乐、备份或本机构建缓存。
- 安装包测试前建议保留轻量备份与包含音乐的完整备份。

## 项目文档

- `PRODUCT_REQUIREMENTS.md`：产品需求和当前范围。
- `WIREFRAMES.md`：页面布局与交互基线。
- `RELEASE.md`：Windows 构建、版本与校验说明。

当前正式版本为 `1.1.0`。

### v1.1 数据安心升级

- 回收站新增 Galgame 档案恢复与资源整理中心。
- 资料库健康检查覆盖 SQLite、核心目录、文件规模和未引用资源。
- 支持每日或每周自动备份、保留份数和安全滚动清理。
- 自动备份和手动备份始终包含完整 Galgame 档案、角色图片、封面、背景与截图；本地音乐仍可单独选择。
- 只有新自动备份生成并通过 ZIP 清单校验后，才会删除超出保留数量的旧自动备份。

## 许可

当前未授予复制、修改或再分发许可，除非版权所有者另行明确授权。
