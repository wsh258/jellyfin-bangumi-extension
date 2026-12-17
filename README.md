# Jellyfin Bangumi

> A Chrome / Edge Manifest V3 extension that brings Bangumi ratings, score distributions, OAuth 2.0 collection tracking, and single-episode comments (吐槽箱) directly into Jellyfin Web.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-00a4dc?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-f09199?style=flat-square)
![CI](https://github.com/wsh258/jellyfin-bangumi-extension/actions/workflows/ci.yml/badge.svg)

零侵入服务端、开箱即用的浏览器扩展：在 **Jellyfin Web** 的剧集、季、电影与单集详情页内无缝嵌入 **Bangumi 番组计划** 的评分分布、个人打分收藏、单集点格子与单集吐槽箱（含表情贴纸与评论配图预览）。

---

## ✨ 功能特性

- **Bangumi 评分卡片**：展示总分、Rank 排名、评分人数、放送日期、集数与标签；剧集/季/电影详情页同时提供 **1~10 分人数分布柱状图**。
- **单集吐槽箱（双源自动降级）**：
  - 优先读取 `next.bgm.tv/p1/episodes/{id}/comments` JSON 接口，不可用时自动回退解析 `bgm.tv/ep/{id}` 网页 HTML。
  - **Bangumi 全系列表情与贴纸**：支持经典小黄脸 `(bgm01)–(bgm23)`、TV 表情 `(bgm24)–(bgm125)`、`tv_vs` / `tv_500` 及 `(musume_XX)` / `(blake_XX)` 动态贴纸。
  - **评论配图与灯箱预览**：支持 `[img]` / `[photo]` 及网页端安全外链图片，点击可放大灯箱预览，剧透黑幕内的图片自动模糊保护。
  - **阅读体验增强**：支持楼中楼折叠/展开、按楼层正序/倒序/最多回复排序、剧透遮罩全局开关、分页加载与「去 Bangumi 写吐槽」直达链接。
- **标准 OAuth 2.0 授权与自动续期**：参考 `jellyfin-plugin-bangumi` 采用 Bangumi 官方 OAuth 2.0 授权码模式，支持 Refresh Token 自动续期；页内直接修改 **想看/在看/看过/搁置/抛弃**、1~10 打分短评及 **单集点格子**。同时保留手动 Personal Access Token 备用入口。
- **兼容有无 Bangumi ID 两种媒体库**：
  - 若已使用 `jellyfin-plugin-bangumi`，可自动识别单集 `ProviderIds.Bangumi`（反查所属条目，404 自动降级）。
  - 若仅使用 TMDB 等刮削，支持按日文原名/中文名、年份与多季特征自动检索打分匹配。
  - **手动纠偏弹窗**：任意状态（含匹配失败）均提供「切换 / 纠偏」与「手动搜索绑定」，支持关键词搜索、粘贴 Bangumi URL / ID 直接绑定，以及调整 **集数偏移（Offset）**（适配分割放送 / 连续编号）。
- **任意自建 Jellyfin 站点支持**：默认启用 `localhost:8096` 与 `127.0.0.1:8096`，局域网 IP 或自建 HTTPS 域名在扩展弹窗内一键授权启用，支持反向代理子路径（如 `/jellyfin/web/`）。
- **Shadow DOM 样式隔离**：完美适配 Jellyfin 暗色主题，零污染宿主页面。

---

## 📸 效果展示

> *以下展示截图中的局域网地址、用户头像与昵称/ID 均已做打码脱敏处理。*

### 1. 单集评分卡片与吐槽箱（含 Bangumi 表情 / 贴纸 & 点格子）

![单集评分卡片与吐槽箱展示](docs/images/episode-comments.png)

### 2. 楼中楼折叠展开与评论配图内嵌预览

![楼中楼回复与评论配图预览](docs/images/comment-images-replies.png)

### 3. 扩展设置弹窗（站点授权管理 & Bangumi OAuth 2.0）

<p align="center">
  <img src="docs/images/popup-oauth.png" alt="扩展站点管理与 OAuth 2.0 授权弹窗" width="390" />
</p>

---

## 📦 安装方式

### 方式一：下载 Release 预构建包（推荐）

1. 前往本仓库 [Releases](https://github.com/wsh258/jellyfin-bangumi-extension/releases) 下载最新的 `jellyfin-bangumi-extension.zip` 并解压。
2. 打开 Chrome 或 Edge 扩展管理页（`chrome://extensions` / `edge://extensions`），开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录。

### 方式二：从源码本地构建

需要 **Node.js 20+**（推荐 22）：

```bash
git clone https://github.com/wsh258/jellyfin-bangumi-extension.git
cd jellyfin-bangumi-extension
npm ci
npm run build
```

构建完成后，在浏览器扩展管理页加载 `dist/` 目录即可。

---

## ⚙️ 使用与配置指南

### 1. 启用你的 Jellyfin 站点

- 使用 `http://localhost:8096` 或 `http://127.0.0.1:8096` 时开箱即用。
- 使用局域网 IP（如 `http://192.168.x.x:8096`）或自建域名时，打开 Jellyfin 页面后点击浏览器右上角扩展图标，点击 **「启用此站点」** 授权即可自动注入。

### 2. Bangumi OAuth 2.0 授权登录（可选，用于打分 / 收藏 / 点格子）

> 仅查看评分与吐槽箱无需登录；登录仅在需要同步个人进度、打分与点格子时使用。

1. 点击扩展图标，在 **「2. Bangumi 账号授权（OAuth 2.0）」** 中复制 **回调地址（Redirect URI）**。
2. 打开 [Bangumi 开发者平台 (bgm.tv/dev/app)](https://bgm.tv/dev/app) 创建一个新应用：
   - 应用类型选择 **Web**
   - 回调地址粘贴刚才复制的 Redirect URI
3. 将生成的 **App ID** 和 **App Secret** 填回扩展弹窗。
4. 点击 **「使用 Bangumi 账号授权登录」**，在弹出的官方授权窗口中确认即可（授权过程在 Service Worker 后台完成，弹窗自动关闭不影响登录）。

> **备用方式**：若不想创建开发者应用，可展开弹窗中的 **「备用：手动输入 Personal Access Token」**，先登录 [next.bgm.tv/demo/login](https://next.bgm.tv/demo/login)，再前往 [next.bgm.tv/demo/access-token](https://next.bgm.tv/demo/access-token) 生成并粘贴 Token。

### 3. 手动搜索绑定与集数偏移（Offset）

- 在剧集/单集详情页的 Bangumi 卡片右上角点击 **「切换 / 纠偏」**（匹配失败时为 **「手动搜索绑定」**）。
- 可选择绑定作用域：**仅当前季**（推荐用于多季动画）或 **整部剧集**。
- 支持输入中/日文名称搜索，或直接粘贴 `https://bgm.tv/subject/xxxxxx` / 数字 ID 一键绑定。
- 若遇到分割放送导致集号连续（如 Jellyfin 第 13 集对应 Bangumi 第 2 季第 1 集），将 **Offset** 设为 `12` 即可准确映射（计算公式：`实际集号 - Offset = Bangumi 集号`）。

---

## 🔒 隐私与技术说明

- **纯本地运行，无自建中转服务器**：扩展不收集或上传任何用户数据；Jellyfin 读取凭证仅从同源 `localStorage` 获取，Bangumi Token、OAuth 配置、手动绑定与缓存仅保存在浏览器本地 `chrome.storage.local`。
- **OAuth 403 处理机制**：Chrome / Edge Service Worker 发起跨域 `POST` 时默认附带 `Origin: chrome-extension://...`，会被 Cloudflare WAF 拦截并返回 `403`。本扩展通过 MV3 `declarativeNetRequest` 规则在请求 `api.bgm.tv`、`next.bgm.tv` 与 `bgm.tv/oauth/` 时移除 `Origin`/`Referer` 并附带合规 `User-Agent`，无需任何服务端代理。
- **为什么暂不支持页内直接发送单集吐槽？**：Bangumi 单集评论接口启用了 Cloudflare Turnstile 人机校验，纯接口无法无感提交，因此吐槽箱右上角提供 **「去 Bangumi 写吐槽 ↗」** 直达按钮。

---

## 🛠️ 本地开发与目录结构

```bash
npm run typecheck   # TypeScript 类型检查
npm test            # 运行 Vitest 单元测试
npm run build       # 构建生产扩展包至 dist/
```

```text
jellyfin-bangumi-extension/
├── .github/workflows/ci.yml   # GitHub Actions 自动测试、打包与 Release
├── docs/images/               # README 脱敏展示截图
├── public/
│   ├── manifest.json          # Chrome/Edge MV3 清单
│   └── rules/bgm-headers.json # declarativeNetRequest 请求头规则
├── scripts/build.mjs          # Vite 多目标构建脚本（含 PNG 图标生成）
├── src/
│   ├── background/            # Service Worker：Bangumi API、OAuth 2.0、自动匹配
│   ├── content/               # 注入脚本与 Shadow DOM UI（评分卡、吐槽箱、灯箱）
│   ├── popup/                 # 扩展设置弹窗（站点管理、OAuth 登录、绑定与缓存）
│   └── shared/                # 公共类型、storage 封装、BBCode/HTML 安全解析
└── tests/                     # Vitest 单元测试
```

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源。
