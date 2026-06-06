# 灵感收藏夹

一个本地优先的图片灵感收藏系统。它由三部分组成：

- Chrome 扩展：在任意网页右键保存图片。
- Node 本地服务：下载图片、生成缩略图、写入 SQLite。
- React 网页界面：用极简瀑布流管理收藏、分类、搜索和查看 AI 用量。

保存图片时可以手动选择文件夹，也可以让 AI 自动判断分类。没有 AI API Key 时，基础保存和手动分类仍然可用。

## 功能

- 右键保存网页图片到本地灵感库
- 支持 Pinterest、小红书、Instagram 等常见图片站点
- 小红书图文笔记内置浮层菜单兜底
- AI 自动分类、打标签、生成描述名称
- 瀑布流、网格、横向滑动布局
- 分类、搜索、详情编辑、重新分类
- 本地 AI 用量和费用估算面板
- macOS 后台服务脚本，登录后自动运行

## 快速开始

```bash
npm install
npm run build
npm start
```

打开 [http://localhost:3000](http://localhost:3000) 查看收藏夹。

安装 Chrome 扩展时，打开 `chrome://extensions/`，开启开发者模式，然后选择“加载已解压的扩展程序”，加载本项目的 `extension/` 文件夹。

完整安装、AI 配置、后台服务和使用说明见：[docs/使用指南.md](docs/使用指南.md)。

## AI 配置

复制 `.env.example` 为 `.env`，填入你自己的百炼 API Key：

```env
AI_PROVIDER=dashscope
AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
AI_MODEL=qwen-vl-plus
DASHSCOPE_API_KEY=你的百炼APIKey
```

费用面板使用下面两个环境变量估算成本，最终扣费以阿里云百炼账单为准：

```env
AI_INPUT_PRICE_PER_1M_CNY=1.541
AI_OUTPUT_PRICE_PER_1M_CNY=4.624
```

## 数据位置

默认数据目录为：

```text
~/inspiration-vault
```

里面包含图片、缩略图和 SQLite 数据库。`.env`、本地数据、构建产物和依赖目录不会上传到 GitHub。

## 开发

```bash
npm run dev --workspace server
npm run dev --workspace client
```

打包扩展：

```bash
npm run package:extension
```
